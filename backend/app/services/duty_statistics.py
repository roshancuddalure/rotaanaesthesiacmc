"""Canonical saved-month register and person statistics shared by analysis and reports.

Read-only. Each active assignment ID is counted once; open slots are displayed
but never counted as a person's duty. Extra ledger rows classify assignments,
not additional duties. No snapshot table or asynchronous copy is maintained.
"""
from collections import Counter, defaultdict
from uuid import UUID
import hashlib
import json


def build_monthly_statistics(db, month, *, context=None):
    from app.services import rota_report_360 as report
    from app.services.allocation_fairness_policy import fairness_mode
    from app.services.rota_rules import default_phase_one_rules
    from app.services.fairness_targets import policy_target_basis
    ctx = context or report.load_context(db, month, snapshots=True)
    core = ctx.core
    rules = report._saved_rules(db) or default_phase_one_rules()
    availability = {}
    availability_error = None
    try:
        policy_target_basis(db, month, rules, availability_out=availability)
    except Exception as exc:
        availability_error = report._reason(exc)
    active = {str(a.id): a for a in core.active}
    by_slot = defaultdict(list)
    for a in active.values():
        by_slot[a.duty_slot_id].append(a)
    extra = {(r.slot_id, r.person_id) for r in ctx.ledger if r.status == 'active'}
    people = {row['person_id']: dict(row, duty_type_counts={}, regular=0, ordinary=0,
                                   extra=0, available_days=availability.get(UUID(row['person_id'])))
              for row in report.workload_rows(core, ctx.holidays, [], ctx.units)}
    # Rebuild counted fields from this exact register to guarantee reconciliation.
    for row in people.values():
        for key in ('total','hours24','hours','weekend','weekend24','nights','holidays','overrides','unknown_hours_duties'):
            row[key] = 0
    register = []
    duplicates = []
    for slot in core.slots:
        seen_people = set()
        assignments = sorted(by_slot.get(slot.id, []), key=lambda a: str(a.id))
        for a in assignments or [None]:
            pid = str(a.person_id) if a else None
            if pid in seen_people:
                duplicates.append({'slot_id':str(slot.id),'person_id':pid})
            seen_people.add(pid)
            is_extra = bool(a and (slot.id, a.person_id) in extra)
            duration = report._slot_hours(slot) if slot.starts_at and slot.ends_at and slot.ends_at > slot.starts_at else None
            entry = {'assignment_id':str(a.id) if a else None,'slot_id':str(slot.id),
                     'person_id':pid,'person':report._person_name(ctx,a.person_id) if a else None,
                     'date':slot.duty_date.isoformat(),'unit':slot.unit.name if slot.unit else None,
                     'unit_id':str(slot.unit_id) if slot.unit_id else None,
                     'call_level':people[pid]['call_level'] if pid in people else None,
                     'duty_call_level':slot.call_level,'duty_type':slot.duty_type,
                     'duty_label':ctx.duty_labels.get(slot.duty_type,slot.duty_type),
                     'starts_at':report._iso(slot.starts_at),'ends_at':report._iso(slot.ends_at),
                     'hours':duration,'is_24hr':bool(slot.is_24hr),
                     'weekend':slot.duty_date.weekday()>=5,'holiday':slot.duty_date.isoformat() in ctx.holidays,
                     'category':'Extra' if is_extra else 'Ordinary' if a else 'Unassigned',
                     'status':a.status if a else 'unassigned'}
            register.append(entry)
            if not a:
                continue
            row = people[pid]
            row['total'] += 1
            row['hours24'] += int(entry['is_24hr'])
            row['regular'] += int(not entry['is_24hr'])
            row['hours'] += duration or 0
            row['unknown_hours_duties'] = row.get('unknown_hours_duties',0)+int(duration is None)
            row['weekend'] += int(entry['weekend'])
            row['weekend24'] += int(entry['weekend'] and entry['is_24hr'])
            row['holidays'] += int(entry['holiday'])
            row['nights'] += int(report.is_night(slot))
            row['overrides'] += int(bool(a.override_reason))
            row['extra' if is_extra else 'ordinary'] += 1
            row['duty_type_counts'][slot.duty_type] = row['duty_type_counts'].get(slot.duty_type,0)+1
    rows = sorted(people.values(),key=lambda r:(report._call_level_sort(r['call_level']),r['name'].casefold(),r['person_id']))
    for row in rows:
        row['hours'] = round(row['hours'],2)
    counts = Counter(e['duty_type'] for e in register if e['assignment_id'])
    unit_counts = Counter((e['unit_id'],e['unit']) for e in register if e['assignment_id'])
    totals = {'duties':sum(r['total'] for r in rows),'hours':round(sum(r['hours'] for r in rows),2),
              'unknown_hours_duties':sum(r.get('unknown_hours_duties',0) for r in rows),
              'ordinary':sum(r['ordinary'] for r in rows),'extra':sum(r['extra'] for r in rows),
              'unassigned':sum(e['assignment_id'] is None for e in register),'people':len(rows)}
    assert totals['duties']==len(active)==sum(counts.values())
    assert totals['ordinary']+totals['extra']==totals['duties']
    payload = {'month':month,'period_id':str(core.period.id) if core.period else None,
               'period_status':core.period.status if core.period else 'missing',
               'allocation_mode':fairness_mode(rules),'people':rows,'register':register,'totals':totals,
               'by_call_level':report.fairness_from_workload(rows)['by_call_level'],
               'by_duty_type':[{'key':k,'label':ctx.duty_labels.get(k,k),'total':v} for k,v in sorted(counts.items())],
               'by_unit':[{'unit_id':k[0],'unit':k[1],'total':v} for k,v in sorted(unit_counts.items(),key=lambda x:str(x[0]))],
               'availability_error':availability_error,'duplicate_person_slot_assignments':duplicates,
               'definitions':{'total':'Active saved assignments, counted once by assignment ID. Unassigned slots are excluded.',
                              'extra':'Active extra ledger linked to this same slot and person; never added twice.',
                              'available_days':'Eligible posted days minus approved leave; half-day leave counts as 0.5. Null means unavailable.',
                              'regular':'Assignments whose saved 24-hour flag is off; hours use valid saved start/end times. Unknown timings are flagged and excluded from known hours.',
                              'scope':'Current saved month, including drafts. Approval/publish status is shown; historical analysis retains its labelled 24-hour categories.'}}
    payload['data_fingerprint'] = hashlib.sha256(json.dumps(payload,sort_keys=True,default=str,separators=(',',':')).encode()).hexdigest()
    return payload
