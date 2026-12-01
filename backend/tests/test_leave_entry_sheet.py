"""Leave entry sheet: member-only dropdowns per section and strict upload."""

import io
import json
from datetime import date, datetime

from openpyxl import load_workbook
from sqlalchemy import select

from app.models import LeaveRequest, Person, PersonDesignation
from app.services import leave_entry_sheet as sheet_service
from tests.test_normalization_registry import registry as registry  # noqa: F401

MONTH = "2026-11"


def seed(sessions):
    people = [("Dr Bernice Thomas", "PROFESSOR"), ("Dr Ekta Rao", "ASSOCIATE PROFESSOR"),
              ("Dr Danica Paul", "ASSISTANT PROFESSOR"), ("Dr Andrew S", "SENIOR RESIDENT"),
              ("Dr Hannah Joy", "PG TUTOR"), ("Dr Mathews K", "POSTGRADUATE TRAINEE"),
              ("Dr Malaika R", "POSTGRADUATE TRAINEE"), ("Dr No Designation", None),
              ("Dr Old Member", "PROFESSOR")]
    with sessions() as db:
        for name, designation in people:
            person = Person(canonical_name=name, call_level="3RD_CALL")
            if name == "Dr Old Member":
                person.active_status = "inactive"
            db.add(person)
            db.flush()
            if designation:
                db.add(PersonDesignation(person_id=person.id, designation=designation,
                                         effective_from=date(2025, 1, 1)))
        db.commit()


def download(client):
    response = client.get(f"/api/v1/leave/entry-sheet?month={MONTH}")
    assert response.status_code == 200, response.text
    assert "leave-entry-sheet-2026-11.xlsx" in response.headers["content-disposition"]
    return load_workbook(io.BytesIO(response.content))


def layout(workbook):
    meta = workbook[sheet_service.META_TITLE]
    return {row[0]: dict(zip(("key", "title", "date_row", "leave_row", "leave_rows", "wait_row", "wait_rows",
                                   "notes_row"), row)) for row in meta.iter_rows(min_row=4, values_only=True)}


def column(day):
    return sheet_service.FIRST_DATE_COLUMN + day - 1


