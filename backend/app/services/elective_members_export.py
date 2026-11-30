"""Daily elective availability export from canonical interval and locked-scope inputs."""

from collections import defaultdict
from datetime import datetime, time, timedelta
from math import ceil
from io import BytesIO

import xlsxwriter
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models import MonthlyGenerationScope, RotaPeriod
from app.services.leave import date_range, month_bounds
from app.services.ot_availability import canonical_availability
from app.services.ot_calendar import OtRequirement
from app.services.ot_capacity import eligible, overlaps
from app.services.rota_rules import read_phase_one_rules
from app.services.rota_publish import write_rows
from app.services.reference_registry import lock_namespace
from app.services.scheduling_inputs import lock_inputs

LEVELS = ("1ST_CALL", "2ND_CALL", "3RD_CALL", "4TH_CALL", "CO_4TH_CALL", "5TH_CALL")
CALL_LABELS = {"1ST_CALL": "1st call", "2ND_CALL": "2nd call", "3RD_CALL": "3rd call",
               "4TH_CALL": "4th call", "CO_4TH_CALL": "Co-4th call", "5TH_CALL": "5th call"}


def _write_daily_sheet(book, day, starts, ends, units, rows, ambiguous_count, warning_count, formats):
    """Presentation only: retain canonical availability, grouped for the printed daily list."""
    sheet = book.add_worksheet(day.isoformat())
    sheet.hide_gridlines(2)
    sheet.set_tab_color("#F59E0B" if day.weekday() >= 5 else "#7C3AED")
    sheet.set_zoom(95)
    sheet.set_column("A:B", 3.5)
    sheet.set_column("C:D", 24)
    sheet.set_column("E:F", 16)
    sheet.set_default_row(26)
    sheet.merge_range("A1:F1", "ELECTIVE MEMBERS | DAILY AVAILABILITY", formats["eyebrow"])
    sheet.merge_range("A2:F2", day.strftime("%A, %d %B %Y"), formats["title"])
    sheet.set_row(0, 25)
    sheet.set_row(1, 40)
    sheet.set_row(2, 25)
    sheet.set_row(3, 28)
    sheet.set_row(4, 32)
    sheet.set_row(5, 10)
    sheet.merge_range("A3:F3", f"{starts}–{ends} hospital-local time | Locked included units", formats["subtitle"])
    first, last = month_bounds(day.strftime("%Y-%m"))
    for left, right, target, label in [
        (0, 1, day - timedelta(days=1) if day > first else None, "Back"),
        (2, 3, "Availability data", "View filterable data"),
        (4, 5, day + timedelta(days=1) if day < last else None, "Next day"),
    ]:
        sheet.merge_range(3, left, 3, right, "", formats["navigation"])
        if target is not None:
            tab = target.isoformat() if hasattr(target, "isoformat") else target
            sheet.write_url(3, left, f"internal:'{tab}'!A1", formats["navigation"], label)
        else:
            sheet.write(3, left, "First day" if left == 0 else "Last day", formats["navigation_muted"])
    members = [r for r in rows if r[2] != "No confirmed available members"]
    pending = sum(r[4].startswith("Pending") for r in members)
    sheet.merge_range("A5:D5", f"{len(members)} available members  ·  {len(units)} included units", formats["summary"])
    sheet.merge_range("E5:F5", f"{pending} pending-leave {'risk' if pending == 1 else 'risks'}", formats["risk"] if pending else formats["summary"])
    row = 6
    for unit in units:
        found = [r for r in members if r[1] == unit.code and r[0] == unit.name]
        sheet.merge_range(row, 0, row, 5, f"{unit.name} ({unit.code})  |  {len(found)} available", formats["unit"])
        sheet.set_row(row, max(34, ceil(len(f"{unit.name} ({unit.code})  |  {len(found)} available") / 75) * 19))
        row += 1
        if not found:
            sheet.merge_range(row, 0, row, 5, "No confirmed available members", formats["empty"])
            sheet.set_row(row + 1, 10)
            row += 2
            continue
        grouped = defaultdict(list)
        for record in found:
            grouped[record[3]].append(record)
        for level in sorted(grouped, key=lambda value: (LEVELS.index(value) if value in LEVELS else len(LEVELS), value)):
            group = sorted(grouped[level], key=lambda record: record[2].casefold())
            sheet.merge_range(row, 0, row, 5, f"{CALL_LABELS.get(level, level)}  ·  {len(group)} {'member' if len(group) == 1 else 'members'}", formats["call"])
            sheet.set_row(row, 27)
            row += 1
            sheet.merge_range(row, 0, row, 1, "#", formats["column"])
            sheet.merge_range(row, 2, row, 3, "Member", formats["column"])
            sheet.merge_range(row, 4, row, 5, "Pending leave", formats["column"])
            row += 1
            for index, record in enumerate(group, 1):
                body = formats["stripe"] if index % 2 == 0 else formats["body"]
                sheet.merge_range(row, 0, row, 1, index, formats["number_stripe"] if index % 2 == 0 else formats["number"])
                # Names occupy column C, without repeating their unit or call level.
                sheet.merge_range(row, 2, row, 3, record[2], body)
                risk = record[4].startswith("Pending")
                sheet.merge_range(row, 4, row, 5, "Overlaps — confirm" if risk else "No overlap", formats["risk"] if risk else body)
                # Merged cells don't auto-fit in Excel; allow wrapped long names.
                sheet.set_row(row, max(30, ceil(len(record[2]) / 44) * 17 + 10))
                row += 1
        sheet.set_row(row, 10)
        row += 1
    notes = [f"Availability window: {starts}-{ends}, hospital-local time. Full-window availability required.",
             "Excludes approved leave, overlapping duties and configured post-duty rest. Pending leave is a risk, not approval.",
             "Availability is not an elective assignment or proof of skill/supervision coverage. No person is reserved by this export.",
             f"People with ambiguous simultaneous included-unit availability omitted: {ambiguous_count}.",
             f"Unresolved canonical availability records on this date: {warning_count}. Uncertain records are not proof of availability.",
             "Availability data sheet: filterable date, unit and call details. Regenerate after saved inputs change."]
    sheet.merge_range(row, 0, row, 5, "READ BEFORE ASSIGNING", formats["call"])
    for offset, text in enumerate(notes, 1):
        sheet.merge_range(row + offset, 0, row + offset, 5, text, formats["note"])
        sheet.set_row(row + offset, max(22, ceil(len(text) / 110) * 12 + 5))
    # Daily sheets read continuously, without frozen columns or rows.
    sheet.set_selection("A1")
    sheet.set_paper(9)
    sheet.set_portrait()
    sheet.fit_to_pages(1, 0)
    sheet.set_margins(.35, .35, .45, .45)
    sheet.center_horizontally()
    sheet.repeat_rows(0, 2)
    sheet.print_area(0, 0, row + len(notes), 5)
    sheet.set_header(f"&C{day.isoformat()} | Elective availability {starts}-{ends}")
    sheet.set_footer("&LCurrent saved inputs | Availability only&RPage &P of &N")


