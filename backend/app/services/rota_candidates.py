"""Candidate ranking for a slot.

Pool = the slot-safety lists (available, warning, blocked). Each candidate is fully
validated, then scored (lower is better) from status, monthly burden (total, 24h,
weekend 24h, same weekday/weekend type, same family, same campus), fairness vs the month
average, rest gap to the nearest saved duty, slot safety and override need.

Candidate validation shares the month snapshot and each slot's safety calculation.
An uncached reference path remains available for parity and performance checks.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta
from types import SimpleNamespace
from time import perf_counter
from uuid import UUID, uuid4

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models import DutyAssignment, DutySlot, Person, RotaPeriod
from app.services.allocation_duty_rounds import REPEAT_WEIGHT, greedy_penalty
from app.services.leave import month_bounds
from app.services.history_fairness import (
    OFFICIAL_STATUSES,
    historical_score,
    history_context,
    nearby_duties,
    unique_assignments,
)
from app.services.rota_assignment import (
    active_assignment,
    campus_for_slot,
    hydrate_slot,
    rule_group_for_slot,
    slot_month,
    validate_assignment,
)
from app.services.rota_rules import RotaPhaseOneRules, get_phase_one_rules
from app.services.rota_safety import (
    SAFETY_HARD_BLOCK,
    SAFETY_WARNING,
    assignment_indexes,
    assignments_for_month,
    assignments_for_safety,
    leaves_by_day_and_person,
    postings_for_month,
    slot_safety,
)
from app.services.rota_setup import monthly_setup
from app.services.rota_template import PHASE4_SLOT_SOURCE

CANDIDATE_ELIGIBLE = "eligible"
CANDIDATE_REVIEW = "needs_review"
CANDIDATE_BLOCKED = "blocked"

# Ranking tiers folded into one integer score (docs/limits_callevel_fairness_contract.md 2):
# a tight candidate (an individual limit or a unit staffing hard block would be hit) always
# ranks after a non-tight one; then the distance below the call-level target dominates (one
# duty = EQUALITY_WEIGHT); the remaining soft burden only breaks ties. Keeping it one sum keeps
# the browser GPU kernel (which sums the score parts) in parity with the server order.
TIGHT_WEIGHT = 100_000_000
EQUALITY_WEIGHT = 100_000
TIGHT_CODES = frozenset(
    {
        "monthly_24hr_limit",
        "monthly_weekend_24hr_limit",
        "monthly_same_group_limit",
        "monthly_same_campus_limit",
        "unit_safety_hard_block",
    }
)


@dataclass
class CandidateContext:
    month: str
    starts_on: object
    ends_on: object
    rules: RotaPhaseOneRules
    postings: list
    leaves: dict
    assignments: list[DutyAssignment]
    same_day_assignments: dict
    previous_day_assignments: dict
    assignments_by_person: dict[UUID, list[DutyAssignment]]
    average_assignments: float
    history: dict
    nearby_assignments: dict
    people: dict
    timings: dict
    # ``{call_level: slots / members}`` for the month (fairness_targets), loaded on first use.
    fairness_targets: dict | None = None
    # Monthly objective membership, distinct from each duty's dated eligibility.
    fairness_member_levels: dict | None = None
    fairness_person_targets: dict | None = None
    fairness_available_days: dict | None = None
    # Immutable OT inputs; retained when optimizer copies/removes mutable duties.
    ot_guard: object | None = None
    ordinary_fallback_ids: frozenset = frozenset()
    # Scope is immutable within this planning snapshot. Keep it when dataclass
    # copies narrow postings for individual validation; dynamic attributes vanish.
    allocation_scope_cache: dict = field(default_factory=dict)
    duty_type_context: object | None = None


def candidate_context(db: Session, month: str, *, prospective_slots=(), rules=None) -> CandidateContext:
    began = perf_counter()
    prospective_slots = tuple(prospective_slots)
    starts_on, ends_on = month_bounds(month)
    if rules is None:
        _rule_version, rules = get_phase_one_rules(db)
    postings = postings_for_month(db, starts_on, ends_on)
    leaves = leaves_by_day_and_person(db, month, rules=rules, prospective_slots=prospective_slots)
    assignments = assignments_for_month(db, starts_on, ends_on)
    assignments = unique_assignments(a for a in assignments if active_assignment(a))
    same_day_assignments, previous_day_assignments = assignment_indexes(
        assignments_for_safety(db, starts_on, ends_on), rules
    )
    assignments_by_person: dict[UUID, list[DutyAssignment]] = defaultdict(list)
    for assignment in assignments:
        if active_assignment(assignment):
            assignments_by_person[assignment.person_id].append(assignment)
    average = (
        sum(len(items) for items in assignments_by_person.values()) / len(assignments_by_person)
        if assignments_by_person
        else 0.0
    )
    buffer = timedelta(hours=rules.rest_rules.minimum_gap_after_24hr_hours + 48)
    nearby_start = datetime.combine(starts_on, time.min) - buffer
    nearby_end = datetime.combine(ends_on, time.max) + buffer
    from app.services.ot_calendar_feature import is_enabled as ot_calendar_enabled
    ot_guard = None
    if ot_calendar_enabled(db):
        from app.services.ot_assignment_context import load_assignment_guard
        ot_guard = load_assignment_guard(db, month, rules, prospective_slots=prospective_slots)
        if ot_guard.horizon_start is not None:
            nearby_start = min(nearby_start, ot_guard.horizon_start - buffer)
            nearby_end = max(nearby_end, ot_guard.horizon_end)
    nearby = defaultdict(list)
    for assignment in db.scalars(
        select(DutyAssignment)
        .join(DutyAssignment.duty_slot)
        .outerjoin(DutySlot.rota_period)
        .where(
            DutySlot.ends_at >= nearby_start,
            DutySlot.starts_at <= nearby_end,
            or_(DutySlot.source == PHASE4_SLOT_SOURCE, RotaPeriod.status.in_(OFFICIAL_STATUSES)),
        )
        .options(selectinload(DutyAssignment.duty_slot))
    ):
        nearby[assignment.person_id].append(assignment)
    result = CandidateContext(
        month=month,
        starts_on=starts_on,
        ends_on=ends_on,
        rules=rules,
        postings=postings,
        leaves=leaves,
        assignments=assignments,
        same_day_assignments=same_day_assignments,
        previous_day_assignments=previous_day_assignments,
        assignments_by_person=assignments_by_person,
        average_assignments=average,
        history=history_context(db, starts_on),
        nearby_assignments=nearby,
        people={p.person_id: p.person for p in postings},
        timings={"load_ms": 0.0, "validation_ms": 0.0, "scoring_ms": 0.0, "safety_ms": 0.0},
    )
    result.ot_guard = ot_guard
    # Reuse the canonical dated eligibility context without coupling structural
    # opportunities to the changing provisional-assignment order.
    from app.models import Unit
    from app.services.extra_duty import ExtraDutyContext
    from app.services.allocation_scope import locked_unit_ids
    opportunity_slots = list(db.scalars(select(DutySlot).where(
            DutySlot.duty_date >= starts_on, DutySlot.duty_date <= ends_on,
            DutySlot.source == PHASE4_SLOT_SOURCE)))
    opportunity_slots = list({getattr(s, 'id', None) or (
        s.duty_date, s.duty_type, s.unit_id, s.starts_at, s.ends_at): s
        for s in [*opportunity_slots, *prospective_slots]}.values())
    result.duty_type_context = ExtraDutyContext(month=month, rules=rules, postings=postings,
        leaves=leaves, assignments=[], slots=[],
        units={u.id: u for u in db.scalars(select(Unit))})
    result.duty_type_context.slots = opportunity_slots
    period_id = next((getattr(s, 'rota_period_id', None) for s in opportunity_slots
                      if getattr(s, 'rota_period_id', None)), None)
    if period_id is None:
        period_id = db.scalar(select(RotaPeriod.id).where(
            RotaPeriod.starts_on == starts_on, RotaPeriod.ends_on == ends_on))
    if period_id is not None:
        result.duty_type_context.included_unit_ids = locked_unit_ids(db, period_id, result)
    result.timings["load_ms"] = (perf_counter() - began) * 1000
    return result


def add_provisional_assignment(context: CandidateContext, slot: DutySlot, person_id: UUID):
    """Update all dependent indexes without writing an operational assignment."""
    assignment = SimpleNamespace(
        id=uuid4(), person_id=person_id, duty_slot_id=slot.id, duty_slot=slot, status="assigned"
    )
    context.assignments.append(assignment)
    context.assignments_by_person[person_id].append(assignment)
    context.nearby_assignments[person_id].append(assignment)
    same, previous = assignment_indexes([assignment], context.rules)
    for index, additions in [
        (context.same_day_assignments, same),
        (context.previous_day_assignments, previous),
    ]:
        for day, people in additions.items():
            for person, items in people.items():
                index.setdefault(day, {}).setdefault(person, []).extend(items)
    context.average_assignments = sum(
        len(items) for items in context.assignments_by_person.values()
    ) / max(1, len(context.assignments_by_person))
    return assignment


def candidate_pool_from_safety(safety: dict[str, object]) -> list[tuple[dict[str, object], str]]:
    rows: list[tuple[dict[str, object], str]] = []
    for row in safety.get("available_people", []):
        if isinstance(row, dict):
            rows.append((row, CANDIDATE_ELIGIBLE))
    for row in safety.get("warning_people", []):
        if isinstance(row, dict):
            rows.append((row, CANDIDATE_REVIEW))
    for row in safety.get("hard_blocked_people", []):
        if isinstance(row, dict):
            rows.append((row, CANDIDATE_BLOCKED))
    seen: set[str] = set()
    unique: list[tuple[dict[str, object], str]] = []
    rank = {CANDIDATE_ELIGIBLE: 0, CANDIDATE_REVIEW: 1, CANDIDATE_BLOCKED: 2}
    for row, status in sorted(rows, key=lambda item: rank[item[1]]):
        person_id = str(row.get("person_id", ""))
        if not person_id or person_id in seen:
            continue
        seen.add(person_id)
        unique.append((row, status))
    return unique


def active_slots_for_person(assignments: list[DutyAssignment], slot: DutySlot) -> list[DutySlot]:
    return [
        assignment.duty_slot
        for assignment in assignments
        if active_assignment(assignment) and assignment.duty_slot_id != slot.id
    ]


def duty_counts(
    slots: list[DutySlot], target_slot: DutySlot, rules: RotaPhaseOneRules, eligible_types=None
) -> dict[str, int]:
    target_group = rule_group_for_slot(target_slot, rules)
    target_campus = campus_for_slot(target_slot)
    target_is_weekend = target_slot.duty_date.weekday() >= 5
    same_day_type = sum(1 for slot in slots if (slot.duty_date.weekday() >= 5) == target_is_weekend)
    return {
        "total_assignments": len(slots),
        "target_is_weekend": int(target_is_weekend),
        "same_day_type": same_day_type,
        "weekday_assignments": sum(1 for slot in slots if slot.duty_date.weekday() < 5),
        "weekend_assignments": sum(1 for slot in slots if slot.duty_date.weekday() >= 5),
        "total_24hr": sum(1 for slot in slots if slot.is_24hr),
        "weekend_24hr": sum(1 for slot in slots if slot.is_24hr and slot.duty_date.weekday() >= 5),
        "same_group": sum(1 for slot in slots if rule_group_for_slot(slot, rules) == target_group),
        "same_duty_type": sum(1 for slot in slots if slot.duty_type == target_slot.duty_type),
        "duty_rounds": greedy_penalty(Counter(slot.duty_type for slot in slots), target_slot.duty_type, eligible_types),
        "same_campus": sum(
            1 for slot in slots if target_campus and campus_for_slot(slot) == target_campus
        ),
    }


def nearest_rest_gap_hours(slots: list[DutySlot], target_slot: DutySlot) -> float | None:
    gaps: list[float] = []
    for slot in slots:
        if slot.ends_at <= target_slot.starts_at:
            gaps.append((target_slot.starts_at - slot.ends_at).total_seconds() / 3600)
        elif slot.starts_at >= target_slot.ends_at:
            gaps.append((slot.starts_at - target_slot.ends_at).total_seconds() / 3600)
        else:
            gaps.append(0)
    return min(gaps) if gaps else None


def validation_status_for_pool(pool_status: str, validation: dict[str, object]) -> str:
    issue_rows = [
        issue
        for issue in validation.get("issues", [])
        if isinstance(issue, dict) and issue.get("code") not in {"unit_safety_review"}
    ]
    if any(issue.get("severity") in {"blocked", "error"} for issue in issue_rows):
        return CANDIDATE_BLOCKED
    if pool_status == CANDIDATE_BLOCKED:
        return CANDIDATE_BLOCKED
    if pool_status == CANDIDATE_REVIEW or any(
        issue.get("severity") == "warning" for issue in issue_rows
    ):
        return CANDIDATE_REVIEW
    return CANDIDATE_ELIGIBLE


def candidate_score(
    *,
    status: str,
    counts: dict[str, int],
    rest_gap_hours: float | None,
    average_assignments: float,
    slot_safety_status: str,
    validation: dict[str, object],
    rules: RotaPhaseOneRules,
    target: float | None = None,
    tight: bool | None = None,
) -> tuple[int, dict[str, int]]:
    """Penalty score for a candidate (lower = better) and its components for display.

    Ranking order (docs/limits_callevel_fairness_contract.md section 2), as weight tiers:
    1. tight (an individual limit or a unit staffing hard block would be hit): +100,000,000
       in ``validation``;
    2. distance from the call-level target (month duties, all campuses, minus ``target``):
       ``fairness`` = 100,000 per duty, so the member furthest below target ranks first (the
       fewest month duties within one call level). Without a target the month average is used;
    3. soft burden as a tie-break: same weekday-or-weekend type x30, total duties x6, 24h x10,
       weekend 24h x12, same family x5,
       rest gap below the rule 80 (or within +12h 15), slot
       staffing 10/25, override needed 20; same campus x2 only for a tight candidate (campus
       is considered only once hard limits are reached).
    Between 2 and 3, the duty-type rounds rule (``allocation_duty_rounds.greedy_penalty``,
    capped below one duty of fairness): fewer of this type, and this type being the
    member's least-held, rank first. It is a separate part, not in ``burden``.
    Status (eligible 0 / review 35 / blocked 1000) is also sorted first by the callers. Note the
    "burden" part already includes same_day_type and weekend, so those count twice.
    """
    if tight is None:
        tight = is_tight(validation)
    status_penalty = {CANDIDATE_ELIGIBLE: 0, CANDIDATE_REVIEW: 35, CANDIDATE_BLOCKED: 1000}[status]
    burden_penalty = (
        counts["same_day_type"] * 30
        + counts["total_assignments"] * 6
        + counts["total_24hr"] * 10
        + counts["weekend_24hr"] * 12
        + counts["same_group"] * 5
        + (counts["same_campus"] * 2 if tight else 0)
    )
    reference = average_assignments if target is None else target
    fairness_penalty = round((counts["total_assignments"] - reference) * 1000) * (
        EQUALITY_WEIGHT // 1000
    )
    rest_penalty = 0
    if rest_gap_hours is not None:
        minimum_rest = rules.rest_rules.minimum_gap_after_24hr_hours
        if rest_gap_hours < minimum_rest:
            rest_penalty = 80
        elif rest_gap_hours < minimum_rest + 12:
            rest_penalty = 15
    staffing_penalty = 0
    if slot_safety_status == SAFETY_WARNING:
        staffing_penalty = 10
    elif slot_safety_status == SAFETY_HARD_BLOCK:
        staffing_penalty = 25
    validation_penalty = (20 if validation.get("requires_override") else 0) + (
        TIGHT_WEIGHT if tight else 0
    )
    parts = {
        "status": status_penalty,
        "same_day_type": counts["same_day_type"] * 30,
        "burden": burden_penalty,
        "weekend": counts["weekend_24hr"] * 12,
        "rest": rest_penalty,
        "staffing": staffing_penalty,
        "fairness": fairness_penalty,
        "duty_rounds": counts.get("duty_rounds", 0),
        "validation": validation_penalty,
    }
    return sum(parts.values()), parts


def is_tight(validation: dict[str, object]) -> bool:
    """A hard limit would be hit: an individual duty limit or a unit staffing hard block."""
    return any(
        isinstance(item, dict) and item.get("code") in TIGHT_CODES
        for item in validation.get("issues", [])
    )


def context_targets(db: Session, context: CandidateContext) -> dict:
    """The month's call-level targets, computed once per context from its preloaded data."""
    if context.fairness_targets is None:
        from app.services.fairness_targets import policy_target_basis

        # A failed policy load must not silently become a different fairness policy.
        context.fairness_available_days = {}
        (context.fairness_targets, context.fairness_member_levels,
         context.fairness_person_targets) = policy_target_basis(
            db, context.month, context.rules, postings=context.postings, leaves=context.leaves,
            availability_out=context.fairness_available_days,
        )
    return context.fairness_targets


