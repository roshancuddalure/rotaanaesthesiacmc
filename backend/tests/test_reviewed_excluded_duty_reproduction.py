"""Independent disposable reproduction: excluded template duties are not ordinary demand."""
from datetime import date
from uuid import UUID

import pytest
from fastapi import HTTPException

from app.models import DutyAssignment, RotaComputeJob
from app.services.rota_auto_fill import run_safe_auto_fill
from app.services import rota_compute as compute
from tests.test_balance_duties import (
    db as db, user as user, edit_rules, relaxed, make_unit, setup_month, member, make_slot,
)


def test_reviewed_ordinary_generation_does_not_assign_excluded_template_duty(db, user):
    edit_rules(db, relaxed)
    unit = make_unit(db, "UNIT_I")
    setup_month(db, [unit])
    for index in range(4):
        member(db, f"Eligible scoped member {index}", unit)
    slot = make_slot(db, unit, date(2026, 5, 10))
    slot.template_status = "excluded"
    db.commit()
    created = compute.create_job(db, "2026-05", user, "server")
    job = db.get(RotaComputeJob, UUID(created["id"]))
    while job.status in {"queued", "running"}:
        compute.advance(db, job, job.revision)
    compute.apply_job(db, job, job.revision, user)
    assert db.query(DutyAssignment).count() == 0, (
        "An excluded template duty received an ordinary duty assignment through reviewed generation"
    )


@pytest.mark.parametrize("unit_metadata", [False, True])
def test_reviewed_apply_refuses_excluded_duty_even_without_a_unit_move(db, user, unit_metadata):
    edit_rules(db, relaxed)
    unit = make_unit(db, "UNIT_I")
    setup_month(db, [unit])
    people = [member(db, f"Scoped member {index}", unit) for index in range(4)]
    slot = make_slot(db, unit, date(2026, 5, 10))
    slot.template_status = "excluded"
    db.commit()
    created = compute.create_job(db, "2026-05", user, "server")
    job = db.get(RotaComputeJob, UUID(created["id"]))
    while job.status in {"queued", "running"}:
        compute.advance(db, job, job.revision)
    decision = {"slot_id": str(slot.id), "person_id": str(people[0].id),
                "reason": "Forged or legacy excluded-duty proposal", "action": "proposed"}
    if unit_metadata:
        decision.update(unit_id=str(unit.id), original_unit_id=str(unit.id))
    job.state = {**job.state, "decisions": [decision]}
    db.commit()
    with pytest.raises(HTTPException) as refused:
        compute.apply_job(db, job, job.revision, user)
    assert refused.value.status_code == 409
    assert db.query(DutyAssignment).count() == 0
    assert slot.unit_id == unit.id


def test_direct_auto_fill_preserves_existing_excluded_duty_and_skips_unfilled_one(db, user):
    edit_rules(db, relaxed)
    unit = make_unit(db, "UNIT_I")
    setup_month(db, [unit])
    people = [member(db, f"Scoped member {index}", unit) for index in range(4)]
    held = make_slot(db, unit, date(2026, 5, 10))
    open_slot = make_slot(db, unit, date(2026, 5, 15))
    held.template_status = open_slot.template_status = "excluded"
    original = DutyAssignment(duty_slot=held, person=people[0], status="confirmed", source="manual")
    db.add(original)
    db.commit()
    original_id = original.id
    run_safe_auto_fill(db, "2026-05")
    assert db.query(DutyAssignment).count() == 1
    db.refresh(original)
    assert original.id == original_id and original.person_id == people[0].id
    assert original.status == "confirmed" and original.source == "manual"
    assert open_slot.assignments == []
    assert {slot.id for slot in compute.open_slots_for_period(db, held.rota_period_id, include_excluded=True)} == {held.id, open_slot.id}
