"""Direct auto-fill must recover safe coverage atomically and preserve attempt history."""
from collections import Counter
from datetime import date

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, LeaveRequest, RotaAutoFillEvent
from app.services.extra_duty_verify import check_month
from app.services.extra_duty import _slot_view
from app.services.rota_candidates import candidate_context
from app.services.rota_optimizer import validate_plan
from app.services.rota_auto_fill import run_safe_auto_fill, AutoFillOptions
from tests.test_balance_duties import (
    db as db, edit_rules, relaxed, make_unit, setup_month, member, make_slot,
)


def configure(rules):
    relaxed(rules)
    rules.fairness_rules.allocation_mode = "equal_counts"


def trap(db, cross_unit):
    edit_rules(db, configure)
    original = make_unit(db, "UNIT_I")
    alternate = make_unit(db, "UNIT_II") if cross_unit else original
    setup_month(db, [original, alternate] if cross_unit else [original])
    alpha = member(db, "Alpha flexible", original)
    beta = member(db, "Beta available first day only", alternate)
    slots = [make_slot(db, original, date(2026, 5, day)) for day in [10, 11]]
    db.add(LeaveRequest(person=beta, leave_type="ANNUAL_LEAVE", leave_slot="PM",
                        starts_on=date(2026, 5, 11), ends_on=date(2026, 5, 11), status="approved"))
    db.commit()
    # Establish a genuinely safe witness before asking the generator to find it:
    # Beta's first duty ends08:00, before PM leave; Alpha takes the second duty.
    witness_slots = {str(slots[0].id): _slot_view(slots[0], alternate),
                     str(slots[1].id): slots[1]}
    witness = {str(slots[0].id): str(beta.id), str(slots[1].id): str(alpha.id)}
    assert not validate_plan(db, candidate_context(db, "2026-05"), witness_slots, witness)
    return slots, alpha, beta


@pytest.mark.parametrize("cross_unit", [False, True])
def test_direct_auto_fill_recovers_two_day_leave_trap_and_final_audit(db, cross_unit):
    slots, alpha, beta = trap(db, cross_unit)
    result = run_safe_auto_fill(db, "2026-05")
    assert result["assigned_slots"] == 2
    assert result["skipped_slots"] == result["blocked_slots"] == result["review_slots"] == 0
    rows = list(db.scalars(select(DutyAssignment)))
    assert Counter(row.person_id for row in rows) == {alpha.id: 1, beta.id: 1}
    assert next(row for row in rows if row.duty_slot_id == slots[1].id).person_id == alpha.id
    assert check_month(db, "2026-05")["ok"]
    events = list(db.scalars(select(RotaAutoFillEvent)))
    assigned = [event for event in events if event.action == "assigned"]
    assert len(assigned) == 2
    for event in assigned:
        assert event.person_id == db.get(DutyAssignment, event.assignment_id).person_id
    old_attempts = [event for event in events if event.action in {"blocked", "skipped"}]
    assert old_attempts, "The original failed attempt must remain attributable"
    assert all(event.details["resolved_by_final_coverage"]["initial_outcome_preserved"] for event in old_attempts)
    assert len(result["summary"]["fairness_refinement"]["coverage_assignments"]) == 1


def test_direct_coverage_repair_obeys_selected_slot_limit(db):
    slots, _alpha, _beta = trap(db, True)
    result = run_safe_auto_fill(db, "2026-05", AutoFillOptions(limit_slots=1))
    rows = list(db.scalars(select(DutyAssignment)))
    assert result["total_slots"] == result["assigned_slots"] == len(rows) == 1
    assert rows[0].duty_slot_id == slots[0].id
    assert not slots[1].assignments


def test_direct_coverage_can_fill_safe_included_unit_with_no_initial_assignment(db):
    edit_rules(db, configure)
    original, alternate = make_unit(db, "UNIT_I"), make_unit(db, "UNIT_II")
    setup_month(db, [original, alternate])
    person = member(db, "Only available included-unit member", alternate)
    slot = make_slot(db, original, date(2026, 5, 10))
    db.commit()
    result = run_safe_auto_fill(db, "2026-05")
    assert result["assigned_slots"] == 1
    assert result["skipped_slots"] == result["blocked_slots"] == result["review_slots"] == 0
    row = db.scalar(select(DutyAssignment))
    assert row.duty_slot_id == slot.id
    assert row.person_id == person.id and row.duty_slot.unit_id == alternate.id
    assert check_month(db, "2026-05")["ok"]
    assert len(result["summary"]["fairness_refinement"]["coverage_assignments"]) == 1



def test_failed_coverage_audit_rolls_back_new_holders_and_unit_changes(db, monkeypatch):
    from app.services import rota_auto_fill as auto_fill
    slots, _alpha, _beta = trap(db, True)
    original_units = {slot.id: slot.unit_id for slot in slots}
    original_add_event = auto_fill.add_event

    def fail_final_coverage_event(*args, **kwargs):
        if kwargs.get("details", {}).get("coverage_recovery"):
            raise RuntimeError("Synthetic audit persistence interruption")
        return original_add_event(*args, **kwargs)

    monkeypatch.setattr(auto_fill, "add_event", fail_final_coverage_event)
    with pytest.raises(RuntimeError, match="Synthetic audit persistence interruption"):
        auto_fill.run_safe_auto_fill(db, "2026-05")
    assert db.query(DutyAssignment).count() == 0
    assert {slot.id: slot.unit_id for slot in slots} == original_units
    assert db.query(RotaAutoFillEvent).count() == 0