def candidate_reasons(
    *,
    status: str,
    safety_row: dict[str, object],
    counts: dict[str, int],
    rest_gap_hours: float | None,
    average_assignments: float,
    validation: dict[str, object],
    rules: RotaPhaseOneRules,
) -> list[str]:
    reasons: list[str] = []
    if status == CANDIDATE_ELIGIBLE:
        reasons.append("No person-specific leave or rest blocker was found.")
    elif status == CANDIDATE_REVIEW:
        reasons.append(
            "This candidate can be considered, but needs board review before assignment."
        )
    else:
        reasons.append(
            "This candidate has a hard blocker and should not be used without a deliberate override."
        )

    for blocker in safety_row.get("blockers", []):
        if isinstance(blocker, dict) and blocker.get("label"):
            reasons.append(str(blocker["label"]))

    reasons.append(
        f"Current month load: {counts['total_assignments']} duties, {counts['total_24hr']} 24-hour, {counts['weekend_24hr']} weekend 24-hour."
    )
    target_day_text = "weekend" if counts["target_is_weekend"] else "weekday"
    reasons.append(f"Same {target_day_text} load this month: {counts['same_day_type']} duties.")
    reasons.append(f"Same duty group already assigned this month: {counts['same_group']}.")
    if "same_duty_type" in counts:
        reasons.append(
            f"Same duty type already assigned this month: {counts['same_duty_type']}"
            + (" (other duty types come first in this member's rounds)." if counts.get("duty_rounds", 0)
               >= REPEAT_WEIGHT else ".")
        )

    if rest_gap_hours is None:
        reasons.append("No saved duty assignment found nearby in this month.")
    else:
        rest_text = f"Nearest saved duty gap is {round(rest_gap_hours, 1)} hour(s)."
        if rest_gap_hours < rules.rest_rules.minimum_gap_after_24hr_hours:
            rest_text += f" This is below the configured {rules.rest_rules.minimum_gap_after_24hr_hours}-hour rest rule."
        reasons.append(rest_text)

    if counts["total_assignments"] <= average_assignments:
        reasons.append("Duty load is at or below the current assigned-member average.")
    else:
        reasons.append(
            "Duty load is above the current assigned-member average, so fairness score is lower."
        )

    for row in validation.get("issues", []):
        if isinstance(row, dict) and row.get("message"):
            message = str(row["message"])
            if message not in reasons:
                reasons.append(message)
    return reasons


