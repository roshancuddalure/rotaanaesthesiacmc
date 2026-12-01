"""Leave entry sheet: a date-wise Excel calendar whose name cells accept only members.

The download mirrors the department's leave sheet: dates across, three sections
(Consultant; Assistant Professor & SR; Post Graduates) stacked down, each with
three leave rows, waitlist (WT.LT) rows and a free-text notes row. Every name
cell is an Excel list validation (Stop style) over that section's active
members for the month, so names cannot be free typed.

Upload is strict: a hidden sheet records the month and layout, and the normal
leave import recognises it. Each name must equal a member label of that
section for that month (letter case and spacing aside); nothing is guessed.
Leave rows become pending leave (consecutive days merged); waitlist and notes
rows are never imported.
"""

from __future__ import annotations

import calendar
import io
import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Protection, Side
from openpyxl.utils import get_column_letter
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Person, PersonDesignation
from app.services.leave import month_bounds

MARKER = "CMC_LEAVE_ENTRY_SHEET"
VERSION = 1
ENTRY_TITLE = "Leave entry"
MEMBERS_TITLE = "Members"
META_TITLE = "_entry_sheet"
LEAVE_ROWS = 3
FIRST_DATE_COLUMN = 2


@dataclass(frozen=True)
class Section:
    key: str
    title: str
    designations: frozenset[str]
    waitlist_rows: int


# Slot counts follow the department's existing sheet (November 2026).
SECTIONS = (
    Section("CONSULTANT", "CONSULTANT", frozenset({"PROFESSOR", "ASSOCIATE PROFESSOR"}), 4),
    Section("ASST_PROF_SR", "ASS PROF & SR",
            frozenset({"ASSISTANT PROFESSOR", "SENIOR RESIDENT", "PG TUTOR"}), 9),
    Section("POST_GRADUATES", "POST GRADUATES", frozenset({"POSTGRADUATE TRAINEE"}), 4),
)
TITLE = re.compile(r"^(dr|prof|professor)\.?\s+", re.IGNORECASE)

