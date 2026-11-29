"""Excluded historic duties stay visible in read-only proposal workbooks."""
from datetime import date
from io import BytesIO
from uuid import UUID

from openpyxl import load_workbook

from app.models import DutyAssignment, RotaComputeJob
from app.services import rota_compute as compute
from app.services.rota_review_export import proposal_export
from tests.test_balance_duties import (
    db as db, user as user, edit_rules, relaxed, make_unit, setup_month, member, make_slot,
)


def test_excluded_template_history_is_visible_without_becoming_automatic_demand(db, user):
    edit_rules(db, relaxed)
    unit = make_unit(db, "UNIT_I")
    setup_month(db, [unit])
    person = member(db, "Preserved historic member", unit)
    held = make_slot(db, unit, date(2026, 5, 10))
    empty = make_slot(db, unit, date(2026, 5, 15))
    held.template_status = empty.template_status = "excluded"
    original = DutyAssignment(duty_slot=held, person=person, status="confirmed", source="manual")
    db.add(original)
    db.commit()
    created = compute.create_job(db, "2026-05", user, "server")
    job = db.get(RotaComputeJob, UUID(created["id"]))
    while job.status in {"queued", "running"}:
        compute.advance(db, job, job.revision)
    assert not any(d.get("person_id") for d in job.state["decisions"])
    _, payload = proposal_export(db, job, job.revision)
    book = load_workbook(BytesIO(payload), read_only=True)
    rows = list(book["Rota Preview"].values)[1:]
    assert {row[5] for row in rows} == {held.slot_label, empty.slot_label}
    assert next(row for row in rows if row[5] == held.slot_label)[6] == person.canonical_name
    assert all(row[10] == "excluded" for row in rows)
    assert db.query(DutyAssignment).count() == 1
    assert original.status == "confirmed" and original.source == "manual"
    assert job.status == "completed"
    assert not db.new and not db.dirty and not db.deleted
