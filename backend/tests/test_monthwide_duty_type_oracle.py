"""Small exhaustive monthwide oracle: independent arithmetic, real planner/safety.

Six dated eight-hour slots and three doctors are deliberately small enough to
enumerate every holder assignment. This proves optimality only for these cases,
not for a large production month. No production connection is used.
"""
from collections import Counter
from datetime import date
from itertools import product
import json
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, CallCluster, PersonCallClusterMembership
from app.services import balance_duties as bd
from tests.test_balance_duties import (db, assign, edit_rules, leave, make_slot,
    make_unit, member, setup_month)  # noqa: F401
from tests.test_balance_hour_refinement import independently_safe
from tests.test_duty_rounds_rule import rules_for


def independent_quality(holders, kinds, eligible):
    counts = Counter(zip(holders, kinds))
    missing = sum(counts[p, kind] == 0 for p, types in eligible.items() for kind in types)
    worst = max((max(counts[p, kind] for p in eligible if kind in eligible[p])
                 - min(counts[p, kind] for p in eligible if kind in eligible[p])
                 for kind in set(kinds)), default=0)
    excesses = []
    for person, types in eligible.items():
        low = min((counts[person, kind] for kind in types), default=0)
        excesses.append(sum(max(0, counts[person, kind] - low - 1) for kind in types))
    # Every tiny-case excess is below the service's piecewise-linear tail.
    return worst, missing, sum(value * value for value in excesses), sum(bool(v) for v in excesses)


@pytest.mark.parametrize('case', ['three_types', 'scarce_type', 'dated_leave', 'protected', 'partial_posting', 'three_person_cycle'])
@pytest.mark.parametrize('search', ['normal', 'neighbourhood'])
def test_whole_month_matches_exhaustive_safe_small_oracle(db, case, search, monkeypatch):
    kinds = list('AAABBC' if case == 'scarce_type' else 'AABBCC')
    keys = {kind: 'ORACLE_' + kind for kind in set(kinds)}
    edit_rules(db, rules_for([(key, 8, 8) for key in keys.values()]))
    unit = make_unit(db, 'SMALL_EXACT_' + case)
    people = [member(db, f'Oracle anonymous {index}', unit, level='2ND_CALL',
                     starts_on=date(2026, 5, 8) if case == 'partial_posting' and index == 2
                     else date(2026, 3, 1)) for index in range(3)]
    setup_month(db, [unit])
    type_domains = {'A': {0, 2}, 'B': {0, 1}, 'C': {1, 2}}
    if case == 'three_person_cycle':
        # No bilateral cross-type swap is eligible. The fair witness requires
        # A:0->2, C:2->1, B:1->0 as a three-person cycle.
        for kind in sorted(keys):
            group = CallCluster(key='oracle_' + kind, name='Anonymous cycle ' + kind,
                                call_level='2ND_CALL', active=True)
            db.add(group)
            db.flush()
            for index in type_domains[kind]:
                db.add(PersonCallClusterMembership(person=people[index], cluster=group,
                    effective_from=date(2026, 5, 1)))
        db.commit()
        edit_rules(db, lambda rules: [setattr(rules.duty_rules_by_key[key],
            'allowed_cluster_keys', ['oracle_' + kind]) for kind, key in keys.items()])
    days = [4, 6, 8, 11, 13, 15]  # weekdays; no overlap/rest ambiguity
    blocked = {(0, 4), (1, 5)} if case == 'dated_leave' else set()
    for person, index in blocked:
        leave(db, people[person], date(2026, 5, days[index]))
    rows = []
    initial = [0, 0, 1, 1, 2, 2]
    for index, (kind, day, holder) in enumerate(zip(kinds, days, initial)):
        rows.append(assign(db, make_slot(db, unit, date(2026, 5, day),
            level='2ND_CALL', duty_type=keys[kind], hours=8), people[holder],
            **({'source': 'manual_rota_board'} if case == 'protected' and index == 0 else {})))
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    domains = []
    for index, day in enumerate(days):
        domains.append([p for p in range(3) if (p, index) not in blocked
            and not (case == 'three_person_cycle' and p not in type_domains[kinds[index]])
            and not (case == 'partial_posting' and p == 2 and day < 8)
            and not (case == 'protected' and index == 0 and p != 0)])
    eligible = {p: {kinds[index] for index, domain in enumerate(domains) if p in domain}
                for p in range(3)}
    feasible = [holders for holders in product(*domains)
                if all(holders.count(person) == 2 for person in range(3))]
    assert feasible
    optimum = min(independent_quality(holders, kinds, eligible) for holders in feasible)
    # Run the complete pipeline, not only its final type-refinement step.
    with monkeypatch.context() as scoped:
        if search == 'neighbourhood':
            from app.services import allocation_duty_mix as mix
            original_refine = mix.refine_duty_mix
            def force_neighbourhood(state, **kwargs):
                return original_refine(state, **{**kwargs, 'full_model_options': 0})
            scoped.setattr(mix, 'refine_duty_mix', force_neighbourhood)
        plan, state = bd._plan(db, '2026-05')
    by_id = {person.id: index for index, person in enumerate(people)}
    final = tuple(by_id[state.rows[row.id]['person']] for row in rows)
    quality = independent_quality(final, kinds, eligible)
    assert final in feasible
    assert quality == optimum
    independently_safe(db, state, original)
    replay, replayed = bd._plan(db, '2026-05', reviewed_plan=json.loads(json.dumps(plan, default=str)))
    assert replay['plan_hash'] == plan['plan_hash']
    assert {aid: row['person'] for aid, row in replayed.rows.items()} == {
        aid: row['person'] for aid, row in state.rows.items()}
    output = Path(__file__).resolve().parents[2] / 'Debug' / f'monthwide-oracle-{case}-{search}.json'
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(dict(status='passed', case=case, search=search,
        enumerated_assignments=len(list(product(*domains))), safe_equal_count_assignments=len(feasible),
        saved_quality=independent_quality(initial, kinds, eligible), oracle_quality=optimum,
        candidate_quality=quality, independently_safe=True, exact_reviewed_replay=True,
        production_writes=0, identifiers_exported=False), indent=2), encoding='utf-8')
