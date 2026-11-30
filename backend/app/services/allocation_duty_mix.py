"""Bounded duty-type exchanges, with all clinical placement checks retained.

The total-count policy remains authoritative. This phase only exchanges complete
duties, preserving each person's total, hours, weekend/holiday/night and 24h load.
Targets describe eligible opportunities, not an instruction to override eligibility.
"""
from collections import Counter, defaultdict


def _fit_opportunity_targets(matrix, demand, loads, *, iterations=100):
    """Fit advisory targets without repeatedly scanning unrelated matrix cells.

    Lists retain matrix insertion order, so every floating-point sum has exactly
    the same operands and order as the original whole-matrix scans. Updates keep
    the original sorted person/type order as well; this is a performance change,
    not a change to targets, rounding or the clinical allocation search.
    """
    ordered_types, ordered_people = sorted(demand), sorted(loads, key=str)
    by_type, by_person = defaultdict(list), defaultdict(list)
    for key in matrix:
        person, kind = key
        by_type[kind].append(key)
        by_person[person].append(key)
    type_updates = {kind: [(person, kind) for person in ordered_people
                           if (person, kind) in matrix] for kind in ordered_types}
    person_updates = {person: [(person, kind) for kind in ordered_types
                              if (person, kind) in matrix] for person in ordered_people}
    for _ in range(iterations):
        for kind in ordered_types:
            total = demand[kind]
            amount = sum(matrix[key] for key in by_type[kind])
            if amount:
                for key in type_updates[kind]:
                    matrix[key] *= total / amount
        for person in ordered_people:
            total = loads[person]
            amount = sum(matrix[key] for key in by_person[person])
            if amount:
                for key in person_updates[person]:
                    matrix[key] *= total / amount
    return matrix