def _formats(book):
    base = {"font_name": "Aptos", "font_size": 11, "valign": "vcenter", "text_wrap": True}
    definitions = {
        "eyebrow": {"bold": True, "font_size": 10, "font_color": "#7C3AED", "bg_color": "#F5F3FF"},
        "title": {"bold": True, "font_size": 22, "font_color": "#252044", "bg_color": "#FAF9FE"},
        "subtitle": {"font_color": "#475569"},
        "summary": {"bold": True, "font_color": "#115E59", "bg_color": "#CCFBF1"},
        "unit": {"bold": True, "font_size": 13, "font_color": "#FFFFFF", "bg_color": "#51408B", "indent": 1},
        "call": {"bold": True, "font_color": "#115E59", "bg_color": "#E8F6F3", "indent": 1},
        "column": {"bold": True, "font_color": "#475569", "bg_color": "#F1F5F9", "bottom": 1, "bottom_color": "#CBD5E1"},
        "body": {"font_color": "#0F172A", "bottom": 1, "bottom_color": "#E2E8F0"},
        "stripe": {"font_color": "#0F172A", "bg_color": "#F8FAFC", "bottom": 1, "bottom_color": "#E2E8F0"},
        "risk": {"bold": True, "font_color": "#92400E", "bg_color": "#FEF3C7"},
        "empty": {"italic": True, "font_color": "#64748B", "bg_color": "#F8FAFC"},
        "navigation": {"bold": True, "font_size": 10, "font_color": "#6551A0", "align": "center", "bg_color": "#F5F3FC"},
        "navigation_muted": {"font_size": 10, "font_color": "#64748B", "align": "center", "bg_color": "#F8FAFC"},
        "number": {"align": "center", "font_color": "#64748B", "bottom": 1, "bottom_color": "#E2E8F0"},
        "number_stripe": {"align": "center", "font_color": "#64748B", "bg_color": "#F8FAFC", "bottom": 1, "bottom_color": "#E2E8F0"},
        "note": {"font_size": 10, "font_color": "#475569", "valign": "top"},
    }
    return {key: book.add_format({**base, **value}) for key, value in definitions.items()}


