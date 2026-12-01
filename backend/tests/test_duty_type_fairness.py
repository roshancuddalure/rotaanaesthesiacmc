"""Approved duty-type audit regressions, checked through real policy and transfer paths."""
from collections import Counter
from datetime import date

import pytest
from ortools.sat.python import cp_model
from sqlalchemy import select

from app.models import CallCluster, PersonCallClusterMembership, DutyAssignment
from app.services import allocation_duty_mix as mix, balance_duties as bd
from app.services.allocation_duty_rounds import (
    greedy_penalty, type_fairness_vector, add_type_fairness_terms,
)
from app.services.duty_type_opportunities import structural_types
from app.services.duty_count_fairness import count_fairness, count_fairness_preserved
from app.services.rota_candidates import candidate_context
from app.services.allocation_objective_model import build_objectives
from tests.test_balance_duties import db, user, edit_rules, make_unit, member, setup_month, assign, make_slot, leave  # noqa:F401
from tests.test_balance_hour_refinement import independently_safe
from tests.test_duty_rounds_rule import rules_for


def test_never_received_eligible_type_increases_repeat_penalty():
    assert greedy_penalty({'A': 3, 'B': 0}, 'A', {'A', 'B'}) > greedy_penalty(
        {'A': 3, 'B': 1}, 'A', {'A', 'B'})
    assert greedy_penalty({'A': 3, 'B': 0}, 'A', {'A'}) == 9000
    assert greedy_penalty({'A': 3, 'INELIGIBLE': 90}, 'A', {'A'}) == 9000
    assert greedy_penalty({'A': 3}, 'B', {'A', 'B'}) == 0


@pytest.mark.parametrize('values', [((0, 3), (3, 0)), ((1, 2), (2, 1)), ((0, 0), (1, 1)), ((2, 2), (0, 1))])
@pytest.mark.parametrize('different_levels', [False, True])
def test_model_and_independent_type_metrics_agree(values, different_levels):
    model = cp_model.CpModel()
    counts = {}
    actual = {}
    for person, row in enumerate(values):
        for kind, value in zip(('A', 'B'), row):
            variable = model.new_int_var(0, 6, '')
            model.add(variable == value)
            counts[person, kind] = variable
            actual[person, kind] = value
    eligible = {0: {'A', 'B'}, 1: {'A', 'B'}}
    cohorts = {0: '2ND', 1: '3RD' if different_levels else '2ND'}
    targets = {(0, 'A'): .75, (0, 'B'): 1.25, (1, 'A'): 1.25, (1, 'B'): .75}
    terms = add_type_fairness_terms(model, counts, eligible, 6, targets=targets, cohorts=cohorts)
    solver = cp_model.CpSolver()
    assert solver.solve(model) == cp_model.OPTIMAL
    assert tuple(solver.value(expression) for _, expression in terms) == type_fairness_vector(
        actual, eligible, targets=targets, cohorts=cohorts)[:3]


def test_fewer_large_repeats_cannot_hide_more_missing_first_turns():
    eligible = {p: {'A', 'B'} for p in range(3)}
    before = {(0, 'A'): 4, (0, 'B'): 0, (1, 'A'): 1, (1, 'B'): 1, (2, 'A'): 1, (2, 'B'): 1}
    after = {(0, 'A'): 2, (0, 'B'): 2, (1, 'A'): 2, (1, 'B'): 0, (2, 'A'): 2, (2, 'B'): 0}
    a, b = type_fairness_vector(before, eligible), type_fairness_vector(after, eligible)
    assert b[3] < a[3]  # old aggregate repeat score looks better
    assert b > a  # approved first-turn and person-level priorities reject the tradeoff


def test_count_permutation_respects_selected_personal_availability_targets():
    groups = {'2ND': ['a', 'b']}
    before, flipped = {'a': 3, 'b': 2}, {'a': 2, 'b': 3}
    equal = {'a': 2.5, 'b': 2.5}
    assert count_fairness_preserved(flipped, count_fairness(before, groups, equal), groups, equal)
    availability = {'a': 3.2, 'b': 1.8}
    assert not count_fairness_preserved(flipped, count_fairness(before, groups, availability), groups, availability)


