"""Observational planning timings, excluded from plan identities and decisions."""
from time import perf_counter


class PlanningExecution:
    def __init__(self, workload):
        self.workload = workload
        self.started = self.previous = perf_counter()
        self.stages = {}

    def mark(self, stage):
        now = perf_counter()
        self.stages[stage] = round((now - self.previous) * 1000, 3)
        self.previous = now

    def report(self):
        return dict(version=1, workload=self.workload, engine='server_cpu',
                    gpu_used=False, browser_preference_applied=False,
                    elapsed_ms=round((perf_counter() - self.started) * 1000, 3),
                    stage_ms=dict(self.stages),
                    decision='server_retained',
                    reason='No validated end-to-end GPU acceleration is enabled for this workload. '
                           'Browser GPU preferences apply to supported generation stages only.',
                    timing_scope='Server planning only; excludes browser, network and final Apply verification.',
                    safety='Eligibility, leave, rest, staffing and reviewed Apply remain authoritative.')
