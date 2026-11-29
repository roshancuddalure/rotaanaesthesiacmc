"""Safe auto-fill: greedily walk open slots in date order and assign the top candidate only if
it is ``eligible``, validation is ``clear`` and (in strict mode) the call level matches the
slot's single required call level. Everything else is left open with an audit event.

Runs use a shared monthly context and commit operational assignments atomically.
The browser uses the separate reviewed compute-job workflow before applying drafts.
"""

from __future__ import annotations

from dataclasses import dataclass
from time import perf_counter
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import DutyAssignment, DutySlot, RotaAutoFillEvent, RotaAutoFillRun, RotaPeriod
from app.services.rota_assignment import (
    RotaAssignmentError,
    active_assignment,
    assign_person_to_slot,
)
from app.services.rota_candidates import (
    CANDIDATE_ELIGIBLE,
    candidate_context,
    slot_candidates_with_context,
    add_provisional_assignment,
)
from app.services.rota_eligibility import call_level_missing_message
from app.services.rota_rules import get_phase_one_rules
from app.services.rota_safety import required_call_levels, rule_for_slot, rules_groups
from app.services.rota_setup import monthly_setup
from app.services.rota_template import PHASE4_SLOT_SOURCE

AUTO_FILL_ASSIGNMENT_SOURCE = "safe_auto_fill_draft"
ACTION_ASSIGNED = "assigned"
ACTION_SKIPPED = "skipped"
ACTION_BLOCKED = "blocked"


@dataclass
class AutoFillOptions:
    limit_slots: int | None = None
    strict_call_level: bool = True
    use_cached_context: bool = (
        True  # Reference path retained for reproducible performance/parity checks.
    )


def open_slots_for_period(
    db: Session, rota_period_id: UUID, *, include_excluded: bool = False
) -> list[DutySlot]:
    """Return automatic duty demand; review exports may include excluded history."""
    return list(
        db.scalars(
            select(DutySlot)
            .where(
                DutySlot.rota_period_id == rota_period_id,
                DutySlot.source == PHASE4_SLOT_SOURCE,
                True if include_excluded else DutySlot.template_status != "excluded",
            )
            .options(
                selectinload(DutySlot.unit),
                selectinload(DutySlot.assignments).selectinload(DutyAssignment.person),
            )
            .order_by(DutySlot.duty_date, DutySlot.duty_type, DutySlot.slot_label)
        )
    )


def active_slot_assignments(slot: DutySlot) -> list[DutyAssignment]:
    return [assignment for assignment in slot.assignments if active_assignment(assignment)]


def safe_candidate(
    candidates: list[dict[str, object]],
    *,
    required_calls: set[str],
    strict_call_level: bool,
) -> dict[str, object] | None:
    for candidate in candidates:
        if (
            candidate["candidate_status"] == CANDIDATE_ELIGIBLE
            and candidate.get("validation_status") == "clear"
            and not candidate.get("requires_override")
        ):
            # Always strict: the option is kept for compatibility but cannot relax call level.
            if str(candidate.get("call_level")) not in required_calls:
                continue
            return candidate
    return None


def first_risky_reason(candidates: list[dict[str, object]]) -> str:
    if not candidates:
        return "No candidate was available from Unit Management for this slot."
    candidate = candidates[0]
    reasons = candidate.get("reasons", [])
    if isinstance(reasons, list) and reasons:
        return str(reasons[0])
    return "Best candidate still needs review, so auto-fill left this slot open."


def add_event(
    db: Session,
    *,
    run: RotaAutoFillRun,
    slot: DutySlot,
    action: str,
    severity: str,
    reason: str,
    details: dict[str, object],
    person_id: str | None = None,
    assignment_id: str | None = None,
) -> RotaAutoFillEvent:
    event_details = {
        "slot_id": str(slot.id),
        "unit_name": slot.unit.name if slot.unit else None,
        "unit_code": slot.unit.code if slot.unit else None,
        "duty_date": slot.duty_date.isoformat(),
        "duty_type": slot.duty_type,
        **details,
    }
    event = RotaAutoFillEvent(
        run=run,
        rota_period_id=run.rota_period_id,
        duty_slot_id=slot.id,
        person_id=UUID(person_id) if person_id else None,
        assignment_id=UUID(assignment_id) if assignment_id else None,
        action=action,
        severity=severity,
        reason=reason,
        details=event_details,
    )
    db.add(event)
    return event


