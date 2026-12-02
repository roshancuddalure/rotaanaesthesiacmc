"""Progress must report observations and uncertainty without affecting decisions."""
from types import SimpleNamespace
from datetime import datetime, timezone, timedelta

from app.services import balance_progress as progress, balance_preview_jobs as jobs


def test_monotonic_elapsed_stage_reset_and_context_cleanup(monkeypatch):
    now = [10.0]
    monkeypatch.setattr(progress, 'monotonic', lambda: now[0])
    recorder = progress.Recorder()
    with progress.observing(recorder):
        now[0] = 12
        progress.stage('total_duty_balance')
        progress.note(work_used=20)
        now[0] = 15
        value = recorder.snapshot()
        assert value['elapsed_seconds'] == 5 and value['stage_elapsed_seconds'] == 3
        assert value['completed_stages'] == ['prepare_inputs']
        assert value['metrics'] == {'work_used': 20}
        assert value['remaining'] is None
    progress.stage('finalization')
    assert recorder.snapshot()['stage'] == 'total_duty_balance'


def test_remaining_requires_complete_comparable_history_and_expires(monkeypatch):
    now = [0.0]
    monkeypatch.setattr(progress, 'monotonic', lambda: now[0])
    recorder = progress.Recorder([{'stage_ms': {key: 1000 for key, _, _ in progress.STAGES}}])
    value = recorder.snapshot()
    assert value['remaining']['samples'] == 1
    assert value['remaining']['lower_seconds'] == 10
    now[0] = 11
    assert recorder.snapshot()['remaining'] is None  # never a false zero-second promise
    recorder = progress.Recorder([{'stage_ms': {'prepare_inputs': 1000}}])
    assert recorder.snapshot()['remaining'] is None


def test_public_progress_uses_matching_attempt_only_and_detects_old_heartbeat():
    recorder = progress.Recorder()
    old = recorder.snapshot()
    old['updated_at'] = (datetime.now(timezone.utc) - timedelta(seconds=30)).isoformat()
    job = SimpleNamespace(id='progress-test', status='running', state={'balance_preview': {'attempt': 'new', 'progress': old}})
    jobs.LIVE_PROGRESS[str(job.id)] = ('obsolete', recorder)
    try:
        assert jobs.progress_value(job)['heartbeat_stale']
        jobs.LIVE_PROGRESS[str(job.id)] = ('new', recorder)
        assert not jobs.progress_value(job)['heartbeat_stale']
        job.status = 'cancelled'
        assert not jobs.progress_value(job)['heartbeat_stale']
    finally:
        jobs.LIVE_PROGRESS.pop(str(job.id), None)


def test_queued_progress_reports_queue_age_without_claiming_a_worker():
    job = SimpleNamespace(id='queued-test', status='queued', created_at=datetime.utcnow()-timedelta(seconds=30),
                          state={'balance_preview': {}})
    value = jobs.progress_value(job)
    assert value['stage'] == 'queued' and value['label'] == 'Waiting for a worker'
    assert 30 <= value['elapsed_seconds'] < 35
    assert value['remaining'] is None
