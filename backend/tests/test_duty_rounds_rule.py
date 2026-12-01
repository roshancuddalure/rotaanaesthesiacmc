"""Duty-type rounds rule (approved 30 November 2026) through the real planner and Apply.

Within a person's eligible types a type repeats only when the others are done for
the round or impossible; totals and extra credits stay fixed; weekend, night,
holiday, 24-hour and hours balance may move only within the call-level bounds.
"""
from collections import Counter
from datetime import date
import random

import pytest
from sqlalchemy import select

from app.models import DutyAssignment
from app.services import allocation_duty_mix as mix
from app.services import balance_duties as bd
from app.services.allocation_duty_rounds import rounds_excess
from app.services.extra_duty_verify import check_month
from app.services.rota_rules import DutyRule
from tests.test_balance_duties import db as db, user as user  # noqa: F401
from tests.test_balance_duties import assign, edit_rules, make_slot, make_unit, member, relaxed, setup_month
from tests.test_balance_duty_mix import MONTH, mix as type_mix, run

SEARCH = [pytest.param({}, id='exact'), pytest.param({'full_model_options': 0}, id='neighbourhoods')]


def rules_for(kinds, policy='equal_counts'):
    def configure(rules):
        relaxed(rules)
        rules.fairness_rules.allocation_mode = policy
        for key, hours, start in kinds:
            end = (start + hours) % 24
            rules.duty_rules.append(DutyRule(key=key, label=key, group='rounds_audit', duration_hours=hours,
                start_time=f'{start:02d}:00', end_time=f'{end:02d}:00', is_24hr=hours == 24,
                allowed_call_levels=['2ND_CALL']))
    return configure


def bounds_hold(result):
    for level in result['level_bounds']:
        for metric in mix.METRICS:
            assert level[f'{metric}_gap_after'] <= level[f'{metric}_gap_bound']


@pytest.mark.parametrize('search', SEARCH)
@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
def test_different_length_types_now_exchange_and_hours_even_out(db, search, policy):
    # The previous phase exchanged only identical profiles, so 8h and 12h never met.
    edit_rules(db, rules_for([('R_SHORT', 8, 8), ('R_LONG', 12, 8)], policy))
    unit = make_unit(db, 'ROUNDS_LEN')
    a, b = member(db, 'Short only', unit, level='2ND_CALL'), member(db, 'Long only', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for person, kind, hours, days in ((a, 'R_SHORT', 8, (4, 6, 11, 13)), (b, 'R_LONG', 12, (5, 7, 12, 14))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=kind, hours=hours), person)
    db.commit()
    state, planner, result = run(db, **search)
    assert type_mix(state)[a.id] == type_mix(state)[b.id] == Counter({'R_SHORT': 2, 'R_LONG': 2})
    assert result['people_outside_rounds_before'] == 2 and result['people_outside_rounds_after'] == 0
    assert not result['profile_counts_preserved']  # hours moved, within the bound
    level = result['level_bounds'][0]
    assert level['minutes_gap_before'] == 16 * 60 and level['minutes_gap_after'] == 0
    bounds_hold(result)
    assert all('rounds' in move['reason'] for move in planner.moves)


@pytest.mark.parametrize('search', SEARCH)
def test_scarce_type_is_spread_one_each_and_exceptions_name_the_supply(db, search):
    edit_rules(db, rules_for([('R_RARE', 8, 8), ('R_COMMON', 8, 8)]))
    unit = make_unit(db, 'ROUNDS_RARE')
    people = [member(db, f'Rare {i}', unit, level='2ND_CALL') for i in range(4)]
    setup_month(db, [unit])
    # Both rare duties start with one person; there are only two for four people.
    days = iter(range(1, 29))
    for kind in ('R_RARE', 'R_RARE', 'R_COMMON', 'R_COMMON'):
        assign(db, make_slot(db, unit, date(2026, 5, next(days)), level='2ND_CALL', duty_type=kind, hours=8), people[0])
    for person in people[1:]:
        for _ in range(4):
            assign(db, make_slot(db, unit, date(2026, 5, next(days)), level='2ND_CALL',
                                 duty_type='R_COMMON', hours=8), person)
    db.commit()
    state, planner, result = run(db, **search)
    counts = type_mix(state)
    assert sorted(counts[p.id]['R_RARE'] for p in people) == [0, 0, 1, 1]
    rows = {row['person_id']: row for row in result['people']}
    # Two rare duties for four people: the rare type is used up, which the rule allows.
    for person in people:
        row = rows[str(person.id)]
        assert row['round_exception'] is None
        assert row['rounds_after'] and 'used up' in row['round_note']
        assert f"R_RARE: {counts[person.id]['R_RARE']} held" in row['round_note']
    assert result['people_outside_rounds_after'] == 4
    assert result['round_exceptions_after'] == 0 and result['supply_limited_after'] == 4


