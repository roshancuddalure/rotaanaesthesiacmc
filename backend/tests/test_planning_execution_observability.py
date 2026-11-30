"""Timing diagnostics cannot affect fairness, plan identity or operational rows."""
from datetime import date

import pytest
from sqlalchemy import select

from app.models import DutyAssignment
from app.services import balance_duties as bd, extra_duty as ed
from tests.test_balance_duties import db, user  # noqa: F401
from tests.test_balance_duty_mix import world
from tests.test_extra_duty import make_slot, make_unit, member, setup_month


def frozen_assignments(db):
    return [(str(row.id), str(row.person_id), row.status, row.source)
            for row in db.scalars(select(DutyAssignment).order_by(DutyAssignment.id))]


def assert_execution(report, workload):
    assert report['engine'] == 'server_cpu' and report['workload'] == workload
    assert report['gpu_used'] is False and report['browser_preference_applied'] is False
    assert report['stage_ms'] and all(ms >= 0 for ms in report['stage_ms'].values())
    assert 'excludes browser, network' in report['timing_scope']


def test_balance_timing_does_not_change_plan_or_write_assignments(db, monkeypatch):
    world(db)
    original = frozen_assignments(db)
    first = bd.plan_balance(db, '2026-05')
    ticks = iter(range(10000))
    monkeypatch.setattr('app.services.planning_execution.perf_counter', lambda: float(next(ticks)))
    second = bd.plan_balance(db, '2026-05')
    assert first['plan_hash'] == second['plan_hash'] and first['moves'] == second['moves']
    assert first['summary']['compute_execution'] != second['summary']['compute_execution']
    assert_execution(second['summary']['compute_execution'], 'balance')
    assert frozen_assignments(db) == original


@pytest.mark.parametrize('mode', ['standard', 'all_units'])
def test_extra_timing_is_observational_in_both_filling_modes(db, mode, monkeypatch):
    unit = make_unit(db, 'EXECUTION_UNIT')
    member(db, 'Execution A', unit)
    member(db, 'Execution B', unit)
    setup_month(db, [unit])
    for day in (10, 11, 12):
        make_slot(db, unit, date(2026, 5, day))
    db.commit()
    original = frozen_assignments(db)
    first = ed.plan_extra_duties(db, '2026-05', mode)
    ticks = iter(range(10000))
    monkeypatch.setattr('app.services.planning_execution.perf_counter', lambda: float(next(ticks)))
    second = ed.plan_extra_duties(db, '2026-05', mode)
    assert first['plan_hash'] == second['plan_hash'] and first['decisions'] == second['decisions']
    assert_execution(second['summary']['compute_execution'], 'extra_duty')
    assert sum(d['person_id'] is not None for d in second['decisions']) == 3
    assert frozen_assignments(db) == original == []
