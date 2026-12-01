"""Leave register version 2: a yearly Excel register and a three-way sync with the software.

The workbook follows the department's leave sheet: an Entry list (Name, Level, From,
To, No. of days), a Names sheet (every member with a Level dropdown) and twelve
calendars that fill themselves from Entry, 10 / 20 / 20 rows per group with red
over-counts. Names come from the software and the Name cells accept only them.
Changing a Level on the Names sheet moves the person in the workbook only; it never
changes their designation in the software.

Sync compares person-days, not rows, across three states: the baseline (what this
downloaded file held), the uploaded sheet and the software now. Only days the sheet
changed since the baseline are applied; software changes made since the download are
kept. Added days become pending full-day LEAVE; removed days are cancelled (a longer
record is shortened or split, its remaining days keep their status). Half-day leave,
other years and members not on the Names sheet are never touched. This is separate
from the monthly leave entry sheet (``leave_entry_sheet``) and its import.
"""

from __future__ import annotations

import calendar
import hashlib
import io
import json
import re
from collections import defaultdict
from copy import copy
from datetime import date, datetime, timedelta
from uuid import UUID

from openpyxl import Workbook, load_workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Protection, Side
from openpyxl.utils import get_column_letter
from openpyxl.utils.datetime import from_excel
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.workbook.protection import WorkbookProtection
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.formula import ArrayFormula
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    DutyAssignment, DutySlot, LeaveRegisterFile, LeaveRegisterSync, LeaveRequest, MemberActivity,
    Person, PersonDesignation, UserAccount,
)
from app.services.leave_semantics import is_active
from app.services.reference_registry import audit

MARKER = "CMC_LEAVE_REGISTER"
VERSION = 2
ENTRY_TITLE = "Entry"
NAMES_TITLE = "Names"
META_TITLE = "_register"
FIRST_ENTRY_ROW = 8
ENTRY_ROWS = 1000
SOURCE = "leave_register_v2"
NEW_STATUS = "imported_pending_review"
PREVIEW_HOURS = 2
ACTIVE_DUTY = {"assigned", "draft", "confirmed"}

# Group names, row counts and over-count limits follow the department's register.
LEVELS = ("Professors", "Asst. Prof and SRs", "PGs")
CAPACITY = {"Professors": 10, "Asst. Prof and SRs": 20, "PGs": 20}
LEVEL_OF = {"PROFESSOR": "Professors", "ASSOCIATE PROFESSOR": "Professors",
            "ASSISTANT PROFESSOR": "Asst. Prof and SRs", "SENIOR RESIDENT": "Asst. Prof and SRs",
            "PG TUTOR": "Asst. Prof and SRs", "POSTGRADUATE TRAINEE": "PGs"}
TITLE = re.compile(r"^(dr|prof|professor)\.?\s+", re.IGNORECASE)

