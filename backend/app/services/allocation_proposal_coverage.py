"""Bounded coverage augmentation of a reviewed ordinary draft, without writes.

Only new proposal rows may move. Every accepted addition is checked with the
canonical complete-plan validator, including protected saved assignments.
"""
from uuid import NAMESPACE_URL, uuid5

from app.services.extra_duty import _slot_view
from app.services.rota_optimizer import incompatible, validate_plan


def augment_coverage(db, base, state, adjustable, proposal_ids):
    missing = [slot for sid, slot in adjustable.items() if sid not in proposal_ids
               and slot.id in state.slot_by_id and slot.unit_id in state.included
               and slot.template_status != 'excluded']
    missing.sort(key=lambda slot: (slot.duty_date, slot.starts_at, str(slot.id)))
    report = dict(before=len(proposal_ids), after=len(proposal_ids), added=0,
                  rerouted=0, work=0, work_limit=max(200, min(3000, 50*len(missing))),
                  work_exhausted=False, global_optimum_proven=False)
    if not missing:
        return report
    people = sorted(state.level, key=lambda pid: (state.dev(pid), *state.person_key(pid)))

    def available(pid, slot):
        if report['work'] >= report['work_limit']:
            report['work_exhausted'] = True
            return None
        report['work'] += 1
        if state.structural_block(pid, slot) is not None:
            return None
        unit, code = state.place_check(pid, slot)
        return unit if code is None else None

    def final_clear(sid, pid, unit, replacement=None):
        choices, views = {}, {}
        for key, aid in proposal_ids.items():
            row = state.rows[aid]
            holder, target = row['person'], state.slot_unit[row['slot'].id]
            if replacement is not None and key == replacement[0]:
                holder, target = replacement[1:]
            choices[key] = str(holder)
            views[key] = _slot_view(row['slot'], state.units[target])
        choices[sid] = str(pid)
        views[sid] = _slot_view(adjustable[sid], state.units[unit])
        return not validate_plan(db, base, views, choices)

    def add(slot, pid, unit):
        sid = str(slot.id)
        aid = uuid5(NAMESPACE_URL, 'duty-rota/member-proposal/'+sid)
        state.rows[aid] = dict(slot=slot, person=pid, movable=True,
                               source='reviewed_compute_draft', extra=False)
        state.add(aid, pid, unit)
        proposal_ids[sid] = aid
        state._shares()
        state.invalidate_safety(state.slots)
        report['added'] += 1
        report['after'] = len(proposal_ids)

    for slot in missing:
        if report['work_exhausted']:
            break
        sid = str(slot.id)
        # Most holes need only an eligible holder in another included unit.
        filled = False
        for pid in people:
            unit = available(pid, slot)
            if unit is not None and final_clear(sid, pid, unit):
                add(slot, pid, unit)
                filled = True
                break
        if filled:
            continue
        # A greedy earlier choice can consume the only eligible later holder.
        # Free one new row, rehome it, and add the open duty as one reviewed plan.
        for pid in people:
            blockers = [aid for aid in proposal_ids.values()
                        if state.rows[aid]['person'] == pid and state.rows[aid]['movable']]
            blockers.sort(key=lambda aid: (
                not incompatible(state.rows[aid]['slot'], slot, state.rules),
                state.rows[aid]['slot'].duty_date, str(aid)))
            for aid in blockers:
                row = state.rows[aid]
                old_slot = row['slot']
                old_sid = str(old_slot.id)
                old_person, old_unit = row['person'], state.slot_unit[old_slot.id]
                state.remove(aid)
                restored = False
                try:
                    unit = available(pid, slot)
                    if unit is None:
                        continue
                    for recipient in people:
                        if recipient == pid:
                            continue
                        other_unit = available(recipient, old_slot)
                        if other_unit is None:
                            continue
                        if not final_clear(sid, pid, unit, (old_sid, recipient, other_unit)):
                            continue
                        state.add(aid, recipient, other_unit)
                        restored = True
                        add(slot, pid, unit)
                        report['rerouted'] += 1
                        filled = True
                        break
                finally:
                    if not restored:
                        state.add(aid, old_person, old_unit)
                if filled or report['work_exhausted']:
                    break
            if filled or report['work_exhausted']:
                break
    return report