def test_opportunities_include_zero_types_but_exclude_leave_and_other_call_levels(db):
    edit_rules(db, rules_for([('T_A', 8, 8), ('T_B', 8, 8), ('T_C', 8, 8)]))
    unit = make_unit(db, 'TYPE_OPPORTUNITIES')
    person = member(db, 'Opportunity member', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for key, day in [('T_A', 4), ('T_B', 5), ('T_C', 6)]:
        make_slot(db, unit, date(2026, 5, day), level='3RD_CALL' if key == 'T_C' else '2ND_CALL', duty_type=key, hours=8)
    leave(db, person, date(2026, 5, 5))
    edit_rules(db, lambda r: setattr(r.duty_rules_by_key['T_C'], 'allowed_call_levels', ['3RD_CALL']))
    db.commit()
    context = candidate_context(db, '2026-05')
    assert structural_types(context.duty_type_context, person.id) == {'T_A'}


def test_generation_model_keeps_zero_types_outside_its_variable_subset(db):
    edit_rules(db, rules_for([('G_A', 8, 8), ('G_B', 8, 8)]))
    unit = make_unit(db, 'GEN_TYPE_UNIVERSE')
    a, b = [member(db, name, unit, level='2ND_CALL') for name in ('Gen A', 'Gen B')]
    setup_month(db, [unit])
    empty = make_slot(db, unit, date(2026, 5, 4), level='2ND_CALL', duty_type='G_A', hours=8)
    assign(db, make_slot(db, unit, date(2026, 5, 6), level='2ND_CALL', duty_type='G_B', hours=8), b)
    db.commit()
    context = candidate_context(db, '2026-05')
    context.fairness_member_levels = {a.id: '2ND_CALL', b.id: '2ND_CALL'}
    model = cp_model.CpModel()
    sid = str(empty.id)
    variables = {(sid, str(p.id)): model.new_bool_var('') for p in (a, b)}
    for (_, person), variable in variables.items():
        model.add(variable == int(person == str(a.id)))
    candidates = {sid: {str(p.id): {'score_parts': {}} for p in (a, b)}}
    terms = build_objectives(model, variables, candidates, {sid: empty}, context,
        targets={'2ND_CALL': 1}, mandatory=sum(variables.values()), coverage=sum(variables.values()),
        mode='balanced', originals={}, preferences={}, weights={'burden': 1, 'history': 1, 'spacing': 1},
        holiday_dates=set(), incompatible=lambda *_: False)
    solver = cp_model.CpSolver()
    assert solver.solve(model) == cp_model.OPTIMAL
    first_turns = dict(terms.tiers)['type_first_turns']
    assert solver.value(first_turns) == 2  # each person is missing one of the two monthly types
    assert [solver.value(value) for _, value in terms.tiers] == terms.quality({sid: str(a.id)})


@pytest.mark.parametrize('search', [{}, {'full_model_options': 0}])
@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
def test_joint_count_mix_repair_preserves_fairness_and_passes_independent_safety(db, search, policy):
    edit_rules(db, rules_for([('J_A', 8, 8), ('J_B', 8, 8)], policy))
    unit = make_unit(db, 'JOINT_TYPE_AUDIT')
    a, b = [member(db, name, unit, level='2ND_CALL') for name in ('Joint A', 'Joint B')]
    setup_month(db, [unit])
    group = CallCluster(key='joint_a', name='Dated A', call_level='2ND_CALL', active=True)
    db.add(group)
    db.flush()
    for person, first in ((a, 1), (b, 8)):
        db.add(PersonCallClusterMembership(person=person, cluster=group, effective_from=date(2026, 5, first)))
    db.commit()
    edit_rules(db, lambda r: setattr(r.duty_rules_by_key['J_A'], 'allowed_cluster_keys', ['joint_a']))
    for person, kind, days in ((a, 'J_A', (4, 6, 8)), (b, 'J_B', (4, 6))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=kind, hours=8), person)
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, '2026-05')
    result = mix.refine_duty_mix(state, **search)
    counts = Counter((row['person'], row['slot'].duty_type) for row in state.rows.values())
    assert counts[b.id, 'J_A'] == 1
    assert sorted(state.duties.values()) == [2, 3]
    assert result['total_count_fairness_preserved']
    independently_safe(db, state, original)


