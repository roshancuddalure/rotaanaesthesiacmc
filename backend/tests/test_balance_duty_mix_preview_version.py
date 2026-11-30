"""A cached pre-upgrade preview cannot bypass duty-mix balancing."""
from copy import deepcopy
from uuid import UUID

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, RotaComputeJob
from app.services import balance_duties as bd, balance_preview_jobs as jobs, extra_duty as ed
from tests.test_balance_duties import db as db, user as user  # noqa: F401
from tests.test_balance_night_refinement import world


def old_preview(db, user):
    world(db, 'equal_counts')
    started = jobs.start(db, '2026-05', user)
    job = jobs.owned(db, started['id'], user)
    job.status = 'completed'
    plan = {'plan_hash': 'old-plan', 'context_hash': job.context_hash,
            'summary': {'allocation_mode': 'equal_counts'}, 'moves': []}
    job.state = {**job.state, 'balance_preview': {'version': 1, 'plan': plan}}
    db.commit()
    token = ed.make_token(plan['plan_hash'], plan['context_hash'], '2026-05', user,
                          'balance-job:' + str(job.id))
    return job, plan, token


def assignments(db):
    return {r.id: (r.person_id, r.source, r.status) for r in db.scalars(select(DutyAssignment))}


def test_old_completed_preview_exposes_no_reusable_apply_token(db, user):
    job, _plan, _token = old_preview(db, user)
    original = assignments(db)
    history = deepcopy(job.state)
    public = jobs.public(job, user)
    assert public['status'] == 'failed' and public['error_code'] == 'stale_preview'
    assert 'fresh' in public['error'] and 'duty-mix' in public['error']
    assert 'preview' not in public and job.state == history
    assert assignments(db) == original


def test_start_retires_old_completed_plan_and_creates_current_version(db, user):
    old, plan, _token = old_preview(db, user)
    original = assignments(db)
    started = jobs.start(db, '2026-05', user)
    assert started['id'] != str(old.id) and started['status'] == 'queued'
    saved_old = db.get(RotaComputeJob, old.id, populate_existing=True)
    assert saved_old.status == 'failed' and saved_old.state['error_code'] == 'stale_preview'
    assert saved_old.state['balance_preview']['plan'] == plan
    fresh = db.get(RotaComputeJob, UUID(started['id']))
    assert fresh.state['balance_preview']['version'] == jobs.PREVIEW_VERSION
    assert jobs.start(db, '2026-05', user)['id'] == started['id']
    assert assignments(db) == original


def test_old_valid_token_is_refused_before_operational_apply(db, user, monkeypatch):
    job, plan, token = old_preview(db, user)
    original = assignments(db)
    monkeypatch.setattr(bd, 'apply', lambda *a, **k: pytest.fail('Old plan reached operational apply'))
    with pytest.raises(bd.BalanceError) as stale:
        jobs.apply(db, job.id, '2026-05', token, plan['plan_hash'], user)
    assert stale.value.code == 'stale_preview' and 'fresh' in stale.value.message
    assert assignments(db) == original


def test_historical_already_applied_job_remains_idempotent(db, user):
    job, plan, token = old_preview(db, user)
    job.status = 'applied'
    job.state = {**job.state, 'result': {'batch_id': 'historical-batch'}}
    db.commit()
    assert jobs.public(job, user)['result']['batch_id'] == 'historical-batch'
    assert jobs.apply(db, job.id, '2026-05', token, plan['plan_hash'], user) == {
        'batch_id': 'historical-batch', 'already_applied': True}
