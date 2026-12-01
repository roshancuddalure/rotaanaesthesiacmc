"""Read-only final Balance pass over an ordinary member proposal.

The date-ordered draft is an incumbent, not a whole-month fairness certificate.
Reuse the established safety-checked Balance planner over virtual rows. Saved
assignments are protected; only the reviewed new holder/unit proposals may move.
"""

from time import perf_counter
from uuid import NAMESPACE_URL, UUID, uuid5

from app.services.allocation_fairness_policy import fairness_mode
from app.services.allocation_refinement import fairness_summary
from app.services.rota_candidates import candidate_context, context_targets


def _rows(state):
    result = []
    for level in state.levels():
        people = state.members_by_level[level]
        loads = [state.duties[p] for p in people]
        deviations = [state.dev(p) for p in people]
        gap = max(loads)-min(loads)
        adjusted = max(deviations)-min(deviations)
        policy = fairness_mode(state.rules)
        result.append(dict(call_level=level, members=len(people), minimum=min(loads),
            maximum=max(loads), gap=gap, within_one=gap <= 1, within_two=gap <= 2,
            adjusted_gap=adjusted, policy=policy,
            policy_within_two=(adjusted <= 2+1e-9 if policy == 'availability' else gap <= 2),
            basis='Final proposed monthly duties including protected saved assignments.'))
    return result


def _refine_state(state, summary):
    from app.services import balance_duties as bd
    from app.services.allocation_weekend import refine_weekends
    from app.services.allocation_hours import refine_hours
    from app.services.allocation_nights import refine_nights
    from app.services.allocation_joint_nights import refine_joint_nights
    from app.services.allocation_duty_mix import refine_duty_mix

    planner = bd._Planner(state, max(bd.MAX_WORK, bd.WORK_PER_SLOT*len(state.slots)))
    planner.run()
    from app.services.allocation_type_contract import capture_type_contract, guard_type_priority, final_type_report
    summary['duty_mix_refinement'] = refine_duty_mix(state, planner=planner)
    contract = capture_type_contract(state, planner)
    if fairness_mode(state.rules) == 'equal_counts':
        summary['weekend_refinement'] = guard_type_priority(state, planner,
            lambda: refine_weekends(state, planner=planner), contract=contract)
    summary['hours_refinement'] = guard_type_priority(state, planner,
        lambda: refine_hours(state, planner=planner), contract=contract)
    summary['night_refinement'] = guard_type_priority(state, planner,
        lambda: refine_nights(state, planner=planner), contract=contract)
    summary['joint_night_refinement'] = guard_type_priority(state, planner,
        lambda: refine_joint_nights(state, planner=planner), contract=contract)
    final_type_report(state, summary['duty_mix_refinement'])
    summary.update(after=_rows(state), work=planner.work, work_limit=planner.max_work,
                   work_exhausted=planner.exhausted)
    summary['status'] = ('within_target' if all(r['policy_within_two']
                          for r in summary['after']) else 'review_needed')
    if summary['status'] == 'review_needed':
        summary['warnings'].append('The final proposal still has a call-level gap above two under the selected policy. '
            'Review protected duties, eligibility and availability; bounded search does not prove the gap unavoidable.')