def test_a_blocked_fair_exchange_is_reported_as_an_exception_with_its_cause(db):
    edit_rules(db, rules_for([('R_SHORT', 8, 8), ('R_LONG', 12, 8), ('R_FIXED', 24, 8)]))
    unit = make_unit(db, 'ROUNDS_BLOCKED')
    a, b = member(db, 'Blocked A', unit, level='2ND_CALL'), member(db, 'Blocked B', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for day in (4, 6, 11, 13):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type='R_SHORT', hours=8), a)
        assign(db, make_slot(db, unit, date(2026, 5, day - 1), level='2ND_CALL', duty_type='R_FIXED', hours=24),
               b, source='manual_rota_board')
    for day in (16, 18, 20, 22):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type='R_LONG', hours=12), b)
    db.commit()
    _state, _planner, result = run(db)
    rows = {row['person_id']: row for row in result['people']}
    # B holds four R_SHORT-free months next to protected 24-hour duties: rest blocks it.
    assert rows[str(b.id)]['round_exception'] and 'blocked by rest' in rows[str(b.id)]['round_exception']
    assert any(d['duty_type'] == 'R_SHORT' and d['reason_code'] == 'fixed_rest_or_overlap'
               for d in rows[str(b.id)]['type_diagnostics'])
    assert result['round_exceptions_after'] >= 1


@pytest.mark.parametrize('search', SEARCH)
@pytest.mark.parametrize('seed', [5, 23, 61])
def test_random_mixed_lengths_weekends_and_nights_keep_totals_bounds_and_safety(db, search, seed):
    rng = random.Random(seed)
    kinds = [('RM_DAY', 8, 8), ('RM_LONG', 12, 8), ('RM_NIGHT', 12, 20), ('RM_24', 24, 8)]
    edit_rules(db, rules_for(kinds))
    unit = make_unit(db, f'ROUNDS_RANDOM_{seed}')
    people = [member(db, f'Random {seed} {i}', unit, level='2ND_CALL') for i in range(6)]
    setup_month(db, [unit])
    # Each person: one duty every five days on their own offset, of a random type
    # biased towards one favourite, so totals are equal and mixes are uneven.
    for index, person in enumerate(people):
        favourite = kinds[index % len(kinds)]
        for day in range(1 + index % 5, 29, 5):
            key, hours, start = favourite if rng.random() < .8 else rng.choice(kinds)
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=key,
                                 hours=hours, start_hour=start), person)
    db.commit()
    totals = Counter(row.person_id for row in db.scalars(select(DutyAssignment)))
    state, planner, result = run(db, **search)  # run() also checks independent safety
    assert Counter(row['person'] for row in state.rows.values()) == totals
    bounds_hold(result)
    assert result['rounds_after'] <= result['rounds_before']
    eligible = {row['person_id']: row['eligible_types'] for row in result['people']}
    counts = type_mix(state)
    assert result['rounds_after'] == sum(
        rounds_excess(counts[p.id], eligible[str(p.id)]) ** 2 for p in people)


def test_every_premature_repeat_counts_and_the_cp_sat_cost_is_exact():
    from ortools.sat.python import cp_model
    from app.services.allocation_duty_rounds import add_rounds_cost, rounds_cost
    kinds = 'ABCDEFGH'
    # Production pattern (1 December 2026): three types twice, four never.
    assert rounds_excess(dict(A=2, B=2, C=1, D=2), kinds) == 3
    assert rounds_excess(dict(A=2, B=2, C=1, D=1, E=1), kinds) == 2  # one repeat moved is progress
    assert rounds_excess(dict(A=1, B=1, C=1, D=1, E=1, F=1, G=1), kinds) == 0
    assert rounds_excess(dict(A=3, B=2, C=2), 'ABC') == 0 and rounds_excess(dict(A=9), 'A') == 0
    rng = random.Random(3)
    for _ in range(60):
        values = [rng.randint(0, 9) for _ in range(rng.randint(2, 5))]
        expected = rounds_cost(rounds_excess(dict(zip(kinds, values)), kinds[:len(values)]))
        for exact in (True, False):
            model = cp_model.CpModel()
            counts = [model.new_int_var(v, v, '') for v in values]
            cost = add_rounds_cost(model, counts, 9, exact=exact)
            if not exact:
                model.minimize(cost)
            solver = cp_model.CpSolver()
            assert solver.solve(model) == cp_model.OPTIMAL
            assert solver.value(cost) == expected, (values, exact)


