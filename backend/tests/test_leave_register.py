"""Leave register version 2: yearly workbook, day-level three-way sync, logs and undo."""

import io
from datetime import date, datetime

from openpyxl import load_workbook
from sqlalchemy import select

from app.models import LeaveRequest, NormalizationEvent, Person, PersonDesignation
from app.services import leave_register as register
from tests.test_normalization_registry import registry as registry  # noqa: F401

YEAR = 2026
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def seed(sessions):
    people = {}
    with sessions() as db:
        for name, designation in [("Dr Bernice Thomas", "PROFESSOR"), ("Dr Danica Paul", "ASSISTANT PROFESSOR"),
                                  ("Dr Mathews K", "POSTGRADUATE TRAINEE"), ("Dr No Designation", None)]:
            person = Person(canonical_name=name, call_level="3RD_CALL")
            db.add(person)
            db.flush()
            if designation:
                db.add(PersonDesignation(person_id=person.id, designation=designation, effective_from=date(2025, 1, 1)))
            people[name] = person.id
        db.commit()
    return people


def leave(sessions, person_id, start, end, status="approved", slot="FULL_DAY"):
    with sessions() as db:
        record = LeaveRequest(person_id=person_id, leave_type="CL", leave_slot=slot, starts_on=start, ends_on=end,
                              status=status, source="manual")
        db.add(record)
        db.commit()
        return record.id


def download(client):
    response = client.get(f"/api/v1/leave/register?year={YEAR}")
    assert response.status_code == 200, response.text
    assert "leave-register-2026.xlsx" in response.headers["content-disposition"]
    return load_workbook(io.BytesIO(response.content))


def entries(workbook):
    sheet = workbook[register.ENTRY_TITLE]
    return [(sheet.cell(r, 2).value, sheet.cell(r, 4).value.date(), sheet.cell(r, 5).value.date())
            for r in range(register.FIRST_ENTRY_ROW, sheet.max_row + 1) if sheet.cell(r, 2).value]


def put(workbook, row, name, start, end):
    sheet = workbook[register.ENTRY_TITLE]
    sheet.cell(row, 2).value, sheet.cell(row, 4).value, sheet.cell(row, 5).value = name, start, end


def preview(client, workbook):
    buffer = io.BytesIO()
    workbook.save(buffer)
    response = client.post("/api/v1/leave/register/preview",
                           files={"file": ("leave-register-2026.xlsx", buffer.getvalue(), XLSX)})
    assert response.status_code == 200, response.text
    return response.json()


def apply(client, sync, action="apply"):
    return client.post(f"/api/v1/leave/register/syncs/{sync['id']}/{action}")


def saved(sessions):
    with sessions() as db:
        return sorted((db.get(Person, r.person_id).canonical_name, r.starts_on, r.ends_on, r.status, r.source)
                      for r in db.scalars(select(LeaveRequest)))


def test_workbook_matches_the_department_layout_with_member_names_and_level_dropdown(registry):
    client, sessions, _ = registry
    people = seed(sessions)
    leave(sessions, people["Dr Bernice Thomas"], date(2025, 12, 30), date(2026, 1, 2))
    leave(sessions, people["Dr Danica Paul"], date(2026, 3, 4), date(2026, 3, 4), slot="AM")
    workbook = download(client)
    assert workbook.sheetnames[:3] == ["Entry", "Names", "Jan"] and "Dec" in workbook.sheetnames
    assert workbook[register.META_TITLE].sheet_state == "veryHidden"
    names = workbook["Names"]
    listed = {names.cell(r, 1).value: names.cell(r, 2).value for r in range(2, names.max_row + 1)
              if names.cell(r, 1).value}
    assert listed == {"Bernice Thomas": "Professors", "Danica Paul": "Asst. Prof and SRs", "Mathews K": "PGs",
                      "No Designation": None}
    assert not names.cell(2, 2).protection.locked and names.cell(2, 1).protection.locked
    level_rule = names.data_validations.dataValidation[0]
    assert level_rule.formula1 == '"Professors,Asst. Prof and SRs,PGs"' and level_rule.errorStyle == "stop"
    # Only the in-year part of a cross-year leave is listed; half-day leave is not.
    assert entries(workbook) == [("Bernice Thomas", date(2026, 1, 1), date(2026, 1, 2))]
    entry = workbook["Entry"]
    rules = {str(dv.sqref).split(":")[0]: dv for dv in entry.data_validations.dataValidation}
    assert rules["B8"].formula1 == "NameList" and rules["B8"].errorStyle == "stop"
    assert workbook.defined_names["NameList"].attr_text == "'Names'!$A$2:$A$5"
    assert "Names!$B$2:$B$5" in entry["C8"].value
    jan = workbook["Jan"]
    assert jan["A3"].value == datetime(2026, 1, 1) and jan["A5"].value == "Professors"
    assert jan["A6"].value.ref == "A6:A15" and "{1;2;3;4;5;6;7;8;9;10}" in jan["A6"].value.text
    assert jan["A17"].value == "Asst. Prof and SRs" and jan["A18"].value.ref == "A18:A37"
    assert jan["A39"].value == "PGs" and jan["A40"].value.ref == "A40:A59"
    assert jan["A61"].value == "=A16+A38+A60"
    assert workbook["Feb"]["AC3"].value is None  # 28 days in February 2026