def refine_member_proposal(db, context, slots, decisions):
    from app.services import balance_duties as bd

    started = perf_counter()
    adjustable = {d['slot_id']: slots[d['slot_id']] for d in decisions
                  if d.get('action') != 'preserved' and d['slot_id'] in slots
                  and slots[d['slot_id']].template_status != 'excluded'}
    # Reload saved inputs rather than stripping provisional rows: their reduced
    # objects intentionally do not implement the complete ORM assignment API.
    base = candidate_context(db, context.month)
    context_targets(db, base)
    initial = {d['slot_id']: d['person_id'] for d in decisions
               if d.get('person_id') and d['slot_id'] in adjustable}
    before = fairness_summary(base, initial, adjustable)
    summary = dict(allocation_mode=fairness_mode(base.rules), before=before, after=before,
                   status='within_target', changed=0, template_fixed=False,
                   saved_assignments_preserved=True, global_optimum_proven=False,
                   warnings=[])
    if not adjustable:
        summary['status'] = 'no_new_assignments'
    else:
        try:
            state = bd._load(db, base.month, rules=base.rules)
        except bd.BalanceError as exc:
            if exc.code != 'scope_unlocked':
                raise
            summary['status'] = 'review_needed'
            summary['warnings'].append('Lock the monthly unit scope before whole-month balancing.')
            summary['elapsed_ms'] = round((perf_counter()-started)*1000, 2)
            return decisions, summary
        for row in state.rows.values():
            row['movable'] = False
        proposal_ids = {}
        for sid, pid in initial.items():
            slot = adjustable[sid]
            # Never manufacture a movable counterpart of a saved assignment.
            if any(row['slot'].id == slot.id for row in state.rows.values()):
                raise ValueError('A proposed slot already has a saved assignment')
            aid = uuid5(NAMESPACE_URL, 'duty-rota/member-proposal/'+sid)
            person = UUID(pid)
            state.rows[aid] = dict(slot=slot, person=person, movable=True,
                                  source='reviewed_compute_draft', extra=False)
            state.ctx.add_plan_assignment(slot, person, slot.unit_id)
            state.by_day[(person, slot.duty_date)].append(state.ctx.entries_by_person[person][-1])
            state.duties[person] += 1
            proposal_ids[sid] = aid
        state._shares()
        summary['before'] = _rows(state)
        from app.services.allocation_proposal_coverage import augment_coverage
        summary['coverage_refinement'] = augment_coverage(
            db, base, state, adjustable, proposal_ids)
        _refine_state(state, summary)
        unresolved = len(adjustable)-len(proposal_ids)
        summary['unresolved'] = unresolved
        if unresolved:
            summary['status'] = 'review_needed'
            summary['warnings'].append(
                f'{unresolved} required duties remain unassigned. Review eligibility, leave, '
                'rest, protected duties and staffing; bounded coverage repair does not prove infeasibility.')
        revised = []
        for decision in decisions:
            sid = decision['slot_id']
            row = state.rows.get(proposal_ids.get(sid))
            if row is None:
                revised.append(decision)
                continue
            slot = row['slot']
            unit_id = state.slot_unit[slot.id]
            changed = str(row['person']) != initial.get(sid) or unit_id != slot.unit_id
            proposal = {**decision, 'person_id': str(row['person']),
                        'action': 'proposed',
                        'person_name': state.name(row['person']),
                        'unit_id': str(unit_id) if unit_id else None,
                        'original_unit_id': str(slot.unit_id) if slot.unit_id else None,
                        'original_unit': state.unit_name(slot.unit_id) or '',
                        'unit': state.unit_name(unit_id) or ''}
            if changed:
                proposal.update(score=None, score_parts={},
                    reason='Whole-month Balance review: holder and included unit satisfy the existing clinical and staffing checks.')
            revised.append(proposal)
            summary['changed'] += int(changed)
        decisions = revised
    summary['elapsed_ms'] = round((perf_counter()-started)*1000, 2)
    return decisions, summary