def candidate_to_dict(
    db: Session,
    *,
    slot: DutySlot,
    safety_row: dict[str, object],
    pool_status: str,
    context: CandidateContext,
    safety=None,
    optimized: bool = True,
) -> dict[str, object] | None:
    person_id = UUID(str(safety_row["person_id"]))
    person = context.people.get(person_id) or db.get(Person, person_id)
    if person is None:
        return None
    replace_existing = any(active_assignment(assignment) for assignment in slot.assignments)
    validation_began = perf_counter()
    validation = validate_assignment(
        db,
        slot=slot,
        person=person,
        replace_existing=replace_existing,
        context=context if optimized else None,
        safety=safety if optimized else None,
    )
    context.timings["validation_ms"] += (perf_counter() - validation_began) * 1000
    scoring_began = perf_counter()
    status = validation_status_for_pool(pool_status, validation)
    person_slots = active_slots_for_person(
        context.assignments_by_person.get(person_id, []),
        slot,
    )
    from app.services.duty_type_opportunities import structural_types
    opportunity_context = getattr(context, "duty_type_context", None)
    types = structural_types(opportunity_context, person_id) if opportunity_context is not None else None
    counts = duty_counts(person_slots, slot, context.rules, types)
    rest_gap_hours = nearest_rest_gap_hours(
        nearby_duties(
            db,
            slot,
            person_id,
            context.rules.rest_rules.minimum_gap_after_24hr_hours,
            assignments=context.nearby_assignments.get(person_id, []) if optimized else None,
        ),
        slot,
    )
    call_level = safety_row.get("call_level") or person.call_level
    targets = context_targets(db, context)
    fairness_level = (context.fairness_member_levels or {}).get(person_id, call_level)
    target = targets.get(fairness_level)
    from app.services.allocation_fairness_policy import person_target
    target = person_target(context, person_id, target)
    tight = is_tight(validation)
    score, score_parts = candidate_score(
        status=status,
        counts=counts,
        rest_gap_hours=rest_gap_hours,
        average_assignments=context.average_assignments,
        slot_safety_status=str(validation["slot_safety"]["safety_status"]),
        validation=validation,
        rules=context.rules,
        target=target,
        tight=tight,
    )
    historical = historical_score(context.history, person_id, slot)
    score_parts["historical_fairness"] = historical["penalty"]
    score += historical["penalty"]
    context.timings["scoring_ms"] += (perf_counter() - scoring_began) * 1000
    return {
        "person_id": str(person.id),
        "person_name": person.canonical_name,
        "call_level": call_level,
        "fairness_call_level": fairness_level,
        "posting_type": safety_row.get("posting_type"),
        "candidate_status": status,
        "tight": tight,
        "call_level_target": None if target is None else round(target, 2),
        "target_distance": None
        if target is None
        else round(counts["total_assignments"] - target, 2),
        "rank_score": score,
        "score_parts": score_parts,
        "requires_override": bool(validation.get("requires_override")),
        "validation_status": validation.get("status"),
        "validation_issues": validation.get("issues", []),
        "counts": counts,
        "history": historical,
        "rest_gap_hours": None if rest_gap_hours is None else round(rest_gap_hours, 1),
        "reasons": [historical["reason"]]
        + (
            [
                f"Call-level target this month: {target:.2f} duties; this member has "
                f"{counts['total_assignments']} ({counts['total_assignments'] - target:+.2f})."
            ]
            if target is not None
            else []
        )
        + (["A hard limit would be hit (individual limit or unit staffing)."] if tight else [])
        + candidate_reasons(
            status=status,
            safety_row=safety_row,
            counts=counts,
            rest_gap_hours=rest_gap_hours,
            average_assignments=context.average_assignments,
            validation=validation,
            rules=context.rules,
        ),
    }