@pytest.mark.parametrize('search', [{}, {'full_model_options': 0}])
@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
def test_first_turn_repair_is_searched_even_without_personal_premature_repeats(db, search, policy):
    edit_rules(db, rules_for([('F_A', 8, 8), ('F_B', 8, 8)], policy))
    unit = make_unit(db, 'FIRST_TURN_ONLY')
    a, b = [member(db, name, unit, level='2ND_CALL') for name in ('First A', 'First B')]
    setup_month(db, [unit])
    group = CallCluster(key='first_a', name='A eligible only', call_level='2ND_CALL', active=True)
    db.add(group)
    db.flush()
    db.add(PersonCallClusterMembership(person=a, cluster=group, effective_from=date(2026, 5, 1)))
    db.commit()
    edit_rules(db, lambda r: setattr(r.duty_rules_by_key['F_A'], 'allowed_cluster_keys', ['first_a']))
    assign(db, make_slot(db, unit, date(2026, 5, 4), level='2ND_CALL', duty_type='F_A', hours=8), a)
    for day in (6, 8):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type='F_B', hours=8), b)
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, '2026-05')
    result = mix.refine_duty_mix(state, **search)
    assert result['first_turn_misses_before'] == 1
    assert result['first_turn_misses_after'] == 0
    assert sorted(state.duties.values()) == [1, 2]
    independently_safe(db, state, original)


@pytest.mark.parametrize('seed', range(5))
def test_incremental_trial_scores_match_independent_full_recomputation(seed):
    import random
    from app.services.duty_type_search_score import DutyTypeSearchScore
    rng = random.Random(seed)
    eligible = {p: set(rng.sample(['A', 'B', 'C', 'D'], rng.randint(1, 4))) for p in range(12)}
    cohorts = {p: str(p % 3) for p in eligible}
    targets = {(p, k): rng.random() * 5 for p, kinds in eligible.items() for k in kinds}
    counts = Counter({(p, k): rng.randint(0, 6) for p, kinds in eligible.items() for k in kinds})
    score = DutyTypeSearchScore(counts, eligible, cohorts, targets)
    def independent():
        first, gap, outside, repeats = type_fairness_vector(counts, eligible, cohorts=cohorts)
        shares = sum((counts[p, k] * 100 - round(targets[p, k] * 100)) ** 2
                     for p, kinds in eligible.items() for k in kinds)
        return gap, first, repeats, outside, shares
    assert score.value == independent()
    for _ in range(150):
        people = set(rng.sample(list(eligible), rng.randint(1, 4)))
        old = counts.copy()
        for p in people:
            kind = rng.choice(sorted(eligible[p]))
            counts[p, kind] = rng.randint(0, 6)
        trial = score.trial(counts, people)
        assert trial[0] == independent()
        if rng.random() < .5:
            score.accept(trial)
        else:
            counts = old
        assert score.value == independent()


@pytest.mark.parametrize('path', ['generation_candidates', 'extra_duty'])
def test_real_greedy_paths_penalize_repeat_when_an_eligible_monthly_type_is_unheld(db, path):
    from app.services.rota_candidates import slot_candidates
    from app.services import extra_duty
    from tests.test_extra_duty import decision_for
    edit_rules(db, rules_for([('P_A', 8, 8), ('P_B', 8, 8)]))
    unit = make_unit(db, 'GREEDY_TYPE_UNIVERSE')
    person = member(db, 'Greedy type member', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for day in (4, 6, 8):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type='P_A', hours=8), person)
    repeat = make_slot(db, unit, date(2026, 5, 12), level='2ND_CALL', duty_type='P_A', hours=8)
    make_slot(db, unit, date(2026, 5, 14), level='2ND_CALL', duty_type='P_B', hours=8)
    db.commit()
    if path == 'generation_candidates':
        result = slot_candidates(db, repeat.id)
        row = next(row for row in result['candidates'] if row['person_id'] == str(person.id))
        assert row['counts']['duty_rounds'] == 90000
    else:
        result = extra_duty.plan_extra_duties(db, '2026-05')
        row = decision_for(result, repeat)
        assert row['person_id'] == str(person.id)
        assert row['justice']['duty_rounds'] == 90000


