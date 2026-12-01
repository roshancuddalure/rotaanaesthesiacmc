"""Independent whole-pipeline duty-type evidence and lower-priority guards.

Structural opportunities are fixed at a phase boundary. They are not claims
that a person can safely hold every structurally eligible duty simultaneously.
No history policy, clinical exception, or total-count policy is introduced here.
"""
from collections import Counter, defaultdict
from copy import deepcopy

from app.services.allocation_duty_rounds import type_fairness_vector


def capture_type_contract(state, planner):
    people = {p for members in state.members_by_level.values() for p in members}
    eligible, shares, opportunities = defaultdict(set), Counter(), Counter()
    uncovered_slots = 0
    for aid, row in state.rows.items():
        candidates = [p for p in people if planner.structural_ok(p, aid) is None]
        kind = row['slot'].duty_type
        if not candidates:
            uncovered_slots += 1
        for person in candidates:
            eligible[person].add(kind)
            shares[person, kind] += 1 / len(candidates)
            opportunities[person, kind] += 1
    cohorts = {p: level for level, members in state.members_by_level.items() for p in members}
    return {'eligible': eligible, 'cohorts': cohorts, 'opportunity_shares': shares,
            'opportunity_counts': opportunities, 'slots_without_structural_candidates': uncovered_slots}


def opportunity_share_report(contract):
    """Fractional slot shares are advisory diagnostics, not clinical quotas."""
    return dict(basis='Each assigned slot contributes one divided by its structurally eligible candidate count.',
                advisory_only=True,
                limitation='Does not jointly account for rest, simultaneous duties, quotas or selected total-count targets.',
                slots_without_structural_candidates=contract['slots_without_structural_candidates'],
                people=[dict(person_id=str(person), duty_type=kind,
                             dated_opportunities=contract['opportunity_counts'][person, kind],
                             fractional_share=round(share, 6))
                        for (person, kind), share in sorted(contract['opportunity_shares'].items(),
                                                          key=lambda item: (str(item[0][0]), item[0][1]))])


def type_contract_metrics(state, contract):
    counts = Counter((row['person'], row['slot'].duty_type) for row in state.rows.values())
    missing, gap, outside, repeat = type_fairness_vector(
        counts, contract['eligible'], cohorts=contract['cohorts'])
    return dict(first_turn_misses=missing, worst_type_gap=gap / 100,
                people_outside_rounds=outside, repeat_cost=repeat,
                assigned_rows=len(state.rows))


def protected_type_metrics_preserved(before, after):
    return (after['assigned_rows'] == before['assigned_rows'] and
            all(after[key] <= before[key] for key in
                ('first_turn_misses', 'worst_type_gap', 'repeat_cost')))


def final_type_report(state, refinement):
    """Keep the reviewed type-stage witness intact and report final holders too."""
    counts = Counter((row['person'], row['slot'].duty_type) for row in state.rows.values())
    kinds = sorted({row['slot'].duty_type for row in state.rows.values()})
    from uuid import UUID
    people = []
    for item in refinement.get('people', []):
        person = UUID(item['person_id'])
        final = {kind: counts[person, kind] for kind in kinds if counts[person, kind]}
        people.append({**item, 'after': final, 'total_after': state.duties.get(person, 0),
                       'total': state.duties.get(person, 0),
                       'missing_types': [kind for kind in item['eligible_types'] if not counts[person, kind]]})
    coverage = []
    for item in refinement.get('type_coverage', []):
        peers = [UUID(p['person_id']) for p in people
                 if p['call_level'] == item['call_level'] and item['duty_type'] in p['eligible_types']]
        values = [counts[p, item['duty_type']] for p in peers]
        coverage.append({**item, 'assigned': sum(values), 'zero_after': values.count(0),
                         'minimum_after': min(values, default=0), 'maximum_after': max(values, default=0)})
    refinement.update(final_people=people, final_type_coverage=coverage,
                      final_report_basis='Actual proposed holders after all guarded burden stages; reviewed type-stage witness remains separate.')


def guard_type_priority(state, planner, callback, *, contract=None):
    """Reject a lower-priority burden proposal which damages achieved type mix.

Restore holders, units, row accounting, transfer caches and reviewed net moves.
Spent work remains charged even when its proposal is rejected. Operational ORM
assignments are never changed by these in-memory refinement callbacks.
"""
    contract = contract or capture_type_contract(state, planner)
    before = type_contract_metrics(state, contract)
    holders = {aid: (row['person'], state.slot_unit[row['slot'].id])
               for aid, row in state.rows.items()}
    credits = dict(state.extra_count)
    saved_planner = deepcopy({key: value for key, value in vars(planner).items() if key != 's'})
    result = callback()
    if result is None:
        result = {}
    after = type_contract_metrics(state, contract)
    accepted = protected_type_metrics_preserved(before, after)
    if not accepted:
        changed = [(aid, person, unit) for aid, (person, unit) in holders.items()
                   if (state.rows[aid]['person'], state.slot_unit[state.rows[aid]['slot'].id]) != (person, unit)]
        planner._raw(changed)
        state.extra_count.clear()
        state.extra_count.update(credits)
        state.invalidate_safety(state.slots)
        work, exhausted = planner.work, planner.exhausted
        for key in list(vars(planner)):
            if key != 's':
                delattr(planner, key)
        vars(planner).update(saved_planner)
        planner.work = max(work, planner.work)
        planner.exhausted = exhausted or planner.work >= planner.max_work
        # Rejected witnesses must never be replayed as accepted changes.
        result = dict(status='rejected_type_priority', swaps=0, cycles=0,
                      changed_rows=0, accepted_levels=0, levels=[], reviewed_targets=[],
                      proposed_summary=result)
    result['type_priority_guard'] = dict(
        accepted=accepted, before=before, proposed=after,
        after=after if accepted else before,
        protected_metrics=['first_turn_misses', 'worst_type_gap', 'repeat_cost'],
        explanation=('Lower-priority burden changes cannot worsen achieved duty-type coverage, '
                     'worst eligible-peer gap or repeat concentration. Personal-round counts remain visible.'))
    return result