def _run_safe_auto_fill(
    db: Session,
    month: str,
    options: AutoFillOptions | None = None,
) -> dict[str, object]:
    """Run one safe auto-fill pass over the month's generated slots (date order, greedy).

    Uses cached validation by default. The uncached path is a benchmark reference.
    """
    options = options or AutoFillOptions()
    period, _scope = monthly_setup(db, month)
    if period.status.lower() != "draft":
        raise ValueError("Only an unpublished draft month can be auto-filled")
    slots = open_slots_for_period(db, period.id)
    if options.limit_slots is not None:
        slots = slots[: options.limit_slots]

    run = RotaAutoFillRun(
        rota_period=period,
        status="running",
        total_slots=len(slots),
        summary={"month": month, "mode": "safe_auto_fill_draft"},
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    db.info["auto_fill_run"] = run.id
    from app.services.reference_registry import lock_namespace
    from app.services.rota_compute import lock_operational_inputs
    lock_namespace(db, "rota-auto-fill")
    lock_operational_inputs(db)
    # The audit-run bootstrap above intentionally commits. Acquire the final
    # input lock afterwards and reload before building any cached context.
    period = db.scalar(select(RotaPeriod).where(RotaPeriod.id == period.id))
    if period is None or period.status.lower() != "draft":
        raise ValueError("Only an unpublished draft month can be auto-filled")
    slots = open_slots_for_period(db, period.id)
    if options.limit_slots is not None:
        slots = slots[:options.limit_slots]
    run.total_slots = len(slots)
    context = candidate_context(db, month) if options.use_cached_context else None

    assigned = 0
    skipped = 0
    review = 0
    blocked = 0
    save_ms = 0.0
    created_assignment_ids = []
    performance = {
        "load_ms": context.timings["load_ms"] if context else 0,
        "validation_ms": 0,
        "scoring_ms": 0,
        "safety_ms": 0,
    }

    for slot in slots:
        slot = db.merge(slot)
        if active_slot_assignments(slot):
            skipped += 1
            add_event(
                db,
                run=run,
                slot=slot,
                action=ACTION_SKIPPED,
                severity="info",
                reason="Slot already has an assignment, so auto-fill left it unchanged.",
                details={
                    "slot_id": str(slot.id),
                    "existing_assignments": len(active_slot_assignments(slot)),
                },
            )
            continue

        if not options.use_cached_context:
            context = candidate_context(db, month)
        candidate_row = slot_candidates_with_context(
            db, slot=slot, context=context, limit=None, optimized=options.use_cached_context
        )
        if not options.use_cached_context:
            for key, elapsed in context.timings.items():
                performance[key] += elapsed
        candidates = list(candidate_row["candidates"])
        rule = rule_for_slot(slot, context.rules)
        slot_groups = rules_groups(context.rules, slot)
        # Strict call level (call_level_pool_and_balance_contract Â§1): the member's level must be
        # in the duty's level set; a pool (several levels) is filled normally, and only a duty
        # with no level at all is unresolved and never auto-filled.
        required_calls = required_call_levels(slot, rule, slot_groups)
        if not required_calls:
            skipped += 1
            review += 1
            add_event(
                db,
                run=run,
                slot=slot,
                action=ACTION_SKIPPED,
                severity="warning",
                reason=call_level_missing_message(rule.label if rule else slot.duty_type)
                + ". Safe Auto-Fill left this slot open.",
                details={
                    "slot_id": str(slot.id),
                    "strict_call_level": True,
                    "problem": "call_level_missing",
                    "required_call_levels": [],
                    "candidate_count": len(candidates),
                },
            )
            continue

        candidate = safe_candidate(
            candidates,
            required_calls=required_calls,
            strict_call_level=options.strict_call_level,
        )
        if candidate is None:
            skipped += 1
            if candidates:
                best_status = str(candidates[0].get("candidate_status"))
                if best_status == "blocked":
                    blocked += 1
                else:
                    review += 1
            else:
                blocked += 1
            add_event(
                db,
                run=run,
                slot=slot,
                action=ACTION_BLOCKED
                if not candidates or str(candidates[0].get("candidate_status")) == "blocked"
                else ACTION_SKIPPED,
                severity="warning" if candidates else "error",
                reason=first_risky_reason(candidates),
                details={
                    "slot_id": str(slot.id),
                    "strict_call_level": options.strict_call_level,
                    "required_call_levels": sorted(required_calls),
                    "candidate_count": len(candidates),
                    "best_candidate": candidates[0] if candidates else None,
                },
            )
            continue

        reason = "Auto-filled with the top safe same-call suggestion. " + " ".join(
            str(item) for item in candidate["reasons"][:2]
        )
        save_began = perf_counter()
        try:
            assignment_result = assign_person_to_slot(
                db,
                slot_id=slot.id,
                person_id=UUID(str(candidate["person_id"])),
                source=AUTO_FILL_ASSIGNMENT_SOURCE,
                commit=False,
                context=context if options.use_cached_context else None,
            )
        except RotaAssignmentError as exc:
            skipped += 1
            review += 1
            slot = db.get(DutySlot, slot.id, options=[selectinload(DutySlot.unit)])
            if slot is None:
                continue
            add_event(
                db,
                run=run,
                slot=slot,
                action=ACTION_SKIPPED,
                severity="warning",
                reason=exc.message,
                details={"candidate": candidate, "validation": exc.validation},
            )
            continue

        save_ms += (perf_counter() - save_began) * 1000
        assigned += 1
        add_provisional_assignment(context, slot, UUID(str(candidate["person_id"])))
        slot = db.get(DutySlot, slot.id, options=[selectinload(DutySlot.unit)])
        if slot is None:
            continue
        assignment = assignment_result["assignment"]
        if isinstance(assignment, dict):
            created_assignment_ids.append(UUID(str(assignment['id'])))
        add_event(
            db,
            run=run,
            slot=slot,
            action=ACTION_ASSIGNED,
            severity="info",
            reason=reason,
            details={
                "candidate": candidate,
                "validation": assignment_result.get("validation"),
                "strict_call_level": options.strict_call_level,
                "required_call_levels": sorted(required_calls),
            },
            person_id=str(candidate["person_id"]),
            assignment_id=str(assignment["id"]) if isinstance(assignment, dict) else None,
        )

    from app.services.allocation_proposal_fairness import refine_atomic_auto_fill
    fairness_refinement, changes = refine_atomic_auto_fill(
        db, month, created_assignment_ids, eligible_slot_ids=[slot.id for slot in slots])
    recovered = fairness_refinement.get('coverage_assignments', [])
    if recovered:
        prior_outcomes = {}
        for event in db.scalars(select(RotaAutoFillEvent).where(
                RotaAutoFillEvent.run_id == run.id,
                RotaAutoFillEvent.action.in_([ACTION_BLOCKED, ACTION_SKIPPED]))):
            prior_outcomes.setdefault(event.duty_slot_id, []).append(event)
        for recovery in recovered:
            assignment = db.get(DutyAssignment, UUID(recovery['assignment_id']))
            slot = assignment.duty_slot
            earlier = prior_outcomes.get(slot.id, [])
            if earlier:
                skipped -= 1
                if any(event.action == ACTION_BLOCKED for event in earlier):
                    blocked -= 1
                else:
                    review -= 1
                for event in earlier:
                    event.details = {**(event.details or {}),
                        'resolved_by_final_coverage': {
                            'assignment_id': recovery['assignment_id'],
                            'person_id': recovery['person_id'],
                            'unit_id': recovery['unit_id'],
                            'initial_outcome_preserved': True}}
            assigned += 1
            add_event(db, run=run, slot=slot, action=ACTION_ASSIGNED, severity='info',
                reason='Filled through complete-schedule coverage repair and final safety checks.',
                details={'coverage_recovery': recovery,
                    'validation': {'status': 'clear', 'issues': [], 'requires_override': False},
                    'strict_call_level': True},
                person_id=recovery['person_id'], assignment_id=recovery['assignment_id'])
    for event in db.scalars(select(RotaAutoFillEvent).where(
            RotaAutoFillEvent.run_id == run.id, RotaAutoFillEvent.action == ACTION_ASSIGNED)):
        change = changes.get(event.assignment_id)
        if change:
            details = dict(event.details or {})
            event.person_id = UUID(change['person_id'])
            event.reason = 'Auto-filled and balanced through the complete final schedule safety checks.'
            event.details = {**details, 'initial_candidate': details.get('candidate'),
                'initial_validation': details.get('validation'),
                'candidate': {'person_id': change['person_id'], 'person_name': change['person_name']},
                'validation': {'status': 'clear', 'issues': [], 'requires_override': False},
                'final_balance': change}
    run.assigned_slots = assigned
    run.status = "completed"
    run.skipped_slots = skipped
    run.review_slots = review
    run.blocked_slots = blocked
    if options.use_cached_context:
        performance = context.timings
    performance["save_ms"] = save_ms
    run.summary = {
        **run.summary,
        "allocation_mode": (context.rules if context else get_phase_one_rules(db)[1]).fairness_rules.allocation_mode,
        "performance": {k: round(v, 2) for k, v in performance.items()},
        "assigned_slots": assigned,
        "skipped_slots": skipped,
        "review_slots": review,
        "blocked_slots": blocked,
        "fairness_refinement": fairness_refinement,
    }
    db.commit()
    return auto_fill_run_to_dict(hydrate_auto_fill_run(db, run.id))


def run_safe_auto_fill(db: Session, month: str, options: AutoFillOptions | None = None):
    """Compatibility entry point; operational writes succeed or roll back together."""
    try:
        return _run_safe_auto_fill(db, month, options)
    except Exception:
        run_id = db.info.get("auto_fill_run")
        db.rollback()
        if run_id and (run := db.get(RotaAutoFillRun, run_id)):
            run.status = "failed"
            run.summary = {**run.summary, "error": "Run failed; proposed assignments rolled back."}
            db.commit()
        raise
    finally:
        db.info.pop("auto_fill_run", None)


def hydrate_auto_fill_run(db: Session, run_id: UUID) -> RotaAutoFillRun:
    run = db.scalars(
        select(RotaAutoFillRun)
        .where(RotaAutoFillRun.id == run_id)
        .options(
            selectinload(RotaAutoFillRun.events)
            .selectinload(RotaAutoFillEvent.duty_slot)
            .selectinload(DutySlot.unit),
            selectinload(RotaAutoFillRun.events).selectinload(RotaAutoFillEvent.person),
            selectinload(RotaAutoFillRun.events).selectinload(RotaAutoFillEvent.assignment),
        )
    ).one()
    return run


def latest_auto_fill_run(db: Session, rota_period_id: UUID) -> RotaAutoFillRun | None:
    return db.scalars(
        select(RotaAutoFillRun)
        .where(RotaAutoFillRun.rota_period_id == rota_period_id)
        .options(
            selectinload(RotaAutoFillRun.events)
            .selectinload(RotaAutoFillEvent.duty_slot)
            .selectinload(DutySlot.unit),
            selectinload(RotaAutoFillRun.events).selectinload(RotaAutoFillEvent.person),
            selectinload(RotaAutoFillRun.events).selectinload(RotaAutoFillEvent.assignment),
        )
        .order_by(RotaAutoFillRun.created_at.desc())
    ).first()


def auto_fill_month(db: Session, month: str) -> dict[str, object]:
    period, _scope = monthly_setup(db, month)
    run = latest_auto_fill_run(db, period.id)
    return {
        "month": month,
        "latest_run": auto_fill_run_to_dict(run) if run else None,
    }


def auto_fill_run_to_dict(run: RotaAutoFillRun) -> dict[str, object]:
    return {
        "id": str(run.id),
        "status": run.status,
        "total_slots": run.total_slots,
        "assigned_slots": run.assigned_slots,
        "skipped_slots": run.skipped_slots,
        "review_slots": run.review_slots,
        "blocked_slots": run.blocked_slots,
        "summary": run.summary,
        "created_at": run.created_at.isoformat(),
        "events": [
            auto_fill_event_to_dict(event)
            for event in sorted(run.events, key=lambda item: item.created_at)
        ],
    }


def auto_fill_event_to_dict(event: RotaAutoFillEvent) -> dict[str, object]:
    details = event.details or {}
    return {
        "id": str(event.id),
        "slot_id": str(event.duty_slot_id) if event.duty_slot_id else None,
        "assignment_id": str(event.assignment_id) if event.assignment_id else None,
        "person_id": str(event.person_id) if event.person_id else None,
        "person_name": event.person.canonical_name if event.person else None,
        "unit_name": event.duty_slot.unit.name
        if event.duty_slot and event.duty_slot.unit
        else details.get("unit_name"),
        "unit_code": event.duty_slot.unit.code
        if event.duty_slot and event.duty_slot.unit
        else details.get("unit_code"),
        "duty_date": event.duty_slot.duty_date.isoformat()
        if event.duty_slot
        else details.get("duty_date"),
        "duty_type": event.duty_slot.duty_type if event.duty_slot else details.get("duty_type"),
        "action": event.action,
        "severity": event.severity,
        "reason": event.reason,
        "details": event.details,
        "created_at": event.created_at.isoformat(),
    }
