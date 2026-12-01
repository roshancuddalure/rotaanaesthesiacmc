"""Explicit whole-month gap probes distinguish feasibility from proof/timeouts."""
from ortools.sat.python import cp_model

from app.services.monthwide_duty_type import solve_monthwide


def problem():
    model = cp_model.CpModel()
    x = {(aid, p): model.new_bool_var(f'{aid}_{p}') for aid in range(4) for p in range(2)}
    for aid in range(4):
        model.add_exactly_one(x[aid, p] for p in range(2))
    for p in range(2):
        model.add(sum(x[aid, p] for aid in range(4)) == 2)
    a = [sum(x[aid, p] for aid in (0, 1)) for p in range(2)]
    gap = model.new_int_var(0, 200, 'gap')
    model.add_abs_equality(gap, (a[0] - a[1]) * 100)
    options = {aid: [0, 1] for aid in range(4)}
    return model, x, options, gap


def test_monthwide_cap_one_finds_joint_type_equality():
    model, x, options, gap = problem()
    report = []
    chosen = solve_monthwide(model, x, options, [('worst_type_disparity', gap)],
        holder={0: 0, 1: 0, 2: 1, 3: 1}, seconds=2, gap_expression=gap, report=report)
    assert chosen is not None
    assert sum(chosen[aid] == 0 for aid in (0, 1)) == 1
    assert report[0]['gap'] == 1
    assert report[0]['status'] in ('OPTIMAL', 'FEASIBLE')
    assert report[-1]['value'] == 0
    # Helper works on clones and never modifies the caller's constraints/hints.
    assert len(model.proto.solution_hint.vars) == 0


def test_monthwide_cap_one_infeasible_cap_two_feasible_without_relaxing_rules():
    model, x, options, gap = problem()
    model.add(x[0, 0] == 1)
    model.add(x[1, 0] == 1)
    report = []
    chosen = solve_monthwide(model, x, options, [('worst_type_disparity', gap)],
        holder={0: 0, 1: 0, 2: 1, 3: 1}, seconds=2, gap_expression=gap, report=report)
    assert chosen == {0: 0, 1: 0, 2: 1, 3: 1}
    assert [(r['gap'], r['status']) for r in report[:2]] == [(1, 'INFEASIBLE'), (2, 'OPTIMAL')]
    assert report[-1]['value'] == 200


def test_monthwide_zero_budget_cannot_claim_infeasible_or_optimal():
    model, x, options, gap = problem()
    report = []
    chosen = solve_monthwide(model, x, options, [('gap', gap)], holder={0: 0, 1: 0, 2: 1, 3: 1},
        seconds=0, gap_expression=gap, report=report)
    assert chosen is None
    assert report == []


def test_monthwide_unknown_first_probe_is_not_reported_impossible(monkeypatch):
    model, x, options, gap = problem()
    original = cp_model.CpSolver.solve
    calls = 0

    def bounded(self, candidate, *args, **kwargs):
        nonlocal calls
        calls += 1
        return cp_model.UNKNOWN if calls == 1 else original(self, candidate, *args, **kwargs)

    monkeypatch.setattr(cp_model.CpSolver, 'solve', bounded)
    report = []
    chosen = solve_monthwide(model, x, options, [('gap', gap)], holder={0: 0, 1: 0, 2: 1, 3: 1},
        seconds=2, gap_expression=gap, report=report)
    assert chosen is not None
    assert report[0]['gap'] == 1 and report[0]['status'] == 'UNKNOWN'
    assert 'proven' not in report[0]
    assert report[1]['gap'] == 2 and report[1]['status'] in ('OPTIMAL', 'FEASIBLE')


def test_lower_priority_cannot_discard_achieved_gap_bound():
    model, x, options, gap = problem()
    # The lower priority strongly prefers the original concentrated holders.
    original_preference = 4 - sum(x[aid, 0 if aid < 2 else 1] for aid in range(4))
    report = []
    chosen = solve_monthwide(model, x, options, [('gap', gap), ('stability', original_preference)],
        holder={0: 0, 1: 0, 2: 1, 3: 1}, seconds=2, gap_expression=gap, report=report)
    assert sum(chosen[aid] == 0 for aid in (0, 1)) == 1
    assert report[-2]['value'] == 0