@pytest.mark.parametrize('search', SEARCH)
def test_several_repeats_each_move_to_an_unheld_type(db, search):
    # Under a worst-gap score no single exchange helped, so the local search stopped here.
    kinds = [(f'R{i}', 8, 8) for i in range(1, 9)]
    edit_rules(db, rules_for(kinds))
    unit = make_unit(db, 'ROUNDS_REPEATS')
    a, b = member(db, 'Repeats A', unit, level='2ND_CALL'), member(db, 'Repeats B', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for person, types, first in ((a, ['R1', 'R1', 'R2', 'R2', 'R3', 'R3', 'R4'], 1),
                                 (b, ['R5', 'R5', 'R6', 'R6', 'R7', 'R7', 'R8'], 2)):
        for offset, kind in enumerate(types):
            assign(db, make_slot(db, unit, date(2026, 5, first + 4 * offset), level='2ND_CALL',
                                 duty_type=kind, hours=8), person)
    db.commit()
    state, _planner, result = run(db, **search)
    counts = type_mix(state)
    assert result['people_outside_rounds_before'] == 2 and result['rounds_before'] == 2 * 3 * 3
    assert result['people_outside_rounds_after'] == 0
    for person in (a, b):
        assert sum(counts[person.id].values()) == 7 and max(counts[person.id].values()) == 1


def test_reviewed_steps_replay_on_apply_and_a_changed_baseline_is_refused(db, user):
    # Equal lengths: the hours phase has nothing to do, so the rounds phase makes the exchanges.
    edit_rules(db, rules_for([('R_SHORT', 8, 8), ('R_LONG', 8, 8)]))
    unit = make_unit(db, 'ROUNDS_REPLAY')
    a, b = member(db, 'Replay A', unit, level='2ND_CALL'), member(db, 'Replay B', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for person, kind, hours, days in ((a, 'R_SHORT', 8, (4, 6, 11, 13)), (b, 'R_LONG', 8, (5, 7, 12, 14))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=kind, hours=hours), person)
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    proposal = bd.preview(db, MONTH, user)
    summary = proposal['summary']['duty_mix_refinement']
    assert summary['reviewed_steps'] and summary['baseline_fingerprint']
    tampered = {**proposal, 'summary': {**proposal['summary'], 'duty_mix_refinement': {
        **summary, 'baseline_fingerprint': '0' * 64}}}
    with pytest.raises(bd.BalanceError) as refused:
        bd.apply(db, MONTH, proposal['token'], proposal['plan_hash'], user, reviewed_plan=tampered)
    assert refused.value.code == 'stale_preview'
    assert {row.id: row.person_id for row in db.scalars(select(DutyAssignment))} == original
    applied = bd.apply(db, MONTH, proposal['token'], proposal['plan_hash'], user, reviewed_plan=proposal)
    assert check_month(db, MONTH)['ok']
    counts = Counter((row.person_id, row.duty_slot.duty_type) for row in db.scalars(select(DutyAssignment)))
    assert counts[a.id, 'R_SHORT'] == counts[a.id, 'R_LONG'] == 2
    bd.undo(db, applied['batch_id'], user)
    db.expire_all()
    assert {row.id: row.person_id for row in db.scalars(select(DutyAssignment))} == original


def test_rounds_never_trade_a_duty_into_a_rest_conflict_with_a_fixed_24_hour_duty(db):
    edit_rules(db, rules_for([('R_SHORT', 8, 8), ('R_LONG', 12, 8), ('R_FIXED', 24, 8)]))
    unit = make_unit(db, 'ROUNDS_REST')
    a, b = member(db, 'Rest A', unit, level='2ND_CALL'), member(db, 'Rest B', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for day in (4, 6, 11, 13):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type='R_SHORT', hours=8), a)
        # B has a protected 24-hour duty the day before each of A's duties.
        assign(db, make_slot(db, unit, date(2026, 5, day - 1), level='2ND_CALL', duty_type='R_FIXED', hours=24),
               b, source='manual_rota_board')
    for day in (16, 18, 20, 22):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type='R_LONG', hours=12), b)
    db.commit()
    state, planner, result = run(db)
    assert type_mix(state)[b.id]['R_SHORT'] == 0
    # Other safe transfers may improve the original 4-versus-8 total imbalance.
    assert result['total_count_fairness_preserved']
    for aid, row in state.rows.items():
        if not row['movable']:
            assert row['person'] == db.get(DutyAssignment, aid).person_id
