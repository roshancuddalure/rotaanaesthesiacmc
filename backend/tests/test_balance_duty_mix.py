"""Duty-type variety through the real clinical planner, review/apply and exact undo."""
from collections import Counter, defaultdict
from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import (CallCluster, DutyAssignment, Person, PersonCallClusterMembership)
from app.services import balance_duties as bd
from app.services.extra_duty_verify import check_month
from app.services.rota_rules import DutyRule
from tests.test_balance_duties import db as db, user as user  # noqa: F401
from tests.test_balance_duties import assign, edit_rules, leave, make_slot, make_unit, member, relaxed, setup_month
from tests.test_balance_hour_refinement import independently_safe

MONTH = '2026-05'
TYPES = ('MIX_CART', 'MIX_CAESAR', 'MIX_OTHER')


def world(db, policy='equal_counts', *, protected=False, hours=8):
    def configure(rules):
        relaxed(rules)
        rules.fairness_rules.allocation_mode = policy
        for key in TYPES:
            rules.duty_rules.append(DutyRule(key=key, label=key, group='mix_audit',
                duration_hours=hours, start_time='08:00',
                end_time='08:00' if hours == 24 else '16:00', is_24hr=hours == 24,
                allowed_call_levels=['2ND_CALL']))
    edit_rules(db, configure)
    unit = make_unit(db, 'MIX_TEST')
    a, b = [member(db, name, unit, level='2ND_CALL') for name in ('Cart-heavy', 'Caesar-heavy')]
    setup_month(db, [unit])
    first, second = ((4, 6, 11, 13), (5, 7, 12, 14)) if hours == 8 else ((4, 11, 18, 25), (7, 14, 21, 28))
    for person, key, days in ((a, TYPES[0], first), (b, TYPES[1], second)):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL',
                duty_type=key, hours=hours), person,
                **({'source': 'manual_rota_board'} if protected and person == a else {}))
    db.commit()
    return unit, a, b


def mix(state):
    result = defaultdict(Counter)
    for row in state.rows.values():
        result[row['person']][row['slot'].duty_type] += 1
    return result


def run(db, **kwargs):
    from app.services.allocation_duty_mix import refine_duty_mix
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, MONTH)
    planner = bd._Planner(state, bd.MAX_WORK)
    counts, credits = dict(state.duties), dict(state.extra_count)
    covered = {aid: row['slot'].id for aid, row in state.rows.items()}
    result = refine_duty_mix(state, planner=planner, **kwargs)
    # Joint count/mix repairs may change personal totals while preserving or
    # improving every level's achieved count-fairness measures.
    for members in state.members_by_level.values():
        before = [counts.get(p, 0) - state.share.get(p, 0) for p in members]
        after = [state.duties.get(p, 0) - state.share.get(p, 0) for p in members]
        if members:
            assert sum(state.duties.get(p, 0) for p in members) == sum(counts.get(p, 0) for p in members)
            assert max(after) - min(after) <= max(before) - min(before) + 1e-6
            assert max(map(abs, after)) <= max(map(abs, before)) + 1e-6
            assert sum(v*v for v in after) <= sum(v*v for v in before) + 1e-6
    assert dict(state.extra_count) == credits
    assert {aid: row['slot'].id for aid, row in state.rows.items()} == covered
    independently_safe(db, state, original)
    return state, planner, result


@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
def test_equal_totals_receive_real_duty_variety_without_changing_totals(db, policy):
    _unit, a, b = world(db, policy)
    state, planner, result = run(db)
    assert result['swaps'] >= 1
    assert mix(state)[a.id] == mix(state)[b.id] == Counter({TYPES[0]: 2, TYPES[1]: 2})
    assert planner.moves
    assert len({m['assignment_id'] for m in planner.moves}) == len(planner.moves)