def test_sync_applies_only_sheet_edits_and_keeps_software_changes_made_after_download(registry):
    client, sessions, _ = registry
    people = seed(sessions)
    long_leave = leave(sessions, people["Dr Bernice Thomas"], date(2026, 11, 2), date(2026, 11, 8))
    leave(sessions, people["Dr Danica Paul"], date(2026, 11, 20), date(2026, 11, 20), status="requested")
    workbook = download(client)
    # After the download, someone adds leave in the software; the sheet never saw it.
    leave(sessions, people["Dr Mathews K"], date(2026, 12, 1), date(2026, 12, 2))
    # Sheet edits: Bernice's 5th removed (split), Danica's leave cleared, Mathews new leave.
    put(workbook, 8, "Bernice Thomas", date(2026, 11, 2), date(2026, 11, 4))
    put(workbook, 10, "bernice   thomas", date(2026, 11, 6), date(2026, 11, 9))
    put(workbook, 9, None, None, None)
    put(workbook, 11, "Mathews K", date(2026, 7, 14), date(2026, 7, 15))
    sync = preview(client, workbook)
    assert sync["status"] == "previewed" and sync["summary"]["problems"] == []
    lines = {(l["kind"], l["person"], l["starts_on"], l["ends_on"]) for l in sync["changes"]}
    assert lines == {("added", "Bernice Thomas", "2026-11-09", "2026-11-09"),
                     ("added", "Mathews K", "2026-07-14", "2026-07-15"),
                     ("removed", "Bernice Thomas", "2026-11-05", "2026-11-05"),
                     ("removed", "Danica Paul", "2026-11-20", "2026-11-20"),
                     ("kept", "Mathews K", "2026-12-01", "2026-12-02")}
    assert (sync["summary"]["added_days"], sync["summary"]["removed_days"]) == (3, 2)
    with sessions() as db:
        assert len(list(db.scalars(select(LeaveRequest)))) == 3  # preview changes nothing
    applied = apply(client, sync)
    assert applied.status_code == 200, applied.text
    result = applied.json()
    assert result["status"] == "applied" and result["applied_at"].endswith("Z")
    assert saved(sessions) == [
        ("Dr Bernice Thomas", date(2026, 11, 2), date(2026, 11, 4), "approved", "manual"),
        ("Dr Bernice Thomas", date(2026, 11, 6), date(2026, 11, 8), "approved", "manual"),
        ("Dr Bernice Thomas", date(2026, 11, 9), date(2026, 11, 9), "imported_pending_review", "leave_register_v2"),
        ("Dr Danica Paul", date(2026, 11, 20), date(2026, 11, 20), "cancelled", "manual"),
        ("Dr Mathews K", date(2026, 7, 14), date(2026, 7, 15), "imported_pending_review", "leave_register_v2"),
        ("Dr Mathews K", date(2026, 12, 1), date(2026, 12, 2), "approved", "manual"),
    ]
    with sessions() as db:
        events = list(db.scalars(select(NormalizationEvent).where(NormalizationEvent.entity_id == long_leave)))
        assert [e.action for e in events] == ["leave_register_sync"]
        assert events[0].details["before"]["ends_on"] == "2026-11-08"
        assert events[0].details["after"]["ends_on"] == "2026-11-04"
        assert events[0].details["batch_id"] == sync["id"]
    history = client.get(f"/api/v1/leave/requests/{long_leave}/history").json()
    assert "leave_register_sync" in {e["action"] for e in history["events"]}
    # Uploading the same file again changes nothing: its edits were already applied.
    again = preview(client, workbook)
    assert again["summary"]["added_days"] == again["summary"]["removed_days"] == 0
    assert {l["kind"] for l in again["changes"]} == {"kept"}
    log = client.get(f"/api/v1/leave/register/syncs?year={YEAR}").json()
    assert [entry["status"] for entry in log] == ["previewed", "applied"]
    assert log[1]["applied_by"] == "Registry Operator" and log[1]["uploaded_at"].endswith("Z")