def elective_members_export(db, month, starts="08:00", ends="17:00"):
    first, last = month_bounds(month)
    if not 2 <= first.year <= 9998:
        raise HTTPException(422, "Elective availability exports support years 0002 through 9998 for rest-boundary checks")
    try:
        start, end = time.fromisoformat(starts), time.fromisoformat(ends)
        if len(starts) != 5 or len(ends) != 5 or start.tzinfo or end.tzinfo or start >= end:
            raise ValueError()
    except ValueError as exc:
        raise HTTPException(422, "Choose an increasing same-day elective window as HH:MM") from exc
    lock_namespace(db, "elective-members-export")
    lock_inputs(db)
    scope = db.scalar(select(MonthlyGenerationScope).join(MonthlyGenerationScope.rota_period).where(
        RotaPeriod.starts_on == first, RotaPeriod.ends_on == last).options(selectinload(MonthlyGenerationScope.units)))
    if scope is None or not scope.is_locked:
        raise HTTPException(409, "Lock the month's unit scope before exporting elective members")
    units = sorted((row.unit for row in scope.units if row.status == "included" and row.unit
                    and row.unit.active_status == "active"), key=lambda u: (u.name, str(u.id)))
    if not units:
        raise HTTPException(409, "The locked scope has no active included units")
    if len(units) > 100:
        raise HTTPException(422, "Export is limited to 100 included units per month")
    requirements = [OtRequirement(id=f"{day}:{unit.id}", unit_id=unit.id, area_key="availability",
        band_key="export", starts_at=datetime.combine(day, start), ends_at=datetime.combine(day, end),
        call_levels=LEVELS, minimum=0, target=0)
        for day in date_range(first, last) for unit in units]
    rules = read_phase_one_rules(db)
    if rules is None:
        raise HTTPException(409, "Configure rota rules before exporting elective availability")
    availability = canonical_availability(db, requirements, rules)
    people = {person.id: person for person in availability["people"]}
    if len(people) > 10000:
        raise HTTPException(422, "Export is limited to 10,000 posted members per month")
    # Reuse already-loaded identities; no private notes are exported.
    from app.models import Person
    names = {p.id: p.canonical_name for p in db.scalars(select(Person).where(Person.id.in_(people)))}
    pending = defaultdict(list)
    for fact in availability["facts"]:
        if fact["code"] == "pending_leave":
            pending[fact["person_id"]].extend(fact["intervals"])
    output = BytesIO()
    book = xlsxwriter.Workbook(output, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False})
    book.set_properties({"title": f"Elective member availability | {month}",
                         "subject": "Daily lists grouped by included unit and dated call level"})
    formats = _formats(book)
    detail_rows = []
    for day in date_range(first, last):
        day_needs = [r for r in requirements if r.starts_at.date() == day]
        candidates = defaultdict(list)
        for need in day_needs:
            for pid, person in people.items():
                if eligible(person, need):
                    candidates[pid].append(need)
        rows = []
        ambiguous = {pid for pid, matches in candidates.items() if len(matches) > 1}
        for unit in units:
            need = next(r for r in day_needs if r.unit_id == unit.id)
            found = []
            for pid, matches in candidates.items():
                if pid in ambiguous or need not in matches:
                    continue
                person = people[pid]
                levels = {w.call_level for w in person.windows if w.unit_id == unit.id and overlaps(w, need)}
                risk = any(datetime.fromisoformat(span["starts_at"]) < need.ends_at and
                           need.starts_at < datetime.fromisoformat(span["ends_at"])
                           for span in pending[str(pid)])
                found.append([unit.name, unit.code, names[pid], ", ".join(sorted(levels)),
                              "Pending leave overlaps - confirm" if risk else "No pending leave overlap"])
            rows.extend(sorted(found, key=lambda r: (r[3], r[2])))
            if not found:
                rows.append([unit.name, unit.code, "No confirmed available members", "", ""])
        _write_daily_sheet(book, day, starts, ends, units, rows, len(ambiguous),
                           sum(w.get('day') == day.isoformat() or 'day' not in w for w in availability['warnings']), formats)
        detail_rows.extend([[day.isoformat(), *row] for row in rows if row[2] != "No confirmed available members"])
    write_rows(book, "Availability data", ["Date", "Unit", "Unit Code", "Available Member", "Dated Call Level", "Pending leave risk"], detail_rows)
    detail = book.worksheets()[-1]
    detail.set_tab_color("#0D9488")
    detail.set_zoom(90)
    detail.set_row(0, 38)
    for col, width in enumerate((14, 34, 15, 38, 19, 36)):
        detail.set_column(col, col, width)
    detail.set_header("&CElective availability | Filterable source details")
    detail.set_footer("&LAvailability only | Regenerate after saved inputs change&RPage &P of &N")
    book.close()
    return f"elective-list-members-{month}.xlsx", output.getvalue()