@pytest.mark.parametrize('blocked', ['manual', 'confirmed', 'leave', 'group', 'budget', 'inspections'])
def test_no_safe_alternative_never_forces_a_mix_exchange(db, blocked):
    _unit, a, b = world(db, protected=blocked == 'manual')
    if blocked == 'confirmed':
        for row in db.scalars(select(DutyAssignment).where(DutyAssignment.person_id == a.id)):
            row.status = 'confirmed'
    if blocked == 'leave':
        for day in (4, 6, 11, 13):
            leave(db, b, date(2026, 5, day))
    if blocked == 'group':
        group = CallCluster(key='mix_only_a', name='Mix A only', call_level='2ND_CALL', active=True)
        db.add(group)
        db.flush()
        db.add(PersonCallClusterMembership(person=a, cluster=group, effective_from=date(2026, 1, 1)))
        db.commit()
        edit_rules(db, lambda rules: setattr(rules.duty_rules_by_key[TYPES[0]], 'allowed_cluster_keys', ['mix_only_a']))
    db.commit()
    kwargs = {'max_trials': 0} if blocked == 'budget' else {'max_inspections': 0} if blocked == 'inspections' else {}
    state, planner, result = run(db, **kwargs)
    assert result['swaps'] == 0
    assert not planner.moves
    assert mix(state)[a.id] == Counter({TYPES[0]: 4})
    assert mix(state)[b.id] == Counter({TYPES[1]: 4})


def test_rest_after_24_hours_blocks_otherwise_eligible_variety_swap(db):
    unit, a, b = world(db, hours=24)
    # Each possible incoming CART is immediately after a protected 24-hour duty.
    for day in (3, 10, 17, 24):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL',
            duty_type=TYPES[2], hours=24), b, source='manual_rota_board')
    db.commit()
    state, planner, result = run(db)
    assert not any(move['to_person_id'] == str(b.id) and move['duty_type'] == TYPES[0]
                   for move in planner.moves)
    assert result['total_count_fairness_preserved']
    assert mix(state)[a.id][TYPES[0]] == 4


def test_ineligible_call_out_of_scope_and_unposted_people_never_receive_mix_rows(db):
    unit, a, b = world(db)
    third = member(db, 'Third call excluded', unit, level='3RD_CALL')
    outside = make_unit(db, 'MIX_OUTSIDE')
    excluded = member(db, 'Outside scope excluded', outside, level='2ND_CALL')
    unposted = Person(id=uuid4(), canonical_name='No posting excluded', call_level='2ND_CALL', active_status='active')
    db.add(unposted)
    db.commit()
    state, planner, result = run(db)
    assert result['swaps'] >= 1
    forbidden = {third.id, excluded.id, unposted.id}
    assert not any(row['person'] in forbidden for row in state.rows.values())
    assert all(move['to_person_id'] in {str(a.id), str(b.id)} for move in planner.moves)


@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
def test_real_mix_preview_apply_independent_verification_and_exact_undo(db, user, policy):
    world(db, policy)
    original = {row.id: (row.person_id, row.source, row.duty_slot.unit_id)
                for row in db.scalars(select(DutyAssignment))}
    proposal = bd.preview(db, MONTH, user)
    assert proposal['summary']['duty_mix_refinement']['swaps'] >= 1
    assert {row.id: (row.person_id, row.source, row.duty_slot.unit_id)
            for row in db.scalars(select(DutyAssignment))} == original
    applied = bd.apply(db, MONTH, proposal['token'], proposal['plan_hash'], user)
    checked = check_month(db, MONTH)
    assert checked['ok'] and checked['checked'] == len(original)
    totals = Counter(row.person_id for row in db.scalars(select(DutyAssignment)))
    assert sorted(totals.values()) == [4, 4]
    assert bd.undo(db, applied['batch_id'], user, dry_run=True)['conflicts'] == []
    bd.undo(db, applied['batch_id'], user)
    db.expire_all()
    assert {row.id: (row.person_id, row.source, row.duty_slot.unit_id)
            for row in db.scalars(select(DutyAssignment))} == original