def refine_duty_mix(state, *, planner=None, max_trials=512, max_inspections=60000,
                    record_moves=True):
    from app.services import balance_duties as bd
    from app.services.rota_intelligence import calendar

    if planner is None:
        planner = bd._Planner(state, max(bd.MAX_WORK, max_trials * bd.TRANSFER_COST))
    # Earlier priorities have their own deterministic budget. Reserve a separate
    # bounded allowance so a difficult count search cannot silently skip variety.
    earlier_budget_exhausted = planner.exhausted
    earlier_work = planner.work
    planner.max_work = max(planner.max_work, planner.work + max_trials * bd.TRANSFER_COST)
    planner.exhausted = False
    holidays = set(calendar(state.db))
    before_counts, before_extra = dict(state.duties), dict(state.extra_count)
    people = sorted({p for group in state.members_by_level.values() for p in group}, key=state.person_key)
    types = sorted({r['slot'].duty_type for r in state.rows.values()})

    def calculate_profile(row):
        s = row['slot']
        return (int((s.ends_at-s.starts_at).total_seconds()), bool(s.is_24hr),
                s.duty_date.weekday() >= 5, s.duty_date.isoformat() in holidays,
                bool(s.is_24hr or s.starts_at.hour >= 18 or s.ends_at.date() > s.starts_at.date()),
                bool(row.get('extra')))

    # Transfers change holder and unit, never these duty attributes or ledger
    # classification. Keep this cache local to one refinement, with row objects
    # alive in state.rows throughout; no mutable clinical feasibility is cached.
    profile_by_row = {id(row): calculate_profile(row) for row in state.rows.values()}

    def profile(row):
        return profile_by_row[id(row)]

    def counts():
        return Counter((r['person'], r['slot'].duty_type) for r in state.rows.values())

    def profiles():
        return Counter((r['person'], profile(r)) for r in state.rows.values())

    before, before_profiles = counts(), profiles()
    # Locked and earlier-stage rows stay fixed. Ledger-backed rows exchange only
    # with other ledger-backed rows so every person's extra credit count stays fixed.
    # Build a feasible
    # opportunity matrix separately for each preserved burden profile. Iterative
    # proportional fitting fixes both each person's movable load and type demand.
    targets = Counter(before)
    buckets = defaultdict(list)
    for aid, row in sorted(state.rows.items(), key=lambda item: str(item[0])):
        if row['movable'] and row['slot'].id not in planner.touched:
            buckets[profile(row)].append(aid)
    originals = {aid: (state.rows[aid]['person'], state.slot_unit[state.rows[aid]['slot'].id])
                 for aids in buckets.values() for aid in aids}
    eligible = {}
    for aids in buckets.values():
        demand, loads, opportunities = Counter(), Counter(), Counter()
        for aid in aids:
            row = state.rows[aid]
            kind = row['slot'].duty_type
            demand[kind] += 1
            loads[row['person']] += 1
            targets[row['person'], kind] -= 1
            eligible[aid] = {p for p in people if planner.structural_ok(p, aid) is None}
        for aid in aids:
            kind = state.rows[aid]['slot'].duty_type
            for p in sorted(eligible[aid], key=str):
                if loads[p]:
                    opportunities[p, kind] += 1
        matrix = {key: float(opportunities[key]) for key in
                  sorted(opportunities, key=lambda key: (str(key[0]), key[1]))}
        # Current assignment is a feasibility witness for these marginals. The
        # finite fit is an advisory soft target, never a feasibility certificate.
        targets.update(_fit_opportunity_targets(matrix, demand, loads))

    def score(counter):
        return sum((counter[p, kind]-targets[p, kind])**2 for p in people for kind in types)

    def gain(pairs, current):
        delta = Counter()
        for aid, to in pairs:
            row = state.rows[aid]
            kind = row['slot'].duty_type
            delta[row['person'], kind] -= 1
            delta[to, kind] += 1
        return sum((current[key]-targets[key])**2 - (current[key]+change-targets[key])**2
                   for key, change in delta.items())

    trials = inspections = swaps = cycles = 0
    refusals = Counter()
    stopped = False
    while trials < max_trials and inspections < max_inspections:
        current = counts()
        # Worst concentrations are considered first, with stable identifiers as
        # tie-breakers: preview and Apply search the same candidate sequence.
        # A strictly improving later exchange may revisit a row changed by this
        # phase. Earlier phases remain protected by the original bucket boundary.
        # The final directed flow is recorded once per assignment below.
        available = [aid for aids in buckets.values() for aid in aids]
        available.sort(key=lambda aid: (-(current[state.rows[aid]['person'], state.rows[aid]['slot'].duty_type]
                                         - targets[state.rows[aid]['person'], state.rows[aid]['slot'].duty_type]),
                                        state.rows[aid]['slot'].duty_date, str(aid)))
        available_profiles = defaultdict(list)
        for aid in available:
            available_profiles[profile(state.rows[aid])].append(aid)
        available_profiles = {key: aids for key, aids in available_profiles.items()
                              if len({state.rows[aid]['slot'].duty_type for aid in aids}) > 1
                              and len({state.rows[aid]['person'] for aid in aids}) > 1}
        available = [aid for aid in available if profile(state.rows[aid]) in available_profiles]
        improved = False

        def attempt(pairs, cycle=False):
            nonlocal trials, swaps, cycles, improved
            if gain(pairs, current) <= 1e-7:
                return False
            if any(to not in eligible[aid] for aid, to in pairs):
                refusals['structural_restriction'] += 1
                return False
            trials += 1
            ok, code, placed = planner.transfer(pairs)
            if not ok:
                refusals[code or 'no_safe_exchange'] += 1
                return False
            if record_moves:
                planner.swaps += 1
            planner.touched.update(state.rows[aid]['slot'].id for aid, *_ in placed)
            swaps += int(not cycle)
            cycles += int(cycle)
            improved = True
            assert dict(state.duties) == before_counts
            assert dict(state.extra_count) == before_extra
            assert profiles() == before_profiles
            assert score(counts()) < score(current) - 1e-7
            return True

        for first in available:
            left = state.rows[first]
            for second in available_profiles[profile(left)]:
                if inspections >= max_inspections:
                    stopped = True
                    break
                inspections += 1
                right = state.rows[second]
                if left['person'] == right['person'] or left['slot'].duty_type == right['slot'].duty_type:
                    continue
                if profile(left) != profile(right):
                    continue
                if attempt([(first, right['person']), (second, left['person'])]):
                    break
                if trials >= max_trials or inspections >= max_inspections:
                    stopped = True
                    break
            if improved or stopped:
                break
        # A third holder can bridge asymmetric eligibility or date restrictions.
        # This remains a complete atomic cycle; no duty is ever left open.
        if not improved and not stopped:
            for first in available:
                a = state.rows[first]
                for second in available_profiles[profile(a)]:
                    if inspections >= max_inspections:
                        stopped = True
                        break
                    inspections += 1
                    b = state.rows[second]
                    if a['person'] == b['person'] or profile(a) != profile(b) or b['person'] not in eligible[first]:
                        continue
                    for third in available_profiles[profile(a)]:
                        if inspections >= max_inspections:
                            stopped = True
                            break
                        inspections += 1
                        c = state.rows[third]
                        if (c['person'] in {a['person'], b['person']} or profile(a) != profile(c)
                                or c['person'] not in eligible[second] or a['person'] not in eligible[third]):
                            continue
                        if attempt([(first, b['person']), (second, c['person']), (third, a['person'])], cycle=True):
                            break
                        if trials >= max_trials or inspections >= max_inspections:
                            stopped = True
                            break
                    if improved or stopped:
                        break
                if improved or stopped:
                    break
        if not improved or stopped:
            break
    after = counts()
    search_steps = swaps + cycles
    swaps = cycles = 0
    # Per-profile holder counts are conserved, so the original-to-final changes
    # form balanced directed person flows. Decompose these into closed cycles;
    # intermediate revisits disappear and every assignment is recorded once.
    for aids in buckets.values():
        net = {aid: (aid, *originals[aid], state.rows[aid]['person'],
                     state.slot_unit[state.rows[aid]['slot'].id]) for aid in aids
               if originals[aid] != (state.rows[aid]['person'], state.slot_unit[state.rows[aid]['slot'].id])}
        remaining = set(net)
        while remaining:
            first = min(remaining, key=str)
            trail, seen, node = [], {}, net[first][1]
            while node not in seen:
                seen[node] = len(trail)
                edge = min((aid for aid in remaining if aid not in trail and net[aid][1] == node), key=str)
                trail.append(edge)
                node = net[edge][3]
            group = trail[seen[node]:]
            remaining.difference_update(group)
            swaps += int(len(group) == 2)
            cycles += int(len(group) > 2)
            if record_moves:
                first_move = len(planner.moves)
                planner.record('swap' if len(group) > 1 else 'move', [net[aid] for aid in group])
                for move in planner.moves[first_move:]:
                    move['reason'] = ('Duty-type mix refinement: reviewed original-to-final exchange; '
                        'individual totals, recorded hours, weekends, holidays, nights and extra-duty credits are unchanged.')
    mix_budget_exhausted = trials >= max_trials or planner.exhausted
    planner.exhausted = earlier_budget_exhausted or planner.exhausted
    return dict(status='proposal_refinement' if record_moves else 'offline_study_only',
                swaps=swaps, cycles=cycles, search_steps=search_steps, trials=trials, trial_limit=max_trials,
                inspections=inspections, inspection_limit=max_inspections,
                limit_reached=stopped or trials >= max_trials or inspections >= max_inspections,
                prior_stage_budget_exhausted=earlier_budget_exhausted,
                mix_work=planner.work-earlier_work, mix_budget_exhausted=mix_budget_exhausted,
                refusals=dict(refusals), before_score=round(score(before), 4), after_score=round(score(after), 4),
                duty_counts_preserved=dict(state.duties) == before_counts,
                extra_credits_preserved=dict(state.extra_count) == before_extra,
                profile_counts_preserved=profiles() == before_profiles,
                people=[dict(person_id=str(p), person=state.name(p), call_level=state.level[p], total=state.duties[p],
                             before={k: before[p, k] for k in types if before[p, k]},
                             after={k: after[p, k] for k in types if after[p, k]},
                             targets={k: round(targets[p, k], 3) for k in types if targets[p, k]},
                             eligible_types=sorted({state.rows[aid]['slot'].duty_type
                                                    for aid, allowed in eligible.items() if p in allowed})) for p in people],
                limitations=['Bounded pair and three-person exchanges, preserving burden profiles. '
                    'Targets use dated eligibility and available opportunities within movable duties; '
                    'fixed rows stay fixed; ledger-backed duties exchange only with each other. '
                    'No global optimum or infeasibility proof. '
                    'Reviewed Apply and independent clinical verification remain required.'])