THIN = Side(style="thin", color="9CA3AF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
INPUT_FILL = PatternFill("solid", fgColor="FFF2CC")
HEADER_FILL = PatternFill("solid", fgColor="DBEAFE")
GROUP_FILL = PatternFill("solid", fgColor="E0E7FF")
WEEKEND_FILL = PatternFill("solid", fgColor="E5E7EB")
COUNT_FILL = PatternFill("solid", fgColor="F3F4F6")
NAME_FILL = PatternFill("solid", fgColor="D9F2D0")
RED_FILL = PatternFill("solid", fgColor="FECACA")


def label_key(value: object) -> str:
    return " ".join(str(value or "").split()).casefold()


def year_bounds(year: int) -> tuple[date, date]:
    if not 2000 <= year <= 2100:
        raise ValueError("Choose a year between 2000 and 2100")
    return date(year, 1, 1), date(year, 12, 31)


def runs(days) -> list[tuple[date, date]]:
    """Consecutive runs of the given days, in order."""
    result: list[list[date]] = []
    for day in sorted(days):
        if result and day == result[-1][1] + timedelta(1):
            result[-1][1] = day
        else:
            result.append([day, day])
    return [(start, end) for start, end in result]


def span(start: date, end: date) -> str:
    return f"{start:%d %b}" if start == end else f"{start:%d %b} to {end:%d %b}"


def register_members(db: Session, year: int, today: date | None = None) -> dict[str, dict]:
    """``{label: {id, name, level, designation}}`` for active members, by the designation
    in effect on the download day (clamped to the year). Labels drop a leading title; a
    clash keeps full names."""
    first, last = year_bounds(year)
    on = min(max(today or date.today(), first), last)
    people = list(db.scalars(select(Person).where(Person.active_status == "active", Person.archived_at.is_(None))))
    designations: dict = {}
    for row in db.scalars(select(PersonDesignation).where(
            PersonDesignation.effective_from <= last,
            (PersonDesignation.effective_to.is_(None)) | (PersonDesignation.effective_to >= first))
            .order_by(PersonDesignation.effective_from)):
        # Latest designation started on or before the day; else the latest in the year.
        if row.effective_from <= on or row.person_id not in designations:
            designations[row.person_id] = " ".join(row.designation.upper().split())
    short = {p.id: TITLE.sub("", p.canonical_name).strip() or p.canonical_name for p in people}
    counts = defaultdict(int)
    for label in short.values():
        counts[label_key(label)] += 1
    members, seen = {}, set()
    for person in sorted(people, key=lambda p: label_key(short[p.id])):
        label = short[person.id] if counts[label_key(short[person.id])] == 1 else person.canonical_name
        if label_key(label) in seen:
            label = f"{label} ({str(person.id)[:6]})"
        seen.add(label_key(label))
        designation = designations.get(person.id)
        members[label] = {"id": str(person.id), "name": person.canonical_name,
                          "level": LEVEL_OF.get(designation or "", ""), "designation": designation or ""}
    return members


def full_day_leave(db: Session, year: int, person_ids) -> list[LeaveRequest]:
    """Active full-day leave of these people that touches the year."""
    first, last = year_bounds(year)
    ids = [UUID(str(i)) for i in person_ids]
    if not ids:
        return []
    rows = db.scalars(select(LeaveRequest).where(
        LeaveRequest.person_id.in_(ids), LeaveRequest.starts_on <= last, LeaveRequest.ends_on >= first)
        .order_by(LeaveRequest.starts_on, LeaveRequest.id))
    return [r for r in rows if is_active(r.status) and (r.leave_slot or "FULL_DAY").upper() == "FULL_DAY"]


def day_sets(records, year: int) -> dict[str, set[date]]:
    first, last = year_bounds(year)
    result: dict[str, set[date]] = defaultdict(set)
    for record in records:
        day = max(record.starts_on, first)
        while day <= min(record.ends_on, last):
            result[str(record.person_id)].add(day)
            day += timedelta(1)
    return result


def _encode(days: dict) -> dict[str, list[str]]:
    return {pid: sorted(d.isoformat() for d in values) for pid, values in sorted(days.items()) if values}


def _decode(days: dict | None) -> dict[str, set[date]]:
    return {pid: {date.fromisoformat(d) for d in values} for pid, values in (days or {}).items()}


# ---------------------------------------------------------------- download


def build_register(db: Session, year: int, user: UserAccount) -> tuple[str, bytes]:
    first, last = year_bounds(year)
    members = register_members(db, year)
    ids = [m["id"] for m in members.values()]
    current = day_sets(full_day_leave(db, year, ids), year)
    record = LeaveRegisterFile(year=year, members=members, baseline=_encode(current),
                               created_by_id=user.id, created_by_name=user.display_name or user.username)
    db.add(record)
    db.flush()
    label_of = {m["id"]: label for label, m in members.items()}
    prefill = sorted(((start, label_of[pid], end) for pid, days in current.items() for start, end in runs(days)),
                     key=lambda item: (item[0], label_key(item[1])))
    rows = max(ENTRY_ROWS, len(prefill) + 200)
    payload = _workbook(year, record.id, members, prefill, rows)
    db.commit()
    return f"leave-register-{year}.xlsx", payload


class Styles:
    """Applies a style combination once, then copies its index to other cells: setting
    attributes cell by cell dominates the build time of a 30,000-cell workbook."""

    def __init__(self):
        self.cache = {}

    def __call__(self, cell, key, **attributes):
        cached = self.cache.get(key)
        if cached is None:
            for name, value in attributes.items():
                setattr(cell, name, value)
            self.cache[key] = copy(cell._style)
        else:
            cell._style = copy(cached)


def _workbook(year, register_id, members, prefill, rows) -> bytes:
    style = Styles()
    workbook = Workbook()
    entry = workbook.active
    entry.title = ENTRY_TITLE
    names = workbook.create_sheet(NAMES_TITLE)
    months = [workbook.create_sheet(calendar.month_abbr[m]) for m in range(1, 13)]
    guide = workbook.create_sheet("Read me")
    meta = workbook.create_sheet(META_TITLE)
    first_row, last_row = FIRST_ENTRY_ROW, FIRST_ENTRY_ROW + rows - 1
    name_end = len(members) + 1
    bold, centre = Font(bold=True), Alignment(horizontal="center", vertical="center")

    # Names: locked names, editable Level dropdown.
    for column, (title, width) in enumerate((("Name of employee", 34), ("Level", 22),
                                             ("Designation in software", 26)), 1):
        cell = names.cell(1, column, title)
        cell.font, cell.fill, cell.border = bold, HEADER_FILL, BORDER
        names.column_dimensions[get_column_letter(column)].width = width
    names.column_dimensions["E"].width = 90
    ordered = sorted(members.items(), key=lambda item: (
        LEVELS.index(item[1]["level"]) if item[1]["level"] in LEVELS else len(LEVELS), label_key(item[0])))
    for row, (label, member) in enumerate(ordered, 2):
        names.cell(row, 1, label).border = BORDER
        level = names.cell(row, 2, member["level"] or None)
        level.fill, level.border, level.protection = INPUT_FILL, BORDER, Protection(locked=False)
        names.cell(row, 3, member["designation"].title() or "No designation").border = BORDER
    levels = DataValidation(type="list", formula1='"' + ",".join(LEVELS) + '"', allow_blank=True,
                            showErrorMessage=True, errorStyle="stop", errorTitle="Choose a level",
                            error="Choose Professors, Asst. Prof and SRs or PGs from the drop-down.")
    levels.add(f"B2:B{max(name_end, 2)}")
    names.add_data_validation(levels)
    notes = ["Names come from the duty rota software and cannot be edited here.",
             "Change a Level (yellow) to move that person to another group in Entry and in every month.",
             "A Level change here does not change the person's designation in the software.",
             "Members missing from this list: update them in the software and download a fresh register."]
    for row, text in enumerate(notes, 2):
        names.cell(row, 5, text).font = Font(italic=True, color="4B5563")
    names.freeze_panes = "A2"
    names.protection.sheet = True
    names.protection.formatColumns = False
    workbook.defined_names["NameList"] = DefinedName(
        "NameList", attr_text=f"'{NAMES_TITLE}'!$A$2:$A${max(name_end, 2)}")

    # Entry: one row per leave.
    entry["A1"] = f"Leave Record – Data Entry {year}"
    entry["A1"].font = Font(bold=True, size=14)
    entry["A3"], entry["C3"], entry["D3"] = "Year", year, "This register is for this year only."
    entry["A3"].font = entry["C3"].font = bold
    entry["A4"] = ("How to use: pick the Name from the drop-down, then type the From and To dates "
                   f"(dd-mmm-yyyy, e.g. 03-Dec-{year}). For a single day, use the same date in both.")
    entry["A5"] = ("Yellow cells are for you to fill. Level and No. of days fill automatically. Leave already in "
                   "the software is listed; edit or clear rows, then upload in Leave > Leave register.")
    for column, (title, width) in enumerate((("Sr", 6), ("Name of employee", 30), ("Level", 22),
                                             ("Leave from", 15), ("Leave to", 15), ("No. of days", 12)), 1):
        cell = entry.cell(7, column, title)
        cell.font, cell.fill, cell.border, cell.alignment = bold, HEADER_FILL, BORDER, centre
        entry.column_dimensions[get_column_letter(column)].width = width
    names_range = f"{NAMES_TITLE}!$A$2:$A${max(name_end, 2)}"
    levels_range = f"{NAMES_TITLE}!$B$2:$B${max(name_end, 2)}"
    for row in range(first_row, last_row + 1):
        style(entry.cell(row, 1, row - first_row + 1), "border", border=BORDER)
        entry.cell(row, 3, f'=IF(B{row}="","",IFERROR(IF(INDEX({levels_range},MATCH(B{row},{names_range},0))="",'
                           f'"Level missing",INDEX({levels_range},MATCH(B{row},{names_range},0))),"Not in Names list"))')
        entry.cell(row, 6, f'=IF(OR(D{row}="",E{row}=""),"",E{row}-D{row}+1)')
        style(entry.cell(row, 2), "name input", fill=INPUT_FILL, border=BORDER, protection=Protection(locked=False))
        for column in (4, 5):
            style(entry.cell(row, column), "date input", fill=INPUT_FILL, border=BORDER,
                  protection=Protection(locked=False), number_format="dd-mmm-yyyy")
        for column in (3, 6):
            style(entry.cell(row, column), "border", border=BORDER)
    for row, (start, label, end) in enumerate(prefill, first_row):
        entry.cell(row, 2, label)
        entry.cell(row, 4, start)
        entry.cell(row, 5, end)
    name_rule = DataValidation(type="list", formula1="NameList", allow_blank=True, showErrorMessage=True,
                               errorStyle="stop", errorTitle="Choose a department member",
                               error="Choose a name from the drop-down. Names come from the duty rota software.")
    name_rule.add(f"B{first_row}:B{last_row}")
    start_of, end_of = f"DATE({year},1,1)", f"DATE({year},12,31)"
    from_rule = DataValidation(
        type="custom", allow_blank=True, showErrorMessage=True, errorStyle="stop", errorTitle="Leave from",
        formula1=f'AND(ISNUMBER(D{first_row}),D{first_row}>={start_of},D{first_row}<={end_of},'
                 f'OR(E{first_row}="",D{first_row}<=E{first_row}))',
        error=f"Enter a date in {year} (e.g. 03-Dec-{year}), on or before Leave to.")
    from_rule.add(f"D{first_row}:D{last_row}")
    to_rule = DataValidation(
        type="custom", allow_blank=True, showErrorMessage=True, errorStyle="stop", errorTitle="Leave to",
        formula1=f'AND(ISNUMBER(E{first_row}),E{first_row}<={end_of},E{first_row}>={start_of},'
                 f'OR(D{first_row}="",E{first_row}>=D{first_row}))',
        error=f"Enter a date in {year}, on or after Leave from. For one day use the same date.")
    to_rule.add(f"E{first_row}:E{last_row}")
    for rule in (name_rule, from_rule, to_rule):
        entry.add_data_validation(rule)
    entry.conditional_formatting.add(
        f"C{first_row}:C{last_row}",
        FormulaRule(formula=[f'OR(C{first_row}="Not in Names list",C{first_row}="Level missing")'],
                    fill=RED_FILL, font=Font(color="9C0006", bold=True)))
    entry.freeze_panes = f"A{first_row}"
    entry.protection.sheet = True
    entry.protection.formatCells = entry.protection.formatColumns = entry.protection.formatRows = False

    # Month calendars fill themselves from Entry. One array formula per day and group
    # calculates all of that group's rows at once (far less work than one per cell).
    b, c, d, e = (f"{ENTRY_TITLE}!${col}${first_row}:${col}${last_row}" for col in "BCDE")
    for number, sheet in enumerate(months, 1):
        days = calendar.monthrange(year, number)[1]
        sheet["A1"] = f"{calendar.month_name[number]} {year} – Leave Record"
        sheet["A1"].font = Font(bold=True, size=14)
        sheet["A2"] = ("Names fill in under each date from the 'Entry' sheet. Grey columns = Saturdays and Sundays. "
                       "A red count means more people are on leave that day than the rows shown.")
        sheet["A2"].font = Font(italic=True, color="4B5563")
        row = 5
        count_rows = []
        for level in LEVELS:
            size = CAPACITY[level]
            group = sheet.cell(row, 1, level)
            group.font, group.fill = bold, GROUP_FILL
            top, bottom, count_row = row + 1, row + size, row + size + 1
            for day in range(1, days + 1):
                column = get_column_letter(day)
                weekend = date(year, number, day).weekday() >= 5
                for r in range(top, count_row):
                    if weekend:
                        style(sheet.cell(r, day), "weekend", border=BORDER, fill=WEEKEND_FILL)
                    else:
                        style(sheet.cell(r, day), "border", border=BORDER)
                positions = ";".join(str(n) for n in range(1, size + 1))
                sheet[f"{column}{top}"] = ArrayFormula(
                    f"{column}{top}:{column}{bottom}",
                    f'=IFERROR(INDEX({b},SMALL(IF(({c}="{level}")*({d}<={column}$3)*({e}>={column}$3),'
                    f'ROW({b})-{first_row - 1}),{{{positions}}})),"")')
                total = sheet.cell(count_row, day, f'=COUNTIFS({c},"{level}",{d},"<="&{column}$3,{e},">="&{column}$3)')
                style(total, ("count", weekend), border=BORDER, font=bold, alignment=centre,
                      fill=WEEKEND_FILL if weekend else COUNT_FILL)
            last_column = get_column_letter(days)
            sheet.conditional_formatting.add(f"A{top}:{last_column}{bottom}",
                                             FormulaRule(formula=[f"LEN(A{top})>0"], fill=NAME_FILL))
            sheet.conditional_formatting.add(
                f"A{count_row}:{last_column}{count_row}",
                FormulaRule(formula=[f"AND(ISNUMBER(A{count_row}),A{count_row}>{size})"],
                            fill=RED_FILL, font=Font(color="9C0006", bold=True)))
            count_rows.append(count_row)
            row = count_row + 1
        for day in range(1, days + 1):
            column = get_column_letter(day)
            weekend = date(year, number, day).weekday() >= 5
            header = sheet.cell(3, day, date(year, number, day))
            weekday = sheet.cell(4, day, date(year, number, day).strftime("%a"))
            style(header, ("date", weekend), font=bold, alignment=centre, border=BORDER, number_format="d",
                  fill=WEEKEND_FILL if weekend else HEADER_FILL)
            style(weekday, ("day", weekend), font=bold, alignment=centre, border=BORDER,
                  fill=WEEKEND_FILL if weekend else HEADER_FILL)
            grand = sheet.cell(row, day, "=" + "+".join(f"{column}{r}" for r in count_rows))
            style(grand, "grand", font=Font(bold=True, color="1F2937"), alignment=centre, border=BORDER)
        for column in range(1, 32):
            sheet.column_dimensions[get_column_letter(column)].width = 19
        sheet.freeze_panes = "A5"
        sheet.protection.sheet = True
        sheet.protection.formatColumns = sheet.protection.formatRows = False

    guide.column_dimensions["A"].width = 110
    lines = [f"Leave register {year} (version 2)", "",
             "1. Entry: one row per leave. Choose the Name from the drop-down; other text is refused. "
             "Type Leave from and Leave to; for one day use the same date in both.",
             "2. Names: change a person's Level to move them to another group. This does not change the software.",
             "3. Jan to Dec fill themselves from Entry. A red count means more people than the rows shown.",
             "4. Leave already in the software (full day) is listed in Entry when you download.",
             "5. Upload this file in Leave > Leave register. The software compares every person and day with "
             "what this file held when downloaded (or last synced), shows what was added and removed, and "
             "applies only after you confirm. Leave changed in the software since the download is kept.",
             "6. New days become pending leave; removed days are cancelled. Half-day leave is not in this file "
             "and is never changed by it. Each sync is logged with the date, time and who applied it.",
             "", "Groups: Professors = Professor, Associate Professor; Asst. Prof and SRs = Assistant Professor, "
                 "Senior Resident, PG Tutor; PGs = Postgraduate Trainee."]
    for row, line in enumerate(lines, 1):
        guide.cell(row, 1, line).alignment = Alignment(wrap_text=True)
    guide["A1"].font = Font(bold=True, size=13)

    meta["A1"], meta["B1"] = MARKER, VERSION
    meta["A2"], meta["B2"] = "year", year
    meta["A3"], meta["B3"] = "register", str(register_id)
    meta.protection.sheet = True
    meta.sheet_state = "veryHidden"
    workbook.security = WorkbookProtection(lockStructure=True)
    workbook.calculation.fullCalcOnLoad = True
    workbook.active = 0
    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()


# ---------------------------------------------------------------- upload


def _as_date(value) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, (int, float)) and 1 < value < 100000:
        return from_excel(value).date()
    if isinstance(value, str):
        for pattern in ("%d-%b-%Y", "%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
            try:
                return datetime.strptime(value.strip(), pattern).date()
            except ValueError:
                pass
    return None


def read_register(db: Session, filename: str, content: bytes):
    """``(register file, {person id: set of days}, problems, notices)`` for an uploaded register."""
    if not filename.lower().endswith((".xlsx", ".xlsm")):
        raise ValueError("Upload the leave register as the .xlsx file downloaded from the software.")
    try:
        workbook = load_workbook(io.BytesIO(content))
    except Exception as exc:  # noqa: BLE001 - any unreadable workbook gets the same answer
        raise ValueError("This file could not be read as an Excel workbook.") from exc
    if META_TITLE not in workbook.sheetnames or workbook[META_TITLE]["A1"].value != MARKER:
        raise ValueError("This is not a leave register (version 2) file. Download the register from "
                         "Leave > Leave register, fill it in and upload that file.")
    meta = workbook[META_TITLE]
    try:
        record = db.get(LeaveRegisterFile, UUID(str(meta["B3"].value)))
    except ValueError:
        record = None
    if record is None or str(meta["B2"].value) != str(record.year):
        raise ValueError("This register was not downloaded from this software. Download a fresh register.")
    if ENTRY_TITLE not in workbook.sheetnames:
        raise ValueError(f'The "{ENTRY_TITLE}" sheet is missing. Download a fresh register.')
    first, last = year_bounds(record.year)
    labels = {label_key(label): (label, member) for label, member in record.members.items()}
    sheet = workbook[ENTRY_TITLE]
    days: dict[str, set[date]] = defaultdict(set)
    problems, notices = [], []
    repeated: dict[str, set[date]] = defaultdict(set)
    for row in range(FIRST_ENTRY_ROW, sheet.max_row + 1):
        raw, start_raw, end_raw = (sheet.cell(row, column).value for column in (2, 4, 5))
        name = " ".join(str(raw or "").split())
        if not name and start_raw in (None, "") and end_raw in (None, ""):
            continue
        where = f"Entry row {row}"
        match = labels.get(label_key(name)) if name else None
        start, end = _as_date(start_raw), _as_date(end_raw)
        issues = []
        if not name:
            issues.append("has dates but no name")
        elif match is None:
            issues.append(f'"{name}" is not in the Names list. Choose the name from the drop-down')
        if start is None or end is None:
            issues.append("needs both Leave from and Leave to as dates")
        elif end < start:
            issues.append(f"Leave to ({end:%d %b %Y}) is before Leave from ({start:%d %b %Y})")
        elif start < first or end > last:
            issues.append(f"dates must be within {record.year}")
        if issues:
            problems.append({"row": row, "name": name, "message": f"{where}: {'; '.join(issues)}."})
            continue
        label, member = match
        day = start
        while day <= end:
            if day in days[member["id"]]:
                repeated[label].add(day)
            days[member["id"]].add(day)
            day += timedelta(1)
    for label, dup in sorted(repeated.items()):
        notices.append(f"{label} is entered on more than one row for {', '.join(span(a, b) for a, b in runs(dup))}; "
                       "those days are counted once.")
    if NAMES_TITLE in workbook.sheetnames:
        sheet_levels = {label_key(r[0]): r[1] for r in workbook[NAMES_TITLE].iter_rows(
            min_row=2, max_col=2, values_only=True) if r[0]}
        for key, (label, member) in sorted(labels.items()):
            level = sheet_levels.get(key)
            if level and level != member["level"]:
                notices.append(f"{label}: Level is {level} in the sheet and {member['level'] or 'not set'} in the "
                               "software. Only the sheet's grouping changes; the designation is not changed.")
    return record, dict(days), problems, notices


def plan(db: Session, record: LeaveRegisterFile, sheet: dict[str, set[date]]) -> dict:
    """Day-level three-way comparison. Only days the sheet changed since its baseline move."""
    members = {m["id"]: (label, m) for label, m in record.members.items()}
    records = full_day_leave(db, record.year, members)
    current = day_sets(records, record.year)
    baseline = _decode(record.baseline)
    add, remove, kept = {}, {}, {}
    for pid in members:
        b, s, a = baseline.get(pid, set()), sheet.get(pid, set()), current.get(pid, set())
        edited = s ^ b
        if edited & s - a:
            add[pid] = edited & s - a
        if (edited - s) & a:
            remove[pid] = (edited - s) & a
        if (a ^ b) - edited:
            kept[pid] = (a ^ b) - edited
    state = sorted((str(r.id), r.starts_on.isoformat(), r.ends_on.isoformat(), r.status) for r in records)
    digest = hashlib.sha256(json.dumps({
        "file": str(record.id), "baseline": record.baseline, "sheet": _encode(sheet),
        "add": _encode(add), "remove": _encode(remove), "state": state}, sort_keys=True).encode()).hexdigest()
    return {"members": members, "records": records, "current": current, "add": add, "remove": remove,
            "kept": kept, "hash": digest}


def _change_lines(db, record, result) -> tuple[list[dict], dict, list[str]]:
    members, records = result["members"], result["records"]
    by_person = defaultdict(list)
    for leave in records:
        by_person[str(leave.person_id)].append(leave)
    lines, warnings = [], []
    first, last = year_bounds(record.year)
    added_people = {pid: days for pid, days in result["add"].items()}
    duty_days = defaultdict(set)
    if added_people:
        rows = db.execute(select(DutyAssignment.person_id, DutySlot.duty_date, DutyAssignment.status)
                          .join(DutySlot, DutySlot.id == DutyAssignment.duty_slot_id)
                          .where(DutyAssignment.person_id.in_([UUID(p) for p in added_people]),
                                 DutySlot.duty_date >= first, DutySlot.duty_date <= last))
        for person_id, duty_date, status in rows:
            if str(status).lower() in ACTIVE_DUTY and duty_date in added_people[str(person_id)]:
                duty_days[str(person_id)].add(duty_date)
        partial = db.scalars(select(LeaveRequest).where(
            LeaveRequest.person_id.in_([UUID(p) for p in added_people]),
            LeaveRequest.starts_on <= last, LeaveRequest.ends_on >= first))
        for leave in partial:
            if not is_active(leave.status) or (leave.leave_slot or "FULL_DAY").upper() == "FULL_DAY":
                continue
            overlap = {d for d in added_people[str(leave.person_id)] if leave.starts_on <= d <= leave.ends_on}
            if overlap:
                label = members[str(leave.person_id)][0]
                warnings.append(f"{label} already has {leave.leave_slot} leave on "
                                f"{', '.join(span(a, b) for a, b in runs(overlap))}; full-day leave will be added too.")
    for kind, key in (("added", "add"), ("removed", "remove"), ("kept", "kept")):
        for pid, days in result[key].items():
            label, member = members[pid]
            for start, end in runs(days):
                detail = ""
                if kind == "added":
                    detail = f"New pending leave ({(end - start).days + 1} day{'s' if end > start else ''})"
                    clash = {d for d in duty_days.get(pid, ()) if start <= d <= end}
                    if clash:
                        detail += f"; has a duty on {', '.join(span(a, b) for a, b in runs(clash))}"
                elif kind == "removed":
                    statuses = sorted({l.status for l in by_person[pid] if l.starts_on <= end and l.ends_on >= start})
                    detail = f"Will be cancelled (was {', '.join(statuses)})"
                else:
                    on = start in result["current"].get(pid, set())
                    detail = ("Added in the software after this file was downloaded; kept" if on else
                              "Removed in the software after this file was downloaded; stays removed")
                lines.append({"person_id": pid, "person": label, "level": member["level"], "kind": kind,
                              "starts_on": start.isoformat(), "ends_on": end.isoformat(),
                              "days": (end - start).days + 1, "detail": detail})
    lines.sort(key=lambda l: (("added", "removed", "kept").index(l["kind"]), l["starts_on"], label_key(l["person"])))
    count = lambda key: sum(len(v) for v in result[key].values())  # noqa: E731
    summary = {"added_days": count("add"), "removed_days": count("remove"), "kept_days": count("kept"),
               "people_changed": len(set(result["add"]) | set(result["remove"])),
               "people_unchanged": len(members) - len(set(result["add"]) | set(result["remove"])),
               "members": len(members)}
    return lines, summary, warnings


def preview_sync(db: Session, filename: str, content: bytes, user: UserAccount) -> LeaveRegisterSync:
    record, sheet, problems, notices = read_register(db, filename, content)
    result = plan(db, record, sheet)
    lines, summary, warnings = _change_lines(db, record, result)
    summary.update(problems=problems, notices=notices, warnings=warnings,
                   register_downloaded_at=_iso(record.created_at), register_downloaded_by=record.created_by_name,
                   baseline_updated_at=_iso(record.baseline_updated_at))
    sync = LeaveRegisterSync(
        file_id=record.id, year=record.year, filename=(filename or "leave-register.xlsx")[:255],
        file_sha256=hashlib.sha256(content).hexdigest(), status="problems" if problems else "previewed",
        plan_hash=result["hash"], sheet_days=_encode(sheet), summary=summary, changes=lines, operations=[],
        uploaded_by_id=user.id, uploaded_by_name=user.display_name or user.username)
    db.add(sync)
    db.commit()
    return sync


# ---------------------------------------------------------------- apply and undo


def _state(leave: LeaveRequest) -> dict:
    return {"starts_on": leave.starts_on.isoformat(), "ends_on": leave.ends_on.isoformat(), "status": leave.status}


def _log(db, user, leave, action, sync, before, after, reason, parent=None):
    details = {"before": before, "after": after, "batch_id": str(sync.id), "reason": reason,
               "source": {"sheet": ENTRY_TITLE}}
    if parent:
        details["parent_leave_id"] = str(parent)
    audit(db, user, action, leave.id, details)
    db.add(MemberActivity(person_id=leave.person_id, operator_id=user.id,
                          operator_name=user.display_name or user.username, action=action, details=details))


def _full(leave: LeaveRequest) -> dict:
    return {"person_id": str(leave.person_id), "leave_type": leave.leave_type, "leave_slot": leave.leave_slot,
            **_state(leave), "source": leave.source}


def apply_sync(db: Session, sync: LeaveRegisterSync, user: UserAccount) -> LeaveRegisterSync:
    if sync.status == "applied":
        return sync
    if sync.status == "problems":
        raise ValueError("Fix the problems listed for this upload in the file, then upload it again.")
    if sync.status != "previewed":
        raise ValueError(f"This upload is {sync.status} and cannot be applied.")
    if datetime.utcnow() - sync.uploaded_at > timedelta(hours=PREVIEW_HOURS):
        sync.status = "expired"
        db.commit()
        raise StaleSync("This preview is more than 2 hours old. Upload the file again to compare afresh.")
    record = db.get(LeaveRegisterFile, sync.file_id)
    sheet = _decode(sync.sheet_days)
    result = plan(db, record, sheet)
    if result["hash"] != sync.plan_hash:
        sync.status = "stale"
        db.commit()
        raise StaleSync("Leave changed after this preview (in the software or by another sync). "
                        "Upload the file again to see the current comparison.")
    now = datetime.utcnow()
    reason = f"Leave register {record.year} sync of {sync.filename}"
    operations = []
    records = defaultdict(list)
    for leave in result["records"]:
        records[str(leave.person_id)].append(leave)
    for pid, removed in sorted(result["remove"].items()):
        for leave in records[pid]:
            covered = {leave.starts_on + timedelta(n) for n in range((leave.ends_on - leave.starts_on).days + 1)}
            if not covered & removed:
                continue
            before = _state(leave)
            remaining = runs(covered - removed)
            if not remaining:
                leave.status = "cancelled"
                _log(db, user, leave, "leave_register_sync", sync, before, _state(leave), reason)
                operations.append({"kind": "cancelled", "id": str(leave.id), "before": before, "after": _state(leave)})
                continue
            (start, end), others = remaining[0], remaining[1:]
            leave.starts_on, leave.ends_on = start, end
            _log(db, user, leave, "leave_register_sync", sync, before, _state(leave), reason)
            operations.append({"kind": "shortened", "id": str(leave.id), "before": before, "after": _state(leave)})
            for start, end in others:
                piece = LeaveRequest(person_id=leave.person_id, leave_type=leave.leave_type,
                                     leave_slot=leave.leave_slot, starts_on=start, ends_on=end, status=leave.status,
                                     source=leave.source, raw_person_name=leave.raw_person_name, notes=leave.notes)
                db.add(piece)
                db.flush()
                _log(db, user, piece, "leave_split", sync, None, _full(piece), reason, parent=leave.id)
                operations.append({"kind": "created", "id": str(piece.id), "after": _state(piece)})
    for pid, added in sorted(result["add"].items()):
        label, member = result["members"][pid]
        for start, end in runs(added):
            leave = LeaveRequest(person_id=UUID(pid), leave_type="LEAVE", leave_slot="FULL_DAY", starts_on=start,
                                 ends_on=end, status=NEW_STATUS, source=SOURCE, raw_person_name=member["name"],
                                 notes=f"Leave register {record.year}")
            db.add(leave)
            db.flush()
            _log(db, user, leave, "leave_register_sync", sync, None, _full(leave), reason)
            operations.append({"kind": "created", "id": str(leave.id), "after": _state(leave)})
    sync.previous_baseline = record.baseline
    record.baseline = sync.sheet_days
    record.baseline_updated_at = now
    sync.operations = operations
    sync.status, sync.applied_at = "applied", now
    sync.applied_by_name = user.display_name or user.username
    db.commit()
    return sync


def undo_sync(db: Session, sync: LeaveRegisterSync, user: UserAccount) -> LeaveRegisterSync:
    if sync.status != "applied":
        raise ValueError("Only an applied sync can be undone.")
    later = db.scalar(select(LeaveRegisterSync.id).where(
        LeaveRegisterSync.file_id == sync.file_id, LeaveRegisterSync.status == "applied",
        LeaveRegisterSync.applied_at > sync.applied_at).limit(1))
    if later:
        raise StaleSync("A later sync of this register was applied. Undo that one first.")
    changed = []
    for op in sync.operations:
        leave = db.get(LeaveRequest, UUID(op["id"]))
        if leave is None or _state(leave) != op["after"]:
            changed.append(op["id"])
    if changed:
        raise StaleSync(f"{len(changed)} leave record(s) from this sync were changed afterwards, so it cannot be "
                        "undone automatically. Edit those records directly.")
    reason = f"Undo of leave register {sync.year} sync of {sync.filename}"
    for op in reversed(sync.operations):
        leave = db.get(LeaveRequest, UUID(op["id"]))
        before = _state(leave)
        if op["kind"] == "created":
            leave.status = "cancelled"
        else:
            leave.starts_on = date.fromisoformat(op["before"]["starts_on"])
            leave.ends_on = date.fromisoformat(op["before"]["ends_on"])
            leave.status = op["before"]["status"]
        _log(db, user, leave, "leave_register_undo", sync, before, _state(leave), reason)
    record = db.get(LeaveRegisterFile, sync.file_id)
    record.baseline = sync.previous_baseline or {}
    record.baseline_updated_at = datetime.utcnow()
    sync.status, sync.undone_at = "undone", datetime.utcnow()
    sync.undone_by_name = user.display_name or user.username
    db.commit()
    return sync


class StaleSync(ValueError):
    """The upload no longer matches the software; the caller should upload again."""


# ---------------------------------------------------------------- reads


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() + "Z" if value else None


def sync_read(sync: LeaveRegisterSync, *, details: bool = True) -> dict:
    result = {"id": str(sync.id), "file_id": str(sync.file_id), "year": sync.year, "filename": sync.filename,
              "file_sha256": sync.file_sha256, "status": sync.status, "summary": sync.summary,
              "uploaded_by": sync.uploaded_by_name, "uploaded_at": _iso(sync.uploaded_at),
              "applied_by": sync.applied_by_name, "applied_at": _iso(sync.applied_at),
              "undone_by": sync.undone_by_name, "undone_at": _iso(sync.undone_at),
              "operations": len(sync.operations or [])}
    if details:
        result["changes"] = sync.changes
    return result


def list_syncs(db: Session, year: int, limit: int = 50) -> list[dict]:
    rows = db.scalars(select(LeaveRegisterSync).where(LeaveRegisterSync.year == year)
                      .order_by(LeaveRegisterSync.uploaded_at.desc()).limit(limit))
    return [sync_read(row, details=False) for row in rows]