def test_problems_block_apply_and_name_must_come_from_the_list(registry):
    client, sessions, _ = registry
    seed(sessions)
    workbook = download(client)
    put(workbook, 8, "Bernice", date(2026, 5, 1), date(2026, 5, 1))
    put(workbook, 9, "Mathews K", date(2026, 5, 9), date(2026, 5, 3))
    put(workbook, 10, "Danica Paul", date(2027, 1, 1), date(2027, 1, 1))
    put(workbook, 11, "Danica Paul", None, date(2026, 5, 1))
    sync = preview(client, workbook)
    assert sync["status"] == "problems"
    messages = " ".join(p["message"] for p in sync["summary"]["problems"])
    assert '"Bernice" is not in the Names list' in messages
    assert "Leave to (03 May 2026) is before Leave from" in messages
    assert "dates must be within 2026" in messages and "needs both Leave from and Leave to" in messages
    refused = apply(client, sync)
    assert refused.status_code == 422 and saved(sessions) == []


def test_stale_preview_is_refused_and_undo_restores_the_records(registry):
    client, sessions, _ = registry
    people = seed(sessions)
    leave_id = leave(sessions, people["Dr Danica Paul"], date(2026, 4, 1), date(2026, 4, 3))
    workbook = download(client)
    put(workbook, 8, "Danica Paul", date(2026, 4, 1), date(2026, 4, 1))
    put(workbook, 9, "Danica Paul", date(2026, 4, 3), date(2026, 4, 3))
    sync = preview(client, workbook)
    leave(sessions, people["Dr Danica Paul"], date(2026, 4, 20), date(2026, 4, 20))  # software change after preview
    stale = apply(client, sync)
    assert stale.status_code == 409 and "Upload the file again" in stale.json()["detail"]
    sync = preview(client, workbook)
    assert apply(client, sync).status_code == 200
    assert [r[1:4] for r in saved(sessions) if r[1].month == 4 and r[1].day < 10] == [
        (date(2026, 4, 1), date(2026, 4, 1), "approved"), (date(2026, 4, 3), date(2026, 4, 3), "approved")]
    undone = apply(client, sync, "undo")
    assert undone.status_code == 200 and undone.json()["status"] == "undone"
    with sessions() as db:
        original = db.get(LeaveRequest, leave_id)
        assert (original.starts_on, original.ends_on, original.status) == (date(2026, 4, 1), date(2026, 4, 3), "approved")
        pieces = [r for r in db.scalars(select(LeaveRequest)) if r.id != leave_id and r.starts_on.day == 3]
        assert [p.status for p in pieces] == ["cancelled"]
    # After undo the file's edits apply again on the next upload.
    again = preview(client, workbook)
    assert again["summary"]["removed_days"] == 1


def test_files_not_issued_by_this_software_are_refused(registry):
    client, sessions, _ = registry
    seed(sessions)
    workbook = download(client)
    workbook[register.META_TITLE]["B3"] = "00000000-0000-0000-0000-000000000000"
    buffer = io.BytesIO()
    workbook.save(buffer)
    response = client.post("/api/v1/leave/register/preview",
                           files={"file": ("leave-register-2026.xlsx", buffer.getvalue(), XLSX)})
    assert response.status_code == 422 and "not downloaded from this software" in response.json()["detail"]