@pytest.mark.parametrize('targets', [(2, 2, 2), (2.5, 2, 1.5), (3.25, 1.75, 1)])
def test_count_model_bounds_match_independent_policy_oracle_for_every_small_partition(targets):
    from itertools import product
    from app.services.duty_count_fairness import add_count_fairness_bounds
    groups = {'2ND': [0, 1, 2]}
    shares = dict(enumerate(targets))
    original = {0: 3, 1: 2, 2: 1}
    baseline = count_fairness(original, groups, shares)
    template = cp_model.CpModel()
    totals = {p: template.new_int_var(0, 6, '') for p in shares}
    add_count_fairness_bounds(template, totals, original, groups, shares, 6)
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    checked = 0
    for partition in product(range(7), repeat=3):
        if sum(partition) != 6:
            continue
        model = template.clone()
        for p, count in enumerate(partition):
            model.add(model.get_int_var_from_proto_index(totals[p].index) == count)
        feasible = solver.solve(model) in (cp_model.OPTIMAL, cp_model.FEASIBLE)
        assert feasible == count_fairness_preserved(dict(enumerate(partition)), baseline, groups, shares)
        checked += 1
    assert checked == 28



def test_joint_count_mix_review_apply_and_undo_reconcile_exactly(db, user):
    edit_rules(db, rules_for([('U_A', 8, 8), ('U_B', 8, 8)]))
    unit = make_unit(db, 'JOINT_REPLAY_UNDO')
    a, b = [member(db, name, unit, level='2ND_CALL') for name in ('Undo A', 'Undo B')]
    setup_month(db, [unit])
    group = CallCluster(key='undo_a', name='Dated A', call_level='2ND_CALL', active=True)
    db.add(group)
    db.flush()
    for person, first in ((a, 1), (b, 8)):
        db.add(PersonCallClusterMembership(person=person, cluster=group, effective_from=date(2026, 5, first)))
    db.commit()
    edit_rules(db, lambda r: setattr(r.duty_rules_by_key['U_A'], 'allowed_cluster_keys', ['undo_a']))
    for person, kind, days in ((a, 'U_A', (4, 6, 8)), (b, 'U_B', (4, 6))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=kind, hours=8), person)
    db.commit()
    def snapshot():
        db.expire_all()
        return {row.id: (row.person_id, row.source, row.override_reason, row.status)
                for row in db.scalars(select(DutyAssignment))}
    original = snapshot()
    preview = bd.preview(db, '2026-05', user)
    assert snapshot() == original
    summary = preview['summary']['duty_mix_refinement']
    assert summary['total_count_fairness_preserved']
    assert not summary['duty_counts_preserved']
    applied = bd.apply(db, '2026-05', preview['token'], preview['plan_hash'], user)
    assert applied['plan_hash'] == preview['plan_hash']
    assert Counter(row.person_id for row in db.scalars(select(DutyAssignment))) == {a.id: 2, b.id: 3}
    from app.services.extra_duty_verify import check_month
    assert check_month(db, '2026-05')['ok']
    bd.undo(db, __import__('uuid').UUID(applied['batch_id']), user)
    assert snapshot() == original
    assert check_month(db, '2026-05')['ok']



def test_local_inspection_cap_reserves_a_constraint_solver_turn(db):
    edit_rules(db, rules_for([('B_RARE', 8, 8), ('B_COMMON', 8, 8)]))
    unit = make_unit(db, 'RESERVED_INSPECTIONS')
    people = [member(db, f'Budget {i}', unit, level='2ND_CALL') for i in range(4)]
    setup_month(db, [unit])
    for i, person in enumerate(people):
        for offset in range(4):
            kind = 'B_RARE' if i == 0 and offset < 2 else 'B_COMMON'
            assign(db, make_slot(db, unit, date(2026, 5, 1 + i * 4 + offset),
                                level='2ND_CALL', duty_type=kind, hours=8), person)
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, '2026-05')
    result = mix.refine_duty_mix(state, full_model_options=0, max_inspections=80,
                                 neighbourhood_budget_seconds=5, max_neighbourhoods=1)
    assert result['neighbourhoods'] == 1
    assert result['solver'][-1]['inspections'] <= 80  # final polishing may consume the remaining allowance
    independently_safe(db, state, original)