@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
def test_initial_member_proposal_also_refines_mix_without_database_writes(db, policy):
    from app.services.allocation_proposal_fairness import refine_member_proposal
    from app.services.rota_candidates import candidate_context
    world(db, policy)
    decisions, slots = [], {}
    for row in list(db.scalars(select(DutyAssignment))):
        slot = row.duty_slot
        slots[str(slot.id)] = slot
        decisions.append(dict(slot_id=str(slot.id), person_id=str(row.person_id),
            person_name='', action='proposed', reason='', is_24hr=False,
            weekend=False, score=0, score_parts={}))
        db.delete(row)
    db.commit()
    revised, summary = refine_member_proposal(db, candidate_context(db, MONTH), slots, decisions)
    assert summary['duty_mix_refinement']['swaps'] >= 1
    counts = defaultdict(Counter)
    for decision in revised:
        counts[decision['person_id']][slots[decision['slot_id']].duty_type] += 1
    assert list(counts.values()) == [Counter({TYPES[0]: 2, TYPES[1]: 2})] * 2
    assert db.scalar(select(DutyAssignment)) is None
    assert not db.new and not db.dirty and not db.deleted


def test_atomic_autofill_refines_mix_and_protects_older_saved_row(db):
    from app.services.allocation_proposal_fairness import refine_atomic_auto_fill
    _unit, a, b = world(db)
    assignments = list(db.scalars(select(DutyAssignment)))
    protected = next(row for row in assignments if row.person_id == a.id)
    allowed = [row.id for row in assignments if row.id != protected.id]
    summary, changes = refine_atomic_auto_fill(db, MONTH, allowed)
    assert summary['duty_mix_refinement']['swaps'] >= 1
    assert protected.person_id == a.id and protected.id not in changes
    counts = defaultdict(Counter)
    for row in db.scalars(select(DutyAssignment)):
        counts[row.person_id][row.duty_slot.duty_type] += 1
    assert counts[a.id] == counts[b.id] == Counter({TYPES[0]: 2, TYPES[1]: 2})
    assert check_month(db, MONTH)['ok']


def cycle_world(db):
    def configure(rules):
        relaxed(rules)
        rules.fairness_rules.allocation_mode = 'equal_counts'
        for key in TYPES:
            rules.duty_rules.append(DutyRule(key=key, label=key, group='mix_cycle',
                duration_hours=8, end_time='16:00', allowed_call_levels=['2ND_CALL'],
                allowed_cluster_keys=[key.lower()]))
    edit_rules(db, configure)
    unit = make_unit(db, 'MIX_CYCLE')
    a, b, c = [member(db, name, unit, level='2ND_CALL') for name in ('Cycle A', 'Cycle B', 'Cycle C')]
    setup_month(db, [unit])
    # X: A/C, Y: A/B, Z: B/C. A can give X to C, C gives Z to B,
    # and B gives Y to A, but no two recipients can exchange validly.
    for key, eligible in zip(TYPES, ((a, c), (a, b), (b, c))):
        group = CallCluster(key=key.lower(), name=key, call_level='2ND_CALL', active=True)
        db.add(group)
        db.flush()
        for person in eligible:
            db.add(PersonCallClusterMembership(person=person, cluster=group, effective_from=date(2026, 1, 1)))
    for person, key, days in zip((a, b, c), TYPES, ((4, 5, 6, 7, 11, 12), (13, 14, 18, 19, 20, 21), (22, 25, 26, 27, 28, 29))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=key, hours=8), person)
    db.commit()
    return a, b, c


def test_three_person_chain_improves_variety_when_every_pair_swap_is_ineligible(db):
    a, b, c = cycle_world(db)
    state, planner, result = run(db)
    assert planner.moves
    counts = mix(state)
    assert counts[a.id] == Counter({TYPES[0]: 3, TYPES[1]: 3})
    assert counts[b.id] == Counter({TYPES[1]: 3, TYPES[2]: 3})
    assert counts[c.id] == Counter({TYPES[2]: 3, TYPES[0]: 3})