def upload(client, workbook, month=MONTH):
    buffer = io.BytesIO()
    workbook.save(buffer)
    return client.post("/api/v1/import-review/leave/preview",
                       data={"month": month, "mode": "append", "settings_json": json.dumps({})},
                       files={"file": ("leave-entry-sheet-2026-11.xlsx", buffer.getvalue(),
                                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})


def test_download_lists_only_each_sections_active_members_with_stop_validation(registry):
    client, sessions, _ = registry
    seed(sessions)
    workbook = download(client)
    lists = workbook[sheet_service.MEMBERS_TITLE]
    columns = {lists.cell(1, c).value: [lists.cell(r, c).value for r in range(2, lists.max_row + 1)
                                        if lists.cell(r, c).value] for c in range(1, 4)}
    assert columns == {"CONSULTANT": ["Bernice Thomas", "Ekta Rao"],
                       "ASS PROF & SR": ["Andrew S", "Danica Paul", "Hannah Joy"],
                       "POST GRADUATES": ["Malaika R", "Mathews K"]}
    assert lists.sheet_state == "hidden"
    assert workbook[sheet_service.META_TITLE].sheet_state == "veryHidden"
    entry = workbook[sheet_service.ENTRY_TITLE]
    assert entry.protection.sheet
    spec = layout(workbook)
    consultant, seniors, graduates = spec["CONSULTANT"], spec["ASST_PROF_SR"], spec["POST_GRADUATES"]
    assert (consultant["leave_rows"], consultant["wait_rows"]) == (3, 4)
    assert (seniors["wait_rows"], graduates["wait_rows"]) == (9, 4)
    assert entry.cell(consultant["date_row"], column(1)).value == datetime(2026, 11, 1)
    assert entry.cell(consultant["date_row"], column(30)).value == datetime(2026, 11, 30)
    assert entry.cell(consultant["date_row"] + 1, column(1)).value == "SUNDAY"
    validations = {dv.formula1: dv for dv in entry.data_validations.dataValidation}
    assert set(validations) == {"LEAVE_CONSULTANT", "LEAVE_ASST_PROF_SR", "LEAVE_POST_GRADUATES"}
    for dv in validations.values():
        assert dv.type == "list" and dv.errorStyle == "stop" and dv.showErrorMessage
    # Leave and waitlist rows are validated; the notes row is free text.
    ranges = str(validations["LEAVE_CONSULTANT"].sqref)
    assert ranges == f"B{consultant['leave_row']}:AE{consultant['notes_row'] - 1}"
    assert workbook.defined_names["LEAVE_CONSULTANT"].attr_text == "'Members'!$A$2:$A$3"
    guide = "\n".join(str(c.value or "") for c in workbook["Read me"]["A"])
    assert "Dr No Designation - no designation" in guide and "Old Member" not in guide


def test_upload_merges_consecutive_leave_ignores_waitlist_and_applies_pending_leave(registry):
    client, sessions, _ = registry
    seed(sessions)
    workbook = download(client)
    entry, spec = workbook[sheet_service.ENTRY_TITLE], layout(workbook)
    consultant, graduates = spec["CONSULTANT"], spec["POST_GRADUATES"]
    for day in (5, 6, 7, 10):
        entry.cell(consultant["leave_row"], column(day), "Bernice Thomas")
    entry.cell(consultant["leave_row"] + 1, column(5), "  ekta   rao ")  # case and spacing only
    entry.cell(consultant["wait_row"], column(8), "Ekta Rao")  # waitlist: never imported
    entry.cell(graduates["notes_row"], column(5), "8 PG-BLS/ACLS")  # notes: never imported
    entry.cell(graduates["leave_row"] + 2, column(30), "Mathews K")
    response = upload(client, workbook)
    assert response.status_code == 200, response.text
    rows = {(r["original"]["Name"], r["after"]["starts_on"], r["after"]["ends_on"]): r
            for r in response.json()["rows"]}
    assert set(rows) == {("Bernice Thomas", "2026-11-05", "2026-11-07"), ("Bernice Thomas", "2026-11-10", "2026-11-10"),
                         ("Ekta Rao", "2026-11-05", "2026-11-05"), ("Mathews K", "2026-11-30", "2026-11-30")}
    assert all(not r["issues"] and r["action"] == "create" for r in rows.values())
    review = response.json()["id"]
    applied = client.post(f"/api/v1/import-review/{review}/apply", json={"acknowledge_warnings": True})
    assert applied.status_code == 200, applied.text
    with sessions() as db:
        saved = sorted((db.get(Person, r.person_id).canonical_name, r.starts_on, r.ends_on, r.leave_type,
                        r.leave_slot, r.status) for r in db.scalars(select(LeaveRequest)))
    assert saved == [
        ("Dr Bernice Thomas", date(2026, 11, 5), date(2026, 11, 7), "LEAVE", "FULL_DAY", "imported_pending_review"),
        ("Dr Bernice Thomas", date(2026, 11, 10), date(2026, 11, 10), "LEAVE", "FULL_DAY", "imported_pending_review"),
        ("Dr Ekta Rao", date(2026, 11, 5), date(2026, 11, 5), "LEAVE", "FULL_DAY", "imported_pending_review"),
        ("Dr Mathews K", date(2026, 11, 30), date(2026, 11, 30), "LEAVE", "FULL_DAY", "imported_pending_review")]


def test_free_typed_wrong_section_and_repeated_names_are_refused_not_guessed(registry):
    client, sessions, _ = registry
    seed(sessions)
    workbook = download(client)
    entry, spec = workbook[sheet_service.ENTRY_TITLE], layout(workbook)
    consultant, seniors = spec["CONSULTANT"], spec["ASST_PROF_SR"]
    entry.cell(consultant["leave_row"], column(3), "Bernice")  # pasted partial name
    entry.cell(consultant["leave_row"], column(4), "Danica Paul")  # member of another section
    entry.cell(consultant["leave_row"], column(9), "Old Member")  # inactive
    entry.cell(seniors["leave_row"], column(12), "Andrew S")
    entry.cell(seniors["leave_row"] + 1, column(12), "Andrew S")  # same person twice that day
    response = upload(client, workbook)
    assert response.status_code == 200, response.text
    rows = response.json()["rows"]
    issues = {r["original"]["Name"]: " ".join(r["issues"]) for r in rows}
    assert '"Bernice" on 03 Nov is not in the CONSULTANT list for November 2026' in issues["Bernice"]
    assert '"Danica Paul" on 04 Nov is not in the CONSULTANT list' in issues["Danica Paul"]
    assert "is not in the CONSULTANT list" in issues["Old Member"]
    assert "Andrew S is entered more than once on 12 Nov" in issues["Andrew S"]
    assert all(r["action"] == "needs_review" for r in rows)


def test_sheet_for_another_month_or_with_only_waitlist_names_is_refused(registry):
    client, sessions, _ = registry
    seed(sessions)
    workbook = download(client)
    entry, spec = workbook[sheet_service.ENTRY_TITLE], layout(workbook)
    entry.cell(spec["CONSULTANT"]["leave_row"], column(2), "Ekta Rao")
    wrong = upload(client, workbook, month="2026-12")
    assert wrong.status_code == 422
    assert "This leave entry sheet is for 2026-11" in wrong.json()["detail"]
    entry.cell(spec["CONSULTANT"]["leave_row"], column(2)).value = None
    entry.cell(spec["CONSULTANT"]["wait_row"], column(2), "Ekta Rao")
    empty = upload(client, workbook)
    assert empty.status_code == 422 and "Waitlist and notes rows are not imported" in empty.json()["detail"]
