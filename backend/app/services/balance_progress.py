"""Observational Balance progress; never participates in allocation decisions."""
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from statistics import median
from threading import Lock
from time import monotonic

STAGES = (
    ('prepare_inputs', 'Preparing inputs', 'Checking the month, permissions and current rules.'),
    ('load_context', 'Reading the rota', 'Loading duties, postings, leave and eligibility.'),
    ('existing_assignment_repairs', 'Checking existing assignments', 'Checking scope, leave, rest and individual limits.'),
    ('total_duty_balance', 'Balancing duty totals', 'Searching for safe moves within the configured call pools.'),
    ('duty_type_balance', 'Balancing duty types', 'Searching exchanges and whole-month holder options to reduce repetition.'),
    ('weekend_balance', 'Sharing weekends', 'Checking weekend exchanges without worsening duty-type fairness.'),
    ('hours_balance', 'Sharing working hours', 'Checking hour exchanges and retaining the better safe proposal.'),
    ('night_balance', 'Sharing night duties', 'Searching safe night/day exchanges.'),
    ('joint_night_balance', 'Checking joint night options', 'Solving larger night-duty exchanges and validating candidates.'),
    ('finalization', 'Preparing your review', 'Reconciling final holders, statistics and the reviewed move list.'),
)
CURRENT = ContextVar('balance_progress', default=None)


@contextmanager
def observing(recorder):
    token = CURRENT.set(recorder)
    try:
        yield
    finally:
        CURRENT.reset(token)


def stage(key, detail=None):
    recorder = CURRENT.get()
    if recorder is not None:
        recorder.enter(key, detail)


def note(detail=None, **metrics):
    recorder = CURRENT.get()
    if recorder is not None:
        recorder.note(detail, metrics)


class Recorder:
    def __init__(self, history=()):
        self.lock = Lock()
        self.started = self.stage_started = monotonic()
        self.started_at = datetime.now(timezone.utc).isoformat()
        self.key, self.detail = STAGES[0][0], STAGES[0][2]
        self.completed, self.metrics = [], {}
        self.history = [row.get('stage_ms', {}) for row in history if isinstance(row, dict)]
        self.last_note = 0

    def enter(self, key, detail=None):
        with self.lock:
            if key != self.key:
                if self.key not in self.completed:
                    self.completed.append(self.key)
                self.key, self.stage_started, self.metrics = key, monotonic(), {}
            self.detail = detail or next((text for name, _, text in STAGES if name == key), '')

    def note(self, detail, metrics):
        with self.lock:
            # Bound observational overhead inside fast search loops.
            now = monotonic()
            if detail is None and now - self.last_note < .25:
                return
            self.last_note = now
            if detail:
                self.detail = detail
            self.metrics.update(metrics)

    def snapshot(self):
        with self.lock:
            now = monotonic()
            stage_elapsed = now - self.stage_started
            keys = [key for key, _, _ in STAGES]
            index = keys.index(self.key) if self.key in keys else len(keys)
            remaining_keys = keys[index:]
            # Forecast only stages represented in completed historical runs.
            # Preparation/finalization have no calibrated timing: say so.
            samples = [sum(max(0, row[key]) for key in remaining_keys) / 1000
                       for row in self.history if remaining_keys and all(key in row for key in remaining_keys)]
            estimate = None
            if samples and max(samples) > stage_elapsed:
                estimate = dict(lower_seconds=round(max(0, min(samples) - stage_elapsed)),
                    upper_seconds=round(max(1, max(samples) * 1.5 - stage_elapsed)),
                    typical_seconds=round(max(0, median(samples) - stage_elapsed)),
                    samples=len(samples), basis='Completed same-month previews on this engine version; rough range, not a deadline.')
            return dict(version=1, stage=self.key, label=next((label for key, label, _ in STAGES if key == self.key), 'Finished'),
                detail=self.detail, elapsed_seconds=round(now - self.started, 1),
                stage_elapsed_seconds=round(stage_elapsed, 1), started_at=self.started_at,
                updated_at=datetime.now(timezone.utc).isoformat(), completed_stages=list(self.completed),
                stages=[dict(key=key, label=label) for key, label, _ in STAGES],
                metrics=dict(self.metrics), remaining=estimate,
                estimate_status='estimated' if estimate else 'not_enough_history_or_overrun',
                heartbeat_stale=False, heartbeat_age_seconds=0)
