"""Exact incremental scores for trial exchanges; canonical safety stays separate."""
from collections import defaultdict

from app.services.allocation_duty_rounds import rounds_cost, rounds_excess


class DutyTypeSearchScore:
    def __init__(self, counts, eligible, cohorts, targets, scale=100):
        self.eligible, self.cohorts, self.scale = eligible, cohorts, scale
        self.goals = {p: {k: round(targets.get((p, k), 0) * scale) for k in kinds}
                      for p, kinds in eligible.items()}
        self.peers = defaultdict(set)
        for person, kinds in eligible.items():
            for kind in kinds:
                self.peers[cohorts.get(person), kind].add(person)
        self.personal = {p: self.person_score(counts, p) for p in eligible}
        self.gaps = {key: self.peer_gap(counts, key) for key in self.peers}
        self.value = self.combine(self.personal, self.gaps)

    def person_score(self, counts, person):
        values = {k: counts.get((person, k), 0) for k in self.eligible[person]}
        excess = rounds_excess(values, self.eligible[person])
        return (sum(v == 0 for v in values.values()), rounds_cost(excess), int(excess > 0),
                sum((v * self.scale - self.goals[person][k]) ** 2 for k, v in values.items()))

    def peer_gap(self, counts, key):
        values = [counts.get((p, key[1]), 0) for p in self.peers[key]]
        return (max(values) - min(values)) * self.scale

    @staticmethod
    def combine(personal, gaps):
        return (max(gaps.values(), default=0), sum(v[0] for v in personal.values()),
                sum(v[1] for v in personal.values()), sum(v[2] for v in personal.values()),
                sum(v[3] for v in personal.values()))

    def trial(self, counts, people):
        """Read a temporary counter without mutating the accepted score."""
        updates = {p: self.person_score(counts, p) for p in people}
        keys = {(self.cohorts.get(p), k) for p in people for k in self.eligible[p]}
        gaps = {key: self.peer_gap(counts, key) for key in keys}
        delta = [sum(value[i] - self.personal[p][i] for p, value in updates.items()) for i in range(4)]
        worst = max((gaps.get(key, value) for key, value in self.gaps.items()), default=0)
        value = (worst, self.value[1] + delta[0], self.value[2] + delta[1],
                 self.value[3] + delta[2], self.value[4] + delta[3])
        return value, updates, gaps

    def accept(self, trial):
        self.value, updates, gaps = trial
        self.personal.update(updates)
        self.gaps.update(gaps)