def refine_atomic_auto_fill(db, month, assignment_ids, *, eligible_slot_ids=None):
    """Legacy direct writer: refine only this transaction's new rows before commit.

    This is part of its already-authorized atomic write, not a preview. No older
    assignment or ledger row is moved. Failure rolls back through the caller.
    """
    from app.models import DutyAssignment
    from app.services import balance_duties as bd
    from app.services.extra_duty import _slot_view
    from app.services.rota_optimizer import validate_plan, without_slots

    started = perf_counter()
    allowed = {UUID(str(a)) for a in assignment_ids}
    summary = dict(status='no_new_assignments', changed=0, warnings=[],
                   saved_assignments_preserved=True, global_optimum_proven=False,
                   coverage_assignments=[])
    db.flush()
    try:
        state = bd._load(db, month)
    except bd.BalanceError as exc:
        if exc.code != 'scope_unlocked':
            raise
        return {**summary, 'status': 'review_needed',
                'warnings': ['Lock the monthly unit scope before whole-month balancing.']}, {}
    for aid, row in state.rows.items():
        row['movable'] = aid in allowed
    originals = {aid: (row['person'], state.slot_unit[row['slot'].id])
                 for aid, row in state.rows.items() if aid in allowed}
    summary.update(allocation_mode=fairness_mode(state.rules), before=_rows(state))
    existing_slots = {str(row['slot'].id) for row in state.rows.values()}
    selected_ids = ({str(sid) for sid in eligible_slot_ids}
                    if eligible_slot_ids is not None else {str(s.id) for s in state.slots})
    adjustable = {str(slot.id): slot for slot in state.slots
                  if str(slot.id) in selected_ids and slot.unit_id in state.included
                  and slot.template_status != 'excluded'
                  and (str(slot.id) not in existing_slots
                       or any(row['slot'].id == slot.id for aid, row in state.rows.items()
                              if aid in allowed))}
    proposal_ids = {str(row['slot'].id): aid for aid, row in state.rows.items() if aid in allowed}
    base = without_slots(candidate_context(db, month), proposal_ids)
    from app.services.allocation_proposal_coverage import augment_coverage
    summary['coverage_refinement'] = augment_coverage(db, base, state, adjustable, proposal_ids)
    added_ids = set(proposal_ids.values())-allowed
    allowed.update(added_ids)
    _refine_state(state, summary)
    unresolved = len(adjustable)-len(proposal_ids)
    summary['unresolved'] = unresolved
    if unresolved:
        summary['status'] = 'review_needed'
        summary['warnings'].append(
            f'{unresolved} selected duties remain unassigned; bounded coverage repair '
            'does not prove that a safe complete allocation is impossible.')
    selected = {str(row['slot'].id): row for aid, row in state.rows.items() if aid in allowed}
    slots = {sid: _slot_view(row['slot'], state.units[state.slot_unit[row['slot'].id]])
             for sid, row in selected.items()}
    choices = {sid: str(row['person']) for sid, row in selected.items()}
    if validate_plan(db, base, slots, choices):
        raise ValueError('The final auto-fill schedule failed complete safety validation; nothing was saved.')
    changed = {}
    for aid, (person_before, unit_before) in originals.items():
        row = state.rows[aid]
        unit = state.slot_unit[row['slot'].id]
        if (row['person'], unit) == (person_before, unit_before):
            continue
        assignment = db.get(DutyAssignment, aid)
        assignment.person_id = row['person']
        assignment.person = state.ctx.persons[row['person']]
        assignment.duty_slot.unit_id = unit
        assignment.duty_slot.unit = state.units[unit]
        changed[aid] = dict(person_id=str(row['person']), person_name=state.name(row['person']),
                            unit_id=str(unit), unit_name=state.unit_name(unit),
                            original_person_id=str(person_before),
                            original_unit_id=str(unit_before) if unit_before else None)
    if added_ids:
        from app.services.rota_auto_fill import AUTO_FILL_ASSIGNMENT_SOURCE
        from uuid import uuid4
        for aid in sorted(added_ids, key=str):
            row = state.rows[aid]
            unit = state.slot_unit[row['slot'].id]
            assignment = DutyAssignment(id=uuid4(), duty_slot=row['slot'],
                                        person=state.ctx.persons[row['person']], status='assigned',
                                        source=AUTO_FILL_ASSIGNMENT_SOURCE)
            db.add(assignment)
            row['slot'].unit_id = unit
            row['slot'].unit = state.units[unit]
            summary['coverage_assignments'].append(dict(
                assignment_id=str(assignment.id), slot_id=str(row['slot'].id),
                person_id=str(row['person']), person_name=state.name(row['person']),
                unit_id=str(unit)))
    summary.update(changed=len(changed)+len(added_ids), elapsed_ms=round((perf_counter()-started)*1000, 2))
    return summary, changed
