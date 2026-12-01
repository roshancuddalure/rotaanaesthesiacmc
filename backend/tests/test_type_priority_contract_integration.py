"""Real-state adversarial callbacks verify lower-priority phase rollback."""
from collections import Counter
from datetime import date
from copy import deepcopy

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, Person
from app.services import balance_duties as bd
from app.services.allocation_type_contract import capture_type_contract, guard_type_priority
from tests.test_balance_duties import (db, assign, edit_rules, leave, make_slot, make_unit,
    member, setup_month)  # noqa:F401
from tests.test_balance_hour_refinement import independently_safe
from tests.test_duty_rounds_rule import rules_for


@pytest.mark.parametrize('damage', ['holder_concentration', 'unilateral_transfer'])
def test_rejected_burden_callback_restores_complete_real_assignment_state(db, damage):
    edit_rules(db, rules_for([('GUARD_A', 8, 8), ('GUARD_B', 8, 8)]))
    unit = make_unit(db, 'PRIORITY_CONTRACT')
    people = [member(db, f'Contract anonymous {index}', unit, level='2ND_CALL') for index in range(2)]
    setup_month(db, [unit])
    rows = []
    for day, kind, person in [(4, 'GUARD_A', 0), (6, 'GUARD_B', 0),
                               (11, 'GUARD_A', 1), (13, 'GUARD_B', 1)]:
        rows.append(assign(db, make_slot(db, unit, date(2026, 5, day),
            level='2ND_CALL', duty_type=kind, hours=8), people[person]))
    db.commit()
    original = {row.id: row.person_id for row in db.scalars(select(DutyAssignment))}
    state = bd._load(db, '2026-05')
    planner = bd._Planner(state, bd.MAX_WORK)
    # Existing verified moves and caches must survive rejected later witnesses.
    planner.moves.append({'existing_verified_move': True})
    moves = deepcopy(planner.moves)
    before = dict(state.duties)
    before_extra = dict(state.extra_count)
    before_units = dict(state.slot_unit)
    contract = capture_type_contract(state, planner)
    def damaging_callback():
        if damage == 'holder_concentration':
            planner._raw([(rows[1].id, people[1].id, unit.id),
                          (rows[2].id, people[0].id, unit.id)])
        else:
            # A single apparently helpful burden transfer can also remove a
            # person's only example of a type, unlike the count-neutral swap.
            planner._raw([(rows[1].id, people[1].id, unit.id)])
        planner.moves.append({'must_not_be_replayed': True})
        planner.work += 17
        state.extra_count[people[0].id] += 1
        return {'swaps': 1, 'reviewed_targets': ['must_not_be_replayed']}
    result = guard_type_priority(state, planner, damaging_callback, contract=contract)
    assert result['status'] == 'rejected_type_priority'
    assert not result['type_priority_guard']['accepted']
    assert result['reviewed_targets'] == []
    assert planner.moves == moves
    assert planner.work >= 17
    assert dict(state.duties) == before
    assert dict(state.extra_count) == before_extra
    assert dict(state.slot_unit) == before_units
    assert {aid: row['person'] for aid, row in state.rows.items()} == original
    assert Counter(entry.slot_id for entries in state.ctx.entries_by_person.values() for entry in entries) == Counter(
        row['slot'].id for row in state.rows.values())
    independently_safe(db, state, original)


def test_dated_opportunity_fractions_conserve_slots_and_exclude_unposted_people(db):
    """Explicit calendar-domain oracle, independent of capture's eligibility loop."""
    from fractions import Fraction
    edit_rules(db, rules_for([('SHARE_A', 8, 8), ('SHARE_B', 8, 8)]))
    unit, outside = make_unit(db, 'SHARE_INCLUDED'), make_unit(db, 'SHARE_EXCLUDED')
    partial = member(db, 'Anonymous partial', unit, level='2ND_CALL', starts_on=date(2026, 5, 8))
    absent = member(db, 'Anonymous leave', unit, level='2ND_CALL')
    full = member(db, 'Anonymous full', unit, level='2ND_CALL')
    excluded = member(db, 'Anonymous excluded', outside, level='2ND_CALL')
    unposted = Person(canonical_name='Anonymous no posting', call_level='2ND_CALL', active_status='active')
    db.add(unposted)
    setup_month(db, [unit])
    leave(db, absent, date(2026, 5, 13))
    calendar = [(4, 'SHARE_A', [absent.id, full.id]),
                (8, 'SHARE_B', [partial.id, absent.id, full.id]),
                (11, 'SHARE_A', [partial.id, absent.id, full.id]),
                (13, 'SHARE_B', [partial.id, full.id])]
    for day, kind, _domain in calendar:
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL',
                            duty_type=kind, hours=8), full)
    db.commit()
    state = bd._load(db, '2026-05')
    contract = capture_type_contract(state, bd._Planner(state, bd.MAX_WORK))
    expected, opportunities = Counter(), Counter()
    for _day, kind, domain in calendar:
        for person in domain:
            expected[person, kind] += Fraction(1, len(domain))
            opportunities[person, kind] += 1
    assert set(contract['opportunity_shares']) == set(expected)
    for key, value in expected.items():
        assert contract['opportunity_shares'][key] == pytest.approx(float(value))
    assert contract['opportunity_counts'] == opportunities
    assert sum(contract['opportunity_shares'].values()) == pytest.approx(len(calendar))
    assert contract['slots_without_structural_candidates'] == 0
    assert excluded.id not in contract['eligible']
    assert unposted.id not in contract['eligible']