def slot_candidates_with_context(
    db: Session,
    *,
    slot: DutySlot,
    context: CandidateContext,
    limit: int | None = None,
    optimized: bool = True,
) -> dict[str, object]:
    safety_began = perf_counter()
    safety = slot_safety(
        slot=slot,
        rules=context.rules,
        postings=context.postings,
        leaves=context.leaves,
        same_day_assignments=context.same_day_assignments,
        previous_day_assignments=context.previous_day_assignments,
    )
    context.timings["safety_ms"] += (perf_counter() - safety_began) * 1000
    pool = candidate_pool_from_safety(safety)
    candidates = [
        candidate
        for safety_row, status in pool
        if (
            candidate := candidate_to_dict(
                db,
                slot=slot,
                safety_row=safety_row,
                pool_status=status,
                context=context,
                safety=safety,
                optimized=optimized,
            )
        )
        is not None
    ]
    status_order = {CANDIDATE_ELIGIBLE: 0, CANDIDATE_REVIEW: 1, CANDIDATE_BLOCKED: 2}
    candidates.sort(
        key=lambda item: (
            status_order[str(item["candidate_status"])],
            int(item["rank_score"]),
            str(item["person_name"]),
            str(item["person_id"]),
        )
    )
    if limit is not None:
        candidates = candidates[:limit]
    return {
        "slot_id": str(slot.id),
        "duty_date": slot.duty_date.isoformat(),
        "duty_type": slot.duty_type,
        "unit_id": str(slot.unit_id) if slot.unit_id else None,
        "unit_name": slot.unit.name if slot.unit else None,
        "unit_code": slot.unit.code if slot.unit else None,
        "safety_status": safety["safety_status"],
        "candidates": candidates,
    }