THIN = Side(style="thin", color="9CA3AF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
LEAVE_FILL = PatternFill("solid", fgColor="D9F2D0")
WAIT_FILL = PatternFill("solid", fgColor="FFF4C2")
NOTES_FILL = PatternFill("solid", fgColor="F3F4F6")
WEEKEND_FILL = PatternFill("solid", fgColor="E5E7EB")
HEADER_FILL = PatternFill("solid", fgColor="DBEAFE")


def label_key(value: object) -> str:
    return " ".join(str(value or "").split()).casefold()


def section_members(db: Session, month: str) -> tuple[dict[str, dict[str, Person]], list[tuple[Person, str | None]]]:
    """``({section key: {label: person}}, [(person, designation) not in any section])``.

    Active members by the designation in effect for the most of the month
    (latest start among those overlapping it). Labels drop a leading title so
    typing the first letters of the name finds it; a clash keeps full names.
    """
    first, last = month_bounds(month)
    people = list(db.scalars(select(Person).where(Person.active_status == "active", Person.archived_at.is_(None))))
    designations: dict = {}
    for row in db.scalars(select(PersonDesignation).where(
            PersonDesignation.effective_from <= last,
            (PersonDesignation.effective_to.is_(None)) | (PersonDesignation.effective_to >= first))
            .order_by(PersonDesignation.effective_from)):
        designations[row.person_id] = " ".join(row.designation.upper().split())
    by_section: dict[str, list[Person]] = defaultdict(list)
    unassigned = []
    for person in people:
        designation = designations.get(person.id)
        section = next((s for s in SECTIONS if designation in s.designations), None)
        if section is None:
            unassigned.append((person, designation))
        else:
            by_section[section.key].append(person)
    result = {}
    for section in SECTIONS:
        members = by_section[section.key]
        short = [TITLE.sub("", p.canonical_name).strip() or p.canonical_name for p in members]
        counts = defaultdict(int)
        for label in short:
            counts[label_key(label)] += 1
        labels = {}
        for person, label in zip(members, short):
            labels[label if counts[label_key(label)] == 1 else person.canonical_name] = person
        result[section.key] = dict(sorted(labels.items(), key=lambda item: label_key(item[0])))
    unassigned.sort(key=lambda item: label_key(item[0].canonical_name))
    return result, unassigned


def _layout(days: int) -> list[dict]:
    """Row numbers of each section on the entry sheet."""
    rows, row = [], 3
    for section in SECTIONS:
        leave = row + 3
        wait = leave + LEAVE_ROWS
        notes = wait + section.waitlist_rows
        rows.append(dict(key=section.key, title=section.title, title_row=row, date_row=row + 1,
                         day_row=row + 2, leave_row=leave, wait_row=wait, wait_rows=section.waitlist_rows,
                         notes_row=notes))
        row = notes + 2
    return rows


def build_entry_sheet(db: Session, month: str) -> tuple[str, bytes]:
    first, last = month_bounds(month)
    days = [first + timedelta(n) for n in range((last - first).days + 1)]
    members, unassigned = section_members(db, month)
    month_name = f"{calendar.month_name[first.month]} {first.year}"
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = ENTRY_TITLE
    lists = workbook.create_sheet(MEMBERS_TITLE)
    meta = workbook.create_sheet(META_TITLE)
    guide = workbook.create_sheet("Read me")

    # Member lists, one column per section, referenced by named ranges.
    for column, section in enumerate(SECTIONS, 1):
        letter = get_column_letter(column)
        lists.cell(1, column, section.title).font = Font(bold=True)
        labels = list(members[section.key]) or ["(no members)"]
        for row, label in enumerate(labels, 2):
            lists.cell(row, column, label)
        lists.column_dimensions[letter].width = 34
        workbook.defined_names[f"LEAVE_{section.key}"] = DefinedName(
            f"LEAVE_{section.key}", attr_text=f"'{MEMBERS_TITLE}'!${letter}$2:${letter}${len(labels) + 1}")
    lists.protection.sheet = True
    lists.sheet_state = "hidden"

    last_column = FIRST_DATE_COLUMN + len(days) - 1
    sheet.cell(1, 1, f"LEAVE SLOTS · {month_name.upper()}").font = Font(bold=True, size=14)
    sheet.cell(1, 4, "Choose names from the dropdown; other text is refused. "
                     "Waitlist and notes rows are not imported.").font = Font(italic=True, color="4B5563")
    sheet.column_dimensions["A"].width = 9
    for column in range(FIRST_DATE_COLUMN, last_column + 1):
        sheet.column_dimensions[get_column_letter(column)].width = 17
    layout = _layout(len(days))
    centre = Alignment(horizontal="center", vertical="center")
    for spec in layout:
        section = next(s for s in SECTIONS if s.key == spec["key"])
        title = sheet.cell(spec["title_row"], 1, section.title)
        title.font = Font(bold=True, size=12)
        sheet.cell(spec["date_row"], 1, "DATE").font = Font(bold=True)
        sheet.cell(spec["day_row"], 1, "S.NO").font = Font(bold=True)
        for offset, day in enumerate(days):
            column = FIRST_DATE_COLUMN + offset
            weekend = day.weekday() >= 5
            date_cell = sheet.cell(spec["date_row"], column, day)
            date_cell.number_format = "DD/MM/YYYY"
            day_cell = sheet.cell(spec["day_row"], column, day.strftime("%A").upper())
            for cell in (date_cell, day_cell):
                cell.font, cell.alignment, cell.border = Font(bold=True), centre, BORDER
                cell.fill = WEEKEND_FILL if weekend else HEADER_FILL
        name_rows = [(spec["leave_row"] + n, str(n + 1), LEAVE_FILL) for n in range(LEAVE_ROWS)]
        name_rows += [(spec["wait_row"] + n, "WT.LT" if n == 0 else str(n + 1), WAIT_FILL)
                      for n in range(spec["wait_rows"])]
        for row, label, fill in name_rows + [(spec["notes_row"], "NOTES", NOTES_FILL)]:
            sheet.cell(row, 1, label).font = Font(bold=True)
            sheet.cell(row, 1).alignment = centre
            for column in range(FIRST_DATE_COLUMN, last_column + 1):
                cell = sheet.cell(row, column)
                cell.fill, cell.border = fill, BORDER
                cell.protection = Protection(locked=False)
        validation = DataValidation(
            type="list", formula1=f"LEAVE_{section.key}", allow_blank=True, showDropDown=False,
            showErrorMessage=True, errorStyle="stop", errorTitle="Choose a department member",
            error=f"Choose a name from the {section.title} list for {month_name}. "
                  "Free typing is not accepted.",
            showInputMessage=True, promptTitle=section.title,
            prompt="Type the first letters or open the list, then choose a name.")
        start, end = get_column_letter(FIRST_DATE_COLUMN), get_column_letter(last_column)
        validation.add(f"{start}{spec['leave_row']}:{end}{spec['notes_row'] - 1}")
        sheet.add_data_validation(validation)
    sheet.freeze_panes = sheet.cell(3, FIRST_DATE_COLUMN)
    sheet.protection.sheet = True
    # Colouring and resizing stay available; structure and headers stay fixed.
    sheet.protection.formatCells = False
    sheet.protection.formatColumns = False
    sheet.protection.formatRows = False

    meta["A1"], meta["B1"] = MARKER, VERSION
    meta["A2"], meta["B2"] = "month", month
    meta.append(["key", "title", "date_row", "leave_row", "leave_rows", "wait_row", "wait_rows", "notes_row"])
    for spec in layout:
        meta.append([spec["key"], spec["title"], spec["date_row"], spec["leave_row"], LEAVE_ROWS,
                     spec["wait_row"], spec["wait_rows"], spec["notes_row"]])
    meta.protection.sheet = True
    meta.sheet_state = "veryHidden"

    guide.column_dimensions["A"].width = 110
    lines = [
        f"Leave entry sheet for {month_name}",
        "",
        "1. In each section, choose names in rows 1 to 3 under the date of leave. Each name cell has a dropdown; "
        "in current Excel and Google Sheets, typing the first letters shows matching names.",
        "2. Only active members of that section for this month are listed. Other text is refused.",
        "3. WT.LT (waitlist) rows and the NOTES row are for planning only and are not imported.",
        "4. Upload the filled sheet from Leave > Import leave, choosing the same month. Consecutive days for a "
        "person become one leave record, pending approval. Any name not on the list is shown for correction "
        "and nothing is guessed.",
        "",
        "Sections: Consultant = Professor, Associate Professor; Ass Prof & SR = Assistant Professor, "
        "Senior Resident, PG Tutor; Post Graduates = Postgraduate Trainee.",
    ]
    if unassigned:
        lines += ["", f"Active members not listed because their designation is missing or not mapped ({len(unassigned)}). "
                      "Update their designation in Members, then download again:"]
        lines += [f"   {person.canonical_name} - {designation or 'no designation'}" for person, designation in unassigned]
    for row, line in enumerate(lines, 1):
        cell = guide.cell(row, 1, line)
        cell.alignment = Alignment(wrap_text=True)
    guide["A1"].font = Font(bold=True, size=13)
    workbook.active = 0
    output = io.BytesIO()
    workbook.save(output)
    return f"leave-entry-sheet-{month}.xlsx", output.getvalue()


def is_entry_sheet(filename: str, content: bytes) -> bool:
    if not filename.lower().endswith((".xlsx", ".xlsm")):
        return False
    workbook = load_workbook(io.BytesIO(content), read_only=True)
    try:
        return META_TITLE in workbook.sheetnames and workbook[META_TITLE]["A1"].value == MARKER
    finally:
        workbook.close()


def entry_sheet_rows(db: Session, filename: str, content: bytes, month: str) -> list[dict]:
    """Operational-import rows for a filled entry sheet (see the module docstring)."""
    workbook = load_workbook(io.BytesIO(content), data_only=True)
    meta = workbook[META_TITLE]
    sheet_month = str(meta["B2"].value or "")
    if sheet_month != month:
        raise ValueError(f"This leave entry sheet is for {sheet_month}. Choose that month for the import, "
                         f"or download the sheet for {month}.")
    if ENTRY_TITLE not in workbook.sheetnames:
        raise ValueError(f'The "{ENTRY_TITLE}" sheet is missing; download a fresh leave entry sheet')
    sheet = workbook[ENTRY_TITLE]
    first, last = month_bounds(month)
    days = [first + timedelta(n) for n in range((last - first).days + 1)]
    members, _unassigned = section_members(db, month)
    month_name = f"{calendar.month_name[first.month]} {first.year}"
    rows: list[dict] = []
    for record in meta.iter_rows(min_row=4, values_only=True):
        if not record or not record[0]:
            continue
        key, title, date_row, leave_row, leave_rows = record[:5]
        for offset, day in enumerate(days):
            value = sheet.cell(int(date_row), FIRST_DATE_COLUMN + offset).value
            if not hasattr(value, "date") or value.date() != day:
                raise ValueError(f"The {title} dates were changed; download a fresh leave entry sheet")
        labels = {label_key(label): (label, person) for label, person in members.get(key, {}).items()}
        found: dict = defaultdict(list)  # person -> [(day, row)]
        for row in range(int(leave_row), int(leave_row) + int(leave_rows)):
            for offset, day in enumerate(days):
                raw = " ".join(str(sheet.cell(row, FIRST_DATE_COLUMN + offset).value or "").split())
                if not raw:
                    continue
                match = labels.get(label_key(raw))
                if match is None:
                    rows.append(_row(filename, f"{key}:invalid:{row}:{day}", row, title, raw, None, day, day,
                                     [f'"{raw}" on {day:%d %b} is not in the {title} list for {month_name}. '
                                      "Choose the name from the dropdown in the sheet and upload again."]))
                else:
                    found[match].append((day, row))
        for (label, person), entries in sorted(found.items(), key=lambda item: label_key(item[0][0])):
            seen, twice = set(), set()
            for day, _row_number in entries:
                (twice if day in seen else seen).add(day)
            ordered = sorted(seen)
            start = previous = ordered[0]
            for day in ordered[1:] + [None]:
                if day is not None and day == previous + timedelta(1):
                    previous = day
                    continue
                repeated = sorted(d for d in twice if start <= d <= previous)
                issues = ([f"{label} is entered more than once on {', '.join(f'{d:%d %b}' for d in repeated)}; "
                           "keep one entry per day"] if repeated else [])
                source_row = min(r for d, r in entries if d == start)
                rows.append(_row(filename, f"{key}:{person.id}:{start}", source_row, title, label, person,
                                 start, previous, issues))
                if day is not None:
                    start = previous = day
    if not rows:
        raise ValueError("No names were found in the leave rows (1 to 3) of the entry sheet. "
                         "Waitlist and notes rows are not imported.")
    return rows


def _row(filename, key, row, title, name, person, start, end, issues):
    dates = f"{start:%d %b}" if start == end else f"{start:%d %b} to {end:%d %b}"
    values = {"member_name": person.canonical_name if person else name, "starts_on": start.isoformat(),
              "ends_on": end.isoformat(), "leave_type": "LEAVE", "leave_slot": "FULL_DAY",
              "status": "imported_pending_review", "notes": f"Leave entry sheet, {title}"}
    if person is not None:
        values["person_id"] = str(person.id)
    return {"key": key, "source": {"filename": filename, "sheet": ENTRY_TITLE, "row": row},
            "original": {"Section": title, "Name": name, "Dates": dates}, "values": values,
            "parse_issues": list(issues)}
