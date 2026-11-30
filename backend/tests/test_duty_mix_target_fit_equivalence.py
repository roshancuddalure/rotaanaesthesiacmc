"""Exact floating-point and real-plan parity for indexed duty-mix target fitting."""
from collections import Counter
from datetime import date
import random
from uuid import UUID

import pytest

from app.services import allocation_duty_mix as mix
from app.services import balance_duties as bd
from app.models import DutyAssignment
from sqlalchemy import select
from tests.test_balance_duties import db as db  # noqa: F401
from tests.test_balance_duties import assign, edit_rules, make_slot
from tests.test_balance_duty_mix import MONTH, TYPES, run, world


def legacy_fit(matrix, demand, loads, *, iterations=100):
    """Independent copy of the original algorithm, including operation order."""
    ordered_types, ordered_people = sorted(demand), sorted(loads, key=str)
    for _ in range(iterations):
        for kind in ordered_types:
            total = demand[kind]
            amount = sum(v for (p, k), v in matrix.items() if k == kind)
            if amount:
                for p in ordered_people:
                    if (p, kind) in matrix:
                        matrix[p, kind] *= total / amount
        for p in ordered_people:
            total = loads[p]
            amount = sum(v for (person, k), v in matrix.items() if person == p)
            if amount:
                for kind in ordered_types:
                    if (p, kind) in matrix:
                        matrix[p, kind] *= total / amount
    return matrix


@pytest.mark.parametrize('seed', range(24))
def test_seeded_sparse_and_dense_matrices_are_bit_for_bit_equal(seed):
    rng = random.Random(seed)
    people = [UUID(int=i + 1) for i in range(1 + seed * 3)]
    kinds = [f'DUTY_{i}' for i in range(1 + seed % 9)]
    loads = Counter({person: rng.randint(0, 20) for person in people})
    demand = Counter({kind: rng.randint(0, 60) for kind in kinds})
    cells = [(person, kind) for person in people for kind in kinds
             if rng.random() < (0.25 if seed % 2 else 0.95)]
    # Deliberately vary insertion order: this must not regroup sum operands.
    rng.shuffle(cells)
    matrix = {key: rng.randint(0, 30) / rng.choice((1, 3, 7)) for key in cells}
    expected = legacy_fit(matrix.copy(), demand, loads)
    actual = mix._fit_opportunity_targets(matrix.copy(), demand, loads)
    assert list(actual) == list(expected)
    assert {key: value.hex() for key, value in actual.items()} == {
        key: value.hex() for key, value in expected.items()}


@pytest.mark.parametrize('matrix,demand,loads', [
    ({}, Counter(), Counter()),
    ({('p', 'd'): 0.0}, Counter(d=0), Counter(p=0)),
    ({('p', 'd'): 1.0}, Counter(d=1), Counter(p=1)),
    ({('p', 'd'): 3.0}, Counter(d=0), Counter(p=0)),
])
def test_empty_zero_and_single_cell_fit_preserves_exact_behavior(matrix, demand, loads):
    assert mix._fit_opportunity_targets(matrix.copy(), demand, loads) == legacy_fit(
        matrix.copy(), demand, loads)


@pytest.mark.parametrize('policy', ['availability', 'equal_counts'])
@pytest.mark.parametrize('hours', [8, 24])
def test_real_plan_hash_moves_and_targets_match_original_fit(db, monkeypatch, policy, hours):
    world(db, policy, hours=hours)
    optimized, _ = bd._plan(db, MONTH)
    monkeypatch.setattr(mix, '_fit_opportunity_targets', legacy_fit)
    original, _ = bd._plan(db, MONTH)
    assert optimized['plan_hash'] == original['plan_hash']
    assert optimized['moves'] == original['moves']
    assert optimized['summary']['duty_mix_refinement'] == original['summary']['duty_mix_refinement']


def test_real_exchange_preserves_independently_read_duration_nights_weekends_and_ledger(db):
    unit, a, b = world(db)

    def configure(rules):
        rule = rules.duty_rules_by_key[TYPES[2]]
        rule.duration_hours, rule.end_time, rule.is_24hr = 24, '08:00', True

    edit_rules(db, configure)
    for person, day in ((a, 16), (b, 23)):
        assign(db, make_slot(db, unit, date(2026, 5, day), level='2ND_CALL',
                            duty_type=TYPES[2], hours=24), person,
               source='manual_rota_board')
    db.commit()

    def independent_profile(person, slot, extra=False):
        return (person, int((slot.ends_at-slot.starts_at).total_seconds()),
                bool(slot.is_24hr), slot.duty_date.weekday() >= 5,
                bool(slot.is_24hr or slot.starts_at.hour >= 18
                     or slot.ends_at.date() > slot.starts_at.date()), bool(extra))

    before = Counter(independent_profile(row.person_id, row.duty_slot)
                     for row in db.scalars(select(DutyAssignment)))
    state, _planner, result = run(db)
    after = Counter(independent_profile(row['person'], row['slot'], row.get('extra'))
                    for row in state.rows.values())
    assert result['swaps'] > 0
    assert before == after