def test_peer_type_concentration_repairs_even_when_both_personal_rounds_are_satisfied(db):
    edit_rules(db, rules_for([('V_A', 8, 8), ('V_B', 8, 8)]))
    unit = make_unit(db, 'PEER_AXIS')
    a, b = [member(db, name, unit, level='2ND_CALL') for name in ('Peer A', 'Peer B')]
    setup_month(db, [unit])
    for person, kind, days in ((a, 'V_A', (2, 4, 6)), (a, 'V_B', (8, 10)),
                               (b, 'V_A', (12,)), (b, 'V_B', (14, 16))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=kind, hours=8), person)
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, '2026-05')
    result = mix.refine_duty_mix(state, full_model_options=0)
    assert result['people_outside_rounds_before'] == 0
    assert result['worst_type_disparity_before'] == 2
    assert result['worst_type_disparity_after'] == 0
    assert sorted(state.duties.values()) == [4, 4]
    independently_safe(db, state, original)


@pytest.mark.parametrize('search', [{}, {'full_model_options': 0}])
def test_peer_gap_priority_cannot_create_more_missing_first_turns(db, search):
    edit_rules(db, rules_for([('Z_A', 8, 8), ('Z_B', 8, 8)]))
    unit = make_unit(db, 'ZERO_GUARD')
    people = [member(db, f'Zero guard {i}', unit, level='2ND_CALL') for i in range(3)]
    setup_month(db, [unit])
    layout = [(people[0], 'Z_A')] * 4 + [(people[1], 'Z_A'), (people[1], 'Z_B'),
                                       (people[2], 'Z_A'), (people[2], 'Z_B')]
    for i, (person, kind) in enumerate(layout):
        assign(db, make_slot(db, unit, date(2026, 5, 2 + i * 2),
                            level='2ND_CALL', duty_type=kind, hours=8), person)
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, '2026-05')
    result = mix.refine_duty_mix(state, **search)
    assert result['first_turn_misses_before'] == 1
    assert result['first_turn_misses_after'] <= 1
    assert result['worst_type_disparity_after'] <= result['worst_type_disparity_before']
    assert result['total_count_fairness_preserved']
    independently_safe(db, state, original)



def test_safe_but_worse_bounded_solver_result_cannot_replace_validated_incumbent(db, monkeypatch):
    edit_rules(db, rules_for([('I_RARE', 8, 8), ('I_COMMON', 8, 8)]))
    unit = make_unit(db, 'INCUMBENT_GUARD')
    people = [member(db, f'Incumbent {i}', unit, level='2ND_CALL') for i in range(4)]
    setup_month(db, [unit])
    for i, person in enumerate(people):
        for offset in range(4):
            kind = 'I_RARE' if i == 0 and offset < 2 else 'I_COMMON'
            assign(db, make_slot(db, unit, date(2026, 5, 1 + i * 4 + offset),
                                level='2ND_CALL', duty_type=kind, hours=8), person)
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, '2026-05')
    person_order = sorted((p.id for p in people), key=str)
    row_order = sorted(state.rows, key=str)
    original_solve = cp_model.CpSolver.solve
    forced = []
    def return_old_safe_layout(solver, model, *args, **kwargs):
        if model.proto.objective.vars:
            variables = {variable.name: index for index, variable in enumerate(model.proto.variables)}
            assert all(f'x{i}' in variables for i in range(len(row_order) * len(person_order)))
            for index, aid in enumerate(row_order):
                for j, person in enumerate(person_order):
                    variable = model.get_bool_var_from_proto_index(variables[f'x{index * 4 + j}'])
                    model.add(variable == int(original[aid] == person))
            forced.append(True)
        return original_solve(solver, model, *args, **kwargs)
    monkeypatch.setattr(cp_model.CpSolver, 'solve', return_old_safe_layout)
    result = mix.refine_duty_mix(state, full_model_options=0,
                                 max_neighbourhoods=1, neighbourhood_budget_seconds=5)
    assert forced  # the bad solver incumbent was actually exercised
    assert result['refusals'].get('no_objective_improvement', 0) > 0
    assert result['first_turn_misses_after'] == 2
    assert result['worst_type_disparity_after'] == 1
    independently_safe(db, state, original)