def slot_candidates(db: Session, slot_id: UUID, limit: int | None = None) -> dict[str, object]:
    slot = hydrate_slot(db, slot_id)
    context = candidate_context(db, slot_month(slot))
    return slot_candidates_with_context(db, slot=slot, context=context, limit=limit)


def month_candidate_slots(db: Session, month: str, limit_per_slot: int = 5) -> dict[str, object]:
    period, _scope = monthly_setup(db, month)
    context = candidate_context(db, month)
    slots = list(
        db.scalars(
            select(DutySlot)
            .where(
                DutySlot.rota_period_id == period.id,
                DutySlot.source == PHASE4_SLOT_SOURCE,
            )
            .options(
                selectinload(DutySlot.unit),
                selectinload(DutySlot.assignments).selectinload(DutyAssignment.person),
            )
            .order_by(DutySlot.duty_date, DutySlot.duty_type, DutySlot.slot_label)
        )
    )
    rows = [
        slot_candidates_with_context(db, slot=slot, context=context, limit=limit_per_slot)
        for slot in slots
    ]
    all_candidates = [candidate for row in rows for candidate in row["candidates"]]
    return {
        "month": month,
        "summary": {
            "slots_checked": len(rows),
            "slots_with_candidates": sum(1 for row in rows if row["candidates"]),
            "eligible_candidates": sum(
                1 for item in all_candidates if item["candidate_status"] == CANDIDATE_ELIGIBLE
            ),
            "needs_review_candidates": sum(
                1 for item in all_candidates if item["candidate_status"] == CANDIDATE_REVIEW
            ),
            "blocked_candidates": sum(
                1 for item in all_candidates if item["candidate_status"] == CANDIDATE_BLOCKED
            ),
        },
        "slots": rows,
    }