@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
@pytest.mark.parametrize('seed', [3, 17, 41])
@pytest.mark.parametrize('type_count', [2, 3, 4])
def test_seeded_simulation_approaches_integer_type_shares_with_same_day_conflicts(db, policy, seed, type_count):
    import random
    kinds_available = tuple(f'MIX_SIM_{i}' for i in range(type_count))
    def configure(rules):
        relaxed(rules)
        rules.fairness_rules.allocation_mode = policy
        for key in kinds_available:
            rules.duty_rules.append(DutyRule(key=key, label=key, group='mix_simulation',
                duration_hours=8, end_time='16:00', allowed_call_levels=['2ND_CALL']))
    edit_rules(db, configure)
    unit = make_unit(db, 'MIX_SIMULATION')
    people = [member(db, f'Mix simulated {seed} {i}', unit, level='2ND_CALL') for i in range(type_count * 2)]
    setup_month(db, [unit])
    kinds = list(kinds_available) * 2
    random.Random(seed).shuffle(kinds)
    for person, kind in zip(people, kinds):
        for day in (4, 5, 6, 7):
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=kind, hours=8), person)
    db.commit()
    state, planner, result = run(db)
    assert result['after_score'] < result['before_score']
    counts = mix(state)
    for person in people:
        # Compare against the independently derived integer optimum: four
        # duties spread over K types requires floor(4/K) or ceil(4/K).
        expected = sorted([4 // type_count + int(i < 4 % type_count) for i in range(type_count)])
        assert sorted(counts[person.id].values()) == expected
    optimum = sum((value - 4 / type_count) ** 2 for value in expected) * len(people)
    assert result['after_score'] == pytest.approx(optimum, abs=0.0001)


@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
@pytest.mark.parametrize('restriction', ['dated_posting', 'leave'])
def test_variety_targets_respect_actual_posting_dates_and_leave(db, policy, restriction):
    def configure(rules):
        relaxed(rules)
        rules.fairness_rules.allocation_mode = policy
        for key in TYPES[:2]:
            rules.duty_rules.append(DutyRule(key=key, label=key, group='mix_dates',
                duration_hours=8, end_time='16:00', allowed_call_levels=['2ND_CALL']))
    edit_rules(db, configure)
    unit = make_unit(db, 'MIX_DATES')
    a = member(db, 'Dates A', unit, level='2ND_CALL')
    b = member(db, 'Dates B', unit, level='2ND_CALL',
               starts_on=date(2026, 5, 10) if restriction == 'dated_posting' else date(2026, 1, 1))
    c = member(db, 'Dates C', unit, level='2ND_CALL')
    setup_month(db, [unit])
    for person, kind, days in ((a, TYPES[0], (4, 5, 6, 7)),
                               (b, TYPES[1], (11, 12, 13, 14)),
                               (c, TYPES[0], (18, 19, 20, 21))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL', duty_type=kind, hours=8), person)
    if restriction == 'leave':
        leave(db, a, date(2026, 5, 11), date(2026, 5, 14))
    db.commit()
    state, planner, result = run(db)
    assert result['after_score'] < result['before_score']
    if restriction == 'dated_posting':
        assert all(row['slot'].duty_date >= date(2026, 5, 10)
                   for row in state.rows.values() if row['person'] == b.id)
    else:
        assert mix(state)[a.id] == Counter({TYPES[0]: 4})
        assert TYPES[1] not in next(row for row in result['people'] if row['person_id'] == str(a.id))['eligible_types']


@pytest.mark.parametrize('policy', ['equal_counts', 'availability'])
def test_extra_duty_type_exchange_preserves_credits_moves_ledger_and_undoes_exactly(db, user, policy):
    from app.models import ExtraDutyRecord
    from tests.test_balance_duties import _manual_extra, ledger_state
    world(db, policy)
    entries = [(row.duty_slot, row.person) for row in db.scalars(select(DutyAssignment))]
    for row in list(db.scalars(select(DutyAssignment))):
        db.delete(row)
    db.commit()
    rows = [_manual_extra(db, slot, person, [])[0] for slot, person in entries]
    db.commit()
    original = {row.id: (row.person_id, row.source, row.duty_slot.unit_id) for row in rows}
    original_ledger = ledger_state(db, list(original))
    credits_before = Counter(record.person_id for record in db.scalars(select(ExtraDutyRecord)))
    proposal = bd.preview(db, MONTH, user)
    assert proposal['summary']['duty_mix_refinement']['swaps'] >= 1
    assert all(move['extra_duty'] for move in proposal['moves'])
    applied = bd.apply(db, MONTH, proposal['token'], proposal['plan_hash'], user)
    assert Counter(record.person_id for record in db.scalars(select(ExtraDutyRecord))) == credits_before
    assert all(record.person_id == db.get(DutyAssignment, record.assignment_id).person_id
               for record in db.scalars(select(ExtraDutyRecord)))
    assert check_month(db, MONTH)['ok']
    assert bd.undo(db, applied['batch_id'], user, dry_run=True)['conflicts'] == []
    bd.undo(db, applied['batch_id'], user)
    db.expire_all()
    assert ledger_state(db, list(original)) == original_ledger
    assert {row.id: (row.person_id, row.source, row.duty_slot.unit_id)
            for row in db.scalars(select(DutyAssignment))} == original


def test_mix_never_trades_extra_credit_for_ordinary_duty(db):
    from tests.test_balance_duties import _manual_extra
    _unit, a, b = world(db)
    entries = [(row.duty_slot, row.person) for row in db.scalars(select(DutyAssignment)) if row.person_id == a.id]
    for row in list(db.scalars(select(DutyAssignment).where(DutyAssignment.person_id == a.id))):
        db.delete(row)
    db.commit()
    for slot, person in entries:
        _manual_extra(db, slot, person, [])
    db.commit()
    state, planner, result = run(db)
    assert result['swaps'] == 0 and not planner.moves
    assert mix(state)[a.id] == Counter({TYPES[0]: 4})
    assert mix(state)[b.id] == Counter({TYPES[1]: 4})


def test_exact_type_soft_penalty_breaks_ties_below_total_count_fairness(db):
    from app.services.rota_candidates import candidate_score, duty_counts, CANDIDATE_ELIGIBLE
    from app.services.rota_rules import get_phase_one_rules
    _unit, a, b = world(db)
    rules = get_phase_one_rules(db)[1]
    rows = list(db.scalars(select(DutyAssignment)))
    target = next(row.duty_slot for row in rows if row.person_id == a.id)
    counts_a = duty_counts([row.duty_slot for row in rows if row.person_id == a.id], target, rules)
    counts_b = duty_counts([row.duty_slot for row in rows if row.person_id == b.id], target, rules)
    def score(counts):
        return candidate_score(status=CANDIDATE_ELIGIBLE, counts=counts, rest_gap_hours=72,
            average_assignments=4, slot_safety_status='safe', validation={}, rules=rules)
    score_a, parts_a = score(counts_a)
    score_b, parts_b = score(counts_b)
    assert counts_a['same_duty_type'] == 4 and counts_b['same_duty_type'] == 0
    # The rounds rule is its own part, outside the solver's burden tier.
    assert parts_a['burden'] == parts_b['burden']
    assert parts_a['duty_rounds'] > parts_b['duty_rounds'] == 0
    assert score_b < score_a
    more_total = {**counts_b, 'total_assignments': 5}
    assert score_a < score(more_total)[0]


def test_greedy_rounds_penalty_prefers_due_type_and_never_counts_unheld_types():
    from app.services.allocation_duty_rounds import GREEDY_CAP, greedy_penalty
    # Holding CART 2 and CAESAR 1: another CAESAR is due; another CART repeats a round.
    assert greedy_penalty({'CART': 2, 'CAESAR': 1}, 'CAESAR') < greedy_penalty({'CART': 2, 'CAESAR': 1}, 'CART')
    # A type not yet held is always due, whatever else the person holds.
    assert greedy_penalty({'CART': 5}, 'OTHER') == 0
    # Fewer of this type ranks first between two people for whom it is due.
    assert greedy_penalty({'CART': 1, 'CAESAR': 1}, 'CART') < greedy_penalty({'CART': 2, 'CAESAR': 2}, 'CART')
    # Always below one duty of total-count fairness (EQUALITY_WEIGHT = 100,000).
    assert greedy_penalty({'CART': 40, 'CAESAR': 1}, 'CART') == GREEDY_CAP < 100_000


def test_row_loading_order_does_not_change_mix_plan_or_targets(db):
    from app.services.allocation_duty_mix import refine_duty_mix
    world(db)
    first, second = bd._load(db, MONTH), bd._load(db, MONTH)
    second.rows = dict(reversed(list(second.rows.items())))
    planner1, planner2 = bd._Planner(first, bd.MAX_WORK), bd._Planner(second, bd.MAX_WORK)
    result1 = refine_duty_mix(first, planner=planner1)
    result2 = refine_duty_mix(second, planner=planner2)
    def without_observed_solver_seconds(value):
        if isinstance(value, dict):
            return {key: without_observed_solver_seconds(item) for key, item in value.items()
                    if key != 'seconds'}
        if isinstance(value, list):
            return [without_observed_solver_seconds(item) for item in value]
        return value
    # Actual measured runtime varies. Holder choices, objective values, proof
    # statuses, targets, refusal evidence and reviewed steps remain identical.
    assert without_observed_solver_seconds(result1) == without_observed_solver_seconds(result2)
    assert all(item['seconds'] >= 0 for item in result1['monthwide']['attempts'])
    assert planner1.moves == planner2.moves
    assert {aid: row['person'] for aid, row in first.rows.items()} == {aid: row['person'] for aid, row in second.rows.items()}


def test_real_joint_night_witness_then_mix_replays_deterministically_and_undoes(db, user, monkeypatch):
    from tests.test_balance_night_refinement import world as night_world
    import app.services.allocation_hours as hours
    import app.services.allocation_nights as nights
    unit, a, b = night_world(db, 'equal_counts')
    def configure(rules):
        for key in TYPES[:2]:
            rules.duty_rules.append(DutyRule(key=key, label=key, group='mix_joint',
                duration_hours=8, end_time='16:00', allowed_call_levels=['1ST_CALL']))
    edit_rules(db, configure)
    for person, kind, days in ((a, TYPES[0], (8, 15, 22, 29)), (b, TYPES[1], (1, 6, 13, 20))):
        for day in days:
            assign(db, make_slot(db, unit, date(2026, 5, day), level='1ST_CALL', duty_type=kind, hours=8), person)
    db.commit()
    monkeypatch.setattr(hours, 'refine_hours', lambda *a, **k: None)
    monkeypatch.setattr(nights, 'refine_nights', lambda *a, **k: None)
    original = {row.id: (row.person_id, row.source, row.duty_slot.unit_id) for row in db.scalars(select(DutyAssignment))}
    proposal = bd.preview(db, MONTH, user)
    joint = proposal['summary']['joint_night_refinement']
    guard = joint['type_priority_guard']
    # Type refinement now precedes the lower-priority joint night pass. This
    # fixture no longer requires the old night-first exchange to be accepted.
    # Either it becomes unnecessary, or a type-damaging proposal is rejected.
    assert joint['accepted_levels'] == 0
    assert all(guard['after'][key] <= guard['before'][key] for key in guard['protected_metrics'])
    if joint['status'] == 'rejected_type_priority':
        assert not guard['accepted']
        assert any(guard['proposed'][key] > guard['before'][key] for key in guard['protected_metrics'])
        assert joint['reviewed_targets'] == []
    else:
        assert guard['accepted']
        assert all(not level.get('accepted') for level in joint['levels'])
    assert proposal['summary']['duty_mix_refinement']['swaps'] > 0
    again = bd.preview(db, MONTH, user)
    assert again['plan_hash'] == proposal['plan_hash']
    applied = bd.apply(db, MONTH, proposal['token'], proposal['plan_hash'], user, reviewed_plan=proposal)
    assert check_month(db, MONTH)['ok']
    bd.undo(db, applied['batch_id'], user)
    db.expire_all()
    assert {row.id: (row.person_id, row.source, row.duty_slot.unit_id)
            for row in db.scalars(select(DutyAssignment))} == original



def test_three_person_type_cycle_preview_apply_independent_check_and_exact_undo(db, user):
    cycle_world(db)
    original = {row.id: (row.person_id, row.source, row.duty_slot.unit_id) for row in db.scalars(select(DutyAssignment))}
    proposal = bd.preview(db, MONTH, user)
    assert proposal['summary']['duty_mix_refinement']['cycles'] > 0
    assert all(move['kind'] == 'swap' and len(move['swap_with']) >= 2 for move in proposal['moves'])
    applied = bd.apply(db, MONTH, proposal['token'], proposal['plan_hash'], user)
    checked = check_month(db, MONTH)
    assert checked['ok'] and checked['checked'] == 18
    bd.undo(db, applied['batch_id'], user)
    db.expire_all()
    assert {row.id: (row.person_id, row.source, row.duty_slot.unit_id)
            for row in db.scalars(select(DutyAssignment))} == original
