import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('goal_progress', Path(__file__).parents[1] / 'goal_progress.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_active_pause_resume_preserves_budget():
    original = {'last_monotonic': 100, 'elapsed_active_seconds': 20}
    active = module.advance(original, 102)
    assert active['elapsed_active_seconds'] == 22
    paused = module.advance(active, 104, paused=True)
    resumed = module.advance(paused, 106)
    assert resumed['elapsed_active_seconds'] == 22
    assert module.advance(resumed, 107)['elapsed_active_seconds'] == 23
    assert original['elapsed_active_seconds'] == 20


def test_stalls_finished_and_clock_reset_do_not_consume_budget():
    original = {'last_monotonic': 100, 'elapsed_active_seconds': 20}
    stalled = module.advance(original, 130)
    assert stalled['elapsed_active_seconds'] == 20
    assert stalled['detected_gap_seconds'] == 30
    assert module.advance(stalled, 131, finished=True)['elapsed_active_seconds'] == 20
    assert module.advance(original, 2)['elapsed_active_seconds'] == 20


def test_ledger_does_not_modify_task_state(tmp_path):
    state = tmp_path / 'state.json'
    state.write_text('{"tasks": ["preserved"]}')
    clock = state.with_suffix('.clock.json')
    module.atomic_json(clock, {'elapsed_active_seconds': 4})
    assert state.read_text() == '{"tasks": ["preserved"]}'
    assert '4' in clock.read_text()
