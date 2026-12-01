"""Rounds-rule duty-type balancing, with all clinical placement checks retained.

Approved rule (30 November 2026): within each person's eligible duty types, a
type repeats only when every other eligible type is done for the round or is
impossible for them (no reassignable duty, a hard rule, or supply). Across
people each type is spread as evenly as eligibility allows. Priority: hard
rules, equal total counts, this rule, then weekend/hours/night balance, which
may move only within the per-call-level bounds below (approved option "b").

An exact CP-SAT model chooses the final holders of movable duties. Each
person's total and extra-duty credit count stay fixed. Every change still goes
through the planner's transfer checks (leave, rest, limits, staffing, OT);
rejected exchanges become no-goods and the model is solved again. The applied
transfer steps are recorded so the reviewed Apply replays them exactly.
"""
from collections import Counter, defaultdict
from copy import deepcopy
from datetime import timedelta
import hashlib
from time import perf_counter
from types import SimpleNamespace
from uuid import UUID

from ortools.sat.python import cp_model

from app.services.allocation_duty_rounds import add_convex, add_rounds_cost, rounds_cost, rounds_excess

# Weekend, night, holiday and 24-hour counts may differ by this much within a
# call level (or by the gap already present, if larger); hours by 12 hours.
COUNT_TOLERANCE = 2
HOURS_TOLERANCE_MINUTES = 12 * 60
TIER_SECONDS = 4.0  # deterministic solver time per objective tier
MAX_ROUNDS = 4  # model solves; later solves exclude refused exchanges
# Larger months use neighbourhoods: the same exact model over a focus person and
# the people they could exchange with, repeated until a pass finds no improvement.
FULL_MODEL_OPTIONS = 4000  # holder choices; above this, neighbourhood search
NEIGHBOURHOOD_SIZE = 8
# Neighbourhood solves are wall-clock limited, so two previews of a large month may
# differ; Apply replays the reviewed transfer steps exactly and refuses on any change.
NEIGHBOURHOOD_SECONDS = 0.6
NEIGHBOURHOOD_BUDGET_SECONDS = 40.0
MAX_NEIGHBOURHOODS = 400
SCALE = 100  # fixed-point precision of fractional opportunity targets
METRICS = ('minutes', 'weekend', 'night', 'holiday', 'is_24hr')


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


def duties_conflict(a, b, min_gap_hours):
    """Two duties one person cannot both hold; mirrors ``extra_duty._duty_time_codes``."""
    if a.duty_date == b.duty_date and (a.blocks_same_day or b.blocks_same_day):
        return True
    if a.starts_at < b.ends_at and b.starts_at < a.ends_at:
        return True
    for x, y in ((a, b), (b, a)):
        if y.duty_date == x.duty_date - timedelta(days=1) and y.blocks_next_day:
            return True
        if x.is_24hr and x.ends_at <= y.starts_at and \
                (y.starts_at - x.ends_at).total_seconds() / 3600 < min_gap_hours:
            return True
    return False


def _cycles(edges):
    """Split ``{aid: (from, to)}`` with balanced people into closed cycles of aids."""
    remaining = set(edges)
    groups = []
    while remaining:
        first = min(remaining, key=str)
        trail, seen, node = [], {}, edges[first][0]
        while node not in seen:
            seen[node] = len(trail)
            edge = min((aid for aid in remaining if aid not in trail and edges[aid][0] == node), key=str)
            trail.append(edge)
            node = edges[edge][1]
        group = trail[seen[node]:]
        remaining.difference_update(group)
        groups.append(group)
    return groups


def _merge(base, later, changed_reason):
    """Fold this phase's moves onto earlier ones: one original-to-final entry per row."""
    result = [dict(move) for move in base]
    index = {move['assignment_id']: i for i, move in enumerate(result)}
    revisited = set()
    for move in later:
        i = index.get(move['assignment_id'])
        if i is None:
            index[move['assignment_id']] = len(result)
            result.append(dict(move))
            continue
        prior = result[i]
        if prior.get('extra_duty') or prior.get('record_id') is not None:
            raise ValueError('Duty-type refinement cannot revisit ledger-bearing rows')
        if prior['to_person_id'] != move['from_person_id'] or prior['to_unit_id'] != move['from_unit_id']:
            raise ValueError('Draft changes are not a continuous assignment chain')
        merged = dict(move)
        for key in ('from_person_id', 'from_person', 'from_unit_id', 'from_unit'):
            merged[key] = prior[key]
        result[i] = merged
        revisited.add(move['assignment_id'])
    changed_slots = {move['slot_id'] for move in later}
    later_ids = {move['assignment_id'] for move in later}
    out = []
    for move in result:
        if (move['from_person_id'], move['from_unit_id']) == (move['to_person_id'], move['to_unit_id']):
            continue
        aid = move['assignment_id']
        partners = set(move.get('swap_with', ()))
        # Swaps whose partner changed elsewhere, or that now start from an earlier
        # holder, are no longer a two-way exchange; Apply is atomic either way.
        if (aid not in later_ids and partners & changed_slots) or aid in revisited or (
                aid in later_ids and partners & {result[index[r]]['slot_id'] for r in revisited}):
            move.update(kind='move', swap_with=[], swap_duty_date=None, swap_duty_label=None)
            if aid in later_ids:
                move['reason'] = changed_reason
        move['cross_unit'] = move['from_unit_id'] != move['to_unit_id']
        out.append(move)
    assert len(out) == len({move['assignment_id'] for move in out})
    return out


def refine_duty_mix(state, *, planner=None, max_trials=4000, max_inspections=60000,
                    record_moves=True, reviewed=None, tier_seconds=TIER_SECONDS,
                    max_rounds=MAX_ROUNDS, full_model_options=FULL_MODEL_OPTIONS,
                    max_neighbourhoods=MAX_NEIGHBOURHOODS,
                    neighbourhood_budget_seconds=NEIGHBOURHOOD_BUDGET_SECONDS):
    from app.services import balance_duties as bd
    from app.services import extra_duty as ed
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
    rules, ctx = state.rules, state.ctx
    before_counts, before_extra = dict(state.duties), dict(state.extra_count)
    people = sorted({p for group in state.members_by_level.values() for p in group}, key=state.person_key)
    types = sorted({r['slot'].duty_type for r in state.rows.values()})

    def is_night(slot):
        return bool(slot.is_24hr or slot.starts_at.hour >= 18 or slot.ends_at.date() > slot.starts_at.date())

    # Slot attributes never change during a transfer; holders and units do.
    measure = {aid: {'minutes': int((row['slot'].ends_at - row['slot'].starts_at).total_seconds()) // 60,
                     'weekend': int(row['slot'].duty_date.weekday() >= 5),
                     'night': int(is_night(row['slot'])),
                     'holiday': int(row['slot'].duty_date.isoformat() in holidays),
                     'is_24hr': int(bool(row['slot'].is_24hr))}
               for aid, row in state.rows.items()}

    def counts():
        return Counter((r['person'], r['slot'].duty_type) for r in state.rows.values())

    def profiles():
        return Counter((r['person'], tuple(measure[aid].values()), bool(r.get('extra')))
                       for aid, r in state.rows.items())

    def metric_totals():
        totals = {m: Counter() for m in METRICS}
        for aid, row in state.rows.items():
            for m in METRICS:
                totals[m][row['person']] += measure[aid][m]
        return totals

    def level_gaps(totals):
        return {level: {m: max(totals[m][p] for p in members) - min(totals[m][p] for p in members)
                        for m in METRICS}
                for level, members in state.members_by_level.items() if members}

    def holders():
        return {aid: (row['person'], state.slot_unit[row['slot'].id]) for aid, row in state.rows.items()}

    def fingerprint(snapshot):
        text = '|'.join(f'{aid}:{p}:{u}' for aid, (p, u) in sorted(snapshot.items(), key=lambda i: str(i[0])))
        return hashlib.sha256(text.encode()).hexdigest()

    start = holders()
    baseline = fingerprint(start)
    before, before_profiles, before_totals = counts(), profiles(), metric_totals()
    before_gaps = level_gaps(before_totals)
    # Ordinary rows changed by earlier phases may be revisited: the constraints
    # below keep what those phases achieved. Ledger rows are revisited by no phase.
    movable = sorted((aid for aid, row in state.rows.items() if row['movable']
                      and not (row.get('extra') and row['slot'].id in planner.touched)), key=str)
    eligible, allowed = {}, {}
    for aid in movable:
        eligible[aid] = {p for p in people if planner.structural_ok(p, aid) is None}
        allowed[aid] = sorted(eligible[aid] | {state.rows[aid]['person']}, key=str)
    eligible_types = defaultdict(set)
    for aid in movable:
        for p in eligible[aid]:
            eligible_types[p].add(state.rows[aid]['slot'].duty_type)

    # Advisory opportunity targets (shown to reviewers and used as the second
    # objective): iterative proportional fitting fixes each person's movable
    # load and each type's demand over dated structural eligibility.
    targets = Counter(before)
    demand, loads, opportunities = Counter(), Counter(), Counter()
    for aid in movable:
        row = state.rows[aid]
        kind = row['slot'].duty_type
        demand[kind] += 1
        loads[row['person']] += 1
        targets[row['person'], kind] -= 1
    for aid in movable:
        kind = state.rows[aid]['slot'].duty_type
        for p in sorted(eligible[aid], key=str):
            if loads[p]:
                opportunities[p, kind] += 1
    matrix = {key: float(opportunities[key]) for key in
              sorted(opportunities, key=lambda key: (str(key[0]), key[1]))}
    targets.update(_fit_opportunity_targets(matrix, demand, loads))

    def score(counter):
        return sum((counter[p, kind] - targets[p, kind]) ** 2 for p in people for kind in types)

    def rounds_of(counter):
        return {p: rounds_excess({k: counter[p, k] for k in eligible_types[p]}, eligible_types[p])
                for p in people}

    level_of = {p: level for level, members in state.members_by_level.items() for p in members}
    window = ed._rest_window_days(rules)
    min_gap = ctx.min_gap_hours
    views = {}
    for aid in movable:
        slot = state.rows[aid]['slot']
        same_day, next_day = ed._block_flags(rules, slot, ctx.flag_cache)
        views[aid] = SimpleNamespace(duty_date=slot.duty_date, starts_at=slot.starts_at, ends_at=slot.ends_at,
                                     is_24hr=bool(slot.is_24hr), blocks_same_day=same_day,
                                     blocks_next_day=next_day)
    limits = rules.duty_count_limits

    def group_of(duty_type):
        rule = rules.duty_rules_by_key.get(duty_type)
        return rule.group if rule else duty_type

    # Rest/same-day conflicts do not depend on who holds what: cache them. A person
    # never holds a fixed and a movable row of one slot, so their fixed duties are
    # the entries on slots where they hold no movable row, unchanged by exchanges.
    fixed_days, fixed_conflict, pair_conflict = {}, {}, {}

    def blocked_by_fixed(aid, p):
        if p not in fixed_days:
            mine = {state.rows[r]['slot'].id for r in movable if state.rows[r]['person'] == p}
            days = defaultdict(list)
            for entry in ctx.entries_by_person.get(p, []):
                if entry.slot_id not in mine:
                    days[entry.duty_date].append(entry)
            fixed_days[p] = days
        if (aid, p) not in fixed_conflict:
            day = views[aid].duty_date
            fixed_conflict[aid, p] = any(duties_conflict(views[aid], entry, min_gap)
                                         for offset in range(-window, window + 1)
                                         for entry in fixed_days[p].get(day + timedelta(days=offset), ()))
        return fixed_conflict[aid, p]

    def conflicting(a, b):
        if (a, b) not in pair_conflict:
            pair_conflict[a, b] = (state.rows[a]['slot'].id == state.rows[b]['slot'].id
                                   or duties_conflict(views[a], views[b], min_gap))
        return pair_conflict[a, b]

    def solve(nogoods, report, members=None, seconds=tier_seconds, weighted=False):
        """Final holders for the movable rows (only those held by ``members``, exchanged
        among them, when given), or ``None`` without a witness."""
        active = [aid for aid in movable if members is None or state.rows[aid]['person'] in members]
        holder = {aid: state.rows[aid]['person'] for aid in active}
        options = {aid: [p for p in allowed[aid] if members is None or p in members] for aid in active}
        movable_keys = {(holder[aid], state.rows[aid]['slot'].id) for aid in active}
        model = cp_model.CpModel()
        x = {}
        for aid in active:
            for p in options[aid]:
                x[aid, p] = model.new_bool_var(f'x{len(x)}')
            model.add_exactly_one(x[aid, p] for p in options[aid])
        by_person = defaultdict(list)
        for (aid, p), var in x.items():
            by_person[p].append((aid, var))
        movable_load = Counter(holder.values())
        extra_load = Counter(holder[aid] for aid in active if state.rows[aid].get('extra'))
        persons = sorted(set(by_person) | set(movable_load), key=str)
        for p in persons:
            rows = by_person.get(p, [])
            model.add(sum(v for _, v in rows) == movable_load[p])
            model.add(sum(v for aid, v in rows if state.rows[aid].get('extra')) == extra_load[p])
        # Duty/rest conflicts with fixed duties (other months included) and between
        # movable duties. A conflict the person already holds is not made worse.
        for p in persons:
            rows = sorted(by_person.get(p, []), key=lambda item: (views[item[0]].starts_at, str(item[0])))
            for aid, var in rows:
                if holder[aid] != p and blocked_by_fixed(aid, p):
                    model.add(var == 0)
            for i, (a, va) in enumerate(rows):
                for b, vb in rows[i + 1:]:
                    if (views[b].duty_date - views[a].duty_date).days > window:
                        break
                    if holder[a] == p and holder[b] == p:
                        continue
                    if conflicting(a, b):
                        model.add(va + vb <= 1)
        # Monthly individual limits (campus limits depend on the unit and are
        # left to the transfer check). An existing excess may not grow.
        for p in persons:
            rows = by_person.get(p, [])
            seen, month = set(), []
            for entry in ctx.entries_by_person.get(p, []):
                if state.starts_on <= entry.duty_date <= state.ends_on and entry.key not in seen:
                    seen.add(entry.key)
                    month.append(entry)
            fixed_month = [e for e in month if (p, e.slot_id) not in movable_keys]
            held = [aid for aid in active if holder[aid] == p]
            checks = []
            if limits.max_24hr_per_month is not None:
                checks.append((limits.max_24hr_per_month, lambda s: bool(s.is_24hr)))
            if limits.max_weekend_24hr_per_month is not None:
                checks.append((limits.max_weekend_24hr_per_month,
                               lambda s: bool(s.is_24hr) and s.duty_date.weekday() >= 5))
            if limits.max_same_group_per_month is not None:
                for group in sorted({group_of(state.rows[aid]['slot'].duty_type) for aid, _ in rows}):
                    checks.append((limits.max_same_group_per_month,
                                   lambda s, g=group: group_of(s.duty_type) == g))
            for limit, predicate in checks:
                fixed = sum(1 for e in fixed_month if predicate(e))
                current = fixed + sum(1 for aid in held if predicate(state.rows[aid]['slot']))
                terms = [v for aid, v in rows if predicate(state.rows[aid]['slot'])]
                if terms:
                    model.add(fixed + sum(terms) <= max(limit, current))
        # Weekend, night, holiday, 24-hour and hours balance stay within bounds.
        fixed_metric = {m: Counter() for m in METRICS}
        fixed_type = Counter()
        active_set = set(active)
        for aid, row in state.rows.items():
            if aid not in active_set:
                for m in METRICS:
                    fixed_metric[m][row['person']] += measure[aid][m]
                fixed_type[row['person'], row['slot'].duty_type] += 1
        involved = {level_of.get(p) for p in persons}
        for level, level_members in sorted(state.members_by_level.items()):
            if len(level_members) < 2 or level not in involved:
                continue
            for m in METRICS:
                tolerance = HOURS_TOLERANCE_MINUTES if m == 'minutes' else COUNT_TOLERANCE
                bound = max(before_gaps[level][m], tolerance)
                exprs = [fixed_metric[m][p] + sum(measure[aid][m] * v for aid, v in by_person.get(p, []))
                         for p in level_members]
                top = sum(max(measure[aid][m], 0) for aid in active) + max(
                    (fixed_metric[m][p] for p in level_members), default=0)
                high, low = model.new_int_var(0, top, ''), model.new_int_var(0, top, '')
                for expr in exprs:
                    model.add(high >= expr)
                    model.add(low <= expr)
                model.add(high - low <= bound)
        for pairs in nogoods:
            if all(key in x for key in pairs):
                model.add(sum(x[key] for key in pairs) <= len(pairs) - 1)
        # Objective tiers: rounds shortfall, then opportunity-share deviation, then stability.
        rounds_terms, share_terms = [], []
        share_span = 0
        for p in persons:
            kinds = sorted(eligible_types.get(p, ()))
            rows = by_person.get(p, [])
            type_exprs = {}
            for kind in kinds:
                chosen_kind = [v for aid, v in rows if state.rows[aid]['slot'].duty_type == kind]
                count = model.new_int_var(fixed_type[p, kind], fixed_type[p, kind] + len(chosen_kind), '')
                model.add(count == fixed_type[p, kind] + sum(chosen_kind))
                type_exprs[kind] = count
                if chosen_kind:
                    goal = round(targets[p, kind] * SCALE)
                    cost = (lambda c, goal=goal: (c * SCALE - goal) ** 2)
                    base = fixed_type[p, kind]
                    share_terms.append(add_convex(model, base, chosen_kind, cost))
                    share_span += max(abs(cost(base + n) - cost(base)) for n in range(len(chosen_kind) + 1))
            if len(type_exprs) > 1:
                top = max(fixed_type[p, k] for k in kinds) + len(rows)
                rounds_terms.append(add_rounds_cost(model, list(type_exprs.values()), top, exact=False))
        changes = sum(1 - x[aid, start[aid][0]] for aid in active if (aid, start[aid][0]) in x)
        solver = cp_model.CpSolver()
        solver.parameters.num_search_workers = 1
        solver.parameters.random_seed = 7
        solver.parameters.max_time_in_seconds = seconds * 15

        def hint_all():
            # A complete hint gives every tier a feasible start; holder choices
            # alone leave the auxiliary counts for the search to rediscover.
            model.clear_hints()
            for index in range(len(model.proto.variables)):
                var = model.get_int_var_from_proto_index(index)
                model.add_hint(var, solver.value(var))

        # The current holders are a feasible witness: complete it with every
        # auxiliary value (all follow from the holders, so this solve is immediate).
        witness = model.clone()
        for (aid, p), var in x.items():
            witness.add(witness.get_bool_var_from_proto_index(var.index) == int(holder[aid] == p))
        solver.parameters.max_deterministic_time = max(seconds, 1.0)
        status = solver.solve(witness)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            report.append(dict(tier='current_holders', status=solver.status_name(status)))
            return None
        hint_all()
        solver.parameters.max_deterministic_time = seconds
        tiers = [('rounds_shortfall', sum(rounds_terms)), ('type_share_deviation', sum(share_terms)),
                 ('changed_holders', changes)]
        if weighted:
            # One solve with the same priority: each weight exceeds the whole range
            # of everything after it. Small models solve faster without presolve.
            share_weight = len(active) + 1
            rounds_weight = 2 * share_span * share_weight + share_weight
            tiers = [('weighted_rounds_share_changes',
                      rounds_weight * sum(rounds_terms) + share_weight * sum(share_terms) + changes)]
            solver.parameters.cp_model_presolve = False
            solver.parameters.clear_max_deterministic_time()
            solver.parameters.max_time_in_seconds = seconds
        chosen = None
        for name, expression in tiers:
            model.minimize(expression)
            status = solver.solve(model)
            if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
                report.append(dict(tier=name, status=solver.status_name(status)))
                break
            value = round(solver.objective_value)
            report.append(dict(tier=name, value=value, proven=status == cp_model.OPTIMAL))
            chosen = {aid: next(p for p in options[aid] if solver.value(x[aid, p])) for aid in active}
            model.add(expression <= value)
            hint_all()
        return chosen

    option_count = Counter((p, state.rows[aid]['slot'].duty_type) for aid in movable for p in eligible[aid])
    type_slots = Counter(row['slot'].duty_type for row in state.rows.values())
    type_people = Counter(kind for p in people for kind in eligible_types[p])

    def pressure(p, counter, lowest):
        """Repeated types with more duties than eligible people: their holders must repeat them."""
        parts = [f'{kind} has {type_slots[kind]} duties for {type_people[kind]} eligible people '
                 f'({type_slots[kind] / type_people[kind]:.1f} each)'
                 for kind in sorted(eligible_types[p]) if counter[p, kind] >= lowest + 2
                 and type_slots[kind] > type_people[kind]]
        return ('; '.join(parts) + ', so the people who can do it must repeat it. ') if parts else ''

    def round_status(p, counter, holder_of):
        """``(exception, note)`` for one person; both ``None`` within the rounds rule.

        A shortest type is used up when every reassignable duty of it they could take
        is held by someone with at most one more of it: moving it only moves the gap.
        Otherwise the shortfall is an exception that names its causes.
        """
        excess = rounds_excess({k: counter[p, k] for k in eligible_types[p]}, eligible_types[p])
        if not excess:
            return None, None
        lowest = min(counter[p, k] for k in eligible_types[p])
        exhausted, parts = True, []
        for kind in sorted(k for k in eligible_types[p] if counter[p, k] == lowest):
            richer = sum(1 for aid in movable if state.rows[aid]['slot'].duty_type == kind and p in eligible[aid]
                         and holder_of[aid] != p and counter[holder_of[aid], kind] > counter[p, kind] + 1)
            exhausted = exhausted and not richer
            parts.append(f'{kind}: {counter[p, kind]} held; {option_count[p, kind]} reassignable '
                         f'{kind} dut{"y was" if option_count[p, kind] == 1 else "ies were"} open to them'
                         + (f', {richer} held by people with at least two more' if richer else ''))
        if exhausted:
            return None, ('; '.join(parts) + '. Every one they could take is held by someone with no more '
                          'than one more of it, so the type is used up for this round.')
        reason = (pressure(p, counter, lowest) + '; '.join(parts) + '. Those exchanges are blocked by rest, '
                  'same-day, monthly-limit or staffing rules, by the weekend/night/hours bounds, or by '
                  'the repeats above.')
        if not proven:
            reason += ' The search stopped at its limit, so a better arrangement may exist.'
        return reason, None

    trials = 0
    refusals = Counter()
    solves, steps, failed_cycles = [], [], []
    search_enabled = bool(movable) and max_trials > 0 and max_inspections > 0
    inspections = sum(len(allowed[aid]) for aid in movable) if search_enabled else 0
    neighbourhood_search = inspections > full_model_options
    proven = False
    neighbourhoods = 0

    def place(chosen):
        """Apply ``chosen`` through the planner; refused complete cycles are returned."""
        nonlocal trials
        changed = [(aid, p) for aid, p in sorted(chosen.items(), key=lambda i: str(i[0]))
                   if p != state.rows[aid]['person']]
        if not changed:
            return []
        trials += 1
        ok, code, placed = planner.transfer(changed)
        if ok:
            planner.touched.update(state.rows[aid]['slot'].id for aid, *_ in placed)
            steps.append([[str(aid), str(p)] for aid, p in changed])
            return []
        refusals[code or 'no_safe_exchange'] += 1
        # Apply complete cycles one at a time; retry refused ones while others progress.
        edges = {aid: (state.rows[aid]['person'], p) for aid, p in changed}
        batches = [[(aid, chosen[aid]) for aid in group] for group in _cycles(edges)]
        progress = True
        while batches and progress:
            progress, pending = False, []
            for batch in batches:
                if trials >= max_trials or planner.exhausted:
                    pending.append(batch)
                    continue
                trials += 1
                ok, code, placed = planner.transfer(batch)
                if ok:
                    planner.touched.update(state.rows[aid]['slot'].id for aid, *_ in placed)
                    steps.append([[str(aid), str(p)] for aid, p in batch])
                    progress = True
                else:
                    refusals[code or 'no_safe_exchange'] += 1
                    pending.append(batch)
            batches = pending
        failed_cycles.extend(batches)
        return batches

    def objective():
        current = counts()
        excess = rounds_of(current)
        return (sum(rounds_cost(excess[p]) for p in people),
                sum((current[p, k] * SCALE - round(targets[p, k] * SCALE)) ** 2
                    for p in people for k in eligible_types[p]))

    def partners(focus, current):
        """People who could exchange usefully with ``focus``: they hold the types the
        focus person is shortest of (and may take), or could take their surplus."""
        kinds = eligible_types[focus]
        values = {k: current[focus, k] for k in kinds}
        lacking = {k for k in kinds if values[k] == min(values.values())} if values else set()
        surplus = {k for k in kinds if values[k] == max(values.values())} if values else set()
        give, take = Counter(), Counter()
        for aid in movable:
            row = state.rows[aid]
            holder, kind = row['person'], row['slot'].duty_type
            if holder != focus and kind in lacking and focus in eligible[aid]:
                give[holder] += 1
            if holder == focus and kind in surplus:
                for p in eligible[aid]:
                    if p != focus:
                        take[p] += 1
        ranked = sorted((p for p in set(give) | set(take) if p in level_of),
                        key=lambda p: (-(give[p] > 0 and take[p] > 0), -(give[p] + take[p]), state.person_key(p)))
        return [focus, *ranked[:NEIGHBOURHOOD_SIZE - 1]]

    def exchange_search(deadline):
        """Fast targeted exchanges before the neighbourhood solves: for each person
        outside the rounds rule, a pair swap or three-person rotation that gives
        them a type they are short of. Each candidate is screened here (rest,
        bounds, objective) and then checked in full by the planner's transfer."""
        nonlocal trials
        current = counts()
        totals = metric_totals()
        held = defaultdict(set)
        for aid in movable:
            held[state.rows[aid]['person']].add(aid)
        refused = set()  # exchanges the planner refused are not retried

        goals = {p: [(k, round(targets[p, k] * SCALE)) for k in sorted(eligible_types[p])] for p in people}

        def person_cost(p):
            values = {k: current[p, k] for k in eligible_types[p]}
            return (rounds_cost(rounds_excess(values, eligible_types[p])),
                    sum((current[p, k] * SCALE - goal) ** 2 for k, goal in goals.get(p, ())))

        def fits(p, incoming, outgoing):
            if blocked_by_fixed(incoming, p):
                return False
            return not any(other != outgoing and conflicting(*sorted((incoming, other), key=str))
                           for other in held[p] if abs((views[other].duty_date - views[incoming].duty_date).days) <= window)

        def bounds_ok(changes):
            # changes: {person: Counter(metric delta)}; levels stay within their bounds.
            for level in {level_of.get(p) for p in changes}:
                level_members = state.members_by_level.get(level, [])
                if len(level_members) < 2:
                    continue
                for m in METRICS:
                    values = [totals[m][q] + changes.get(q, {}).get(m, 0) for q in level_members]
                    tolerance = HOURS_TOLERANCE_MINUTES if m == 'minutes' else COUNT_TOLERANCE
                    if max(values) - min(values) > max(before_gaps[level][m], tolerance):
                        return False
            return True

        def attempt(pairs, feasible):
            """``pairs``: [(aid, to)]. Apply if it improves the objective, then passes the
            ``feasible`` screen (rest), the bounds and the planner's full transfer."""
            nonlocal trials
            key = tuple(sorted((str(aid), str(to)) for aid, to in pairs))
            if key in refused:
                return False
            people_touched = {state.rows[aid]['person'] for aid, _ in pairs} | {to for _, to in pairs}
            before_cost = [person_cost(p) for p in people_touched]
            changes = defaultdict(Counter)
            for aid, to in pairs:
                frm, kind = state.rows[aid]['person'], state.rows[aid]['slot'].duty_type
                current[frm, kind] -= 1
                current[to, kind] += 1
                for m in METRICS:
                    changes[frm][m] -= measure[aid][m]
                    changes[to][m] += measure[aid][m]
            after_cost = [person_cost(p) for p in people_touched]
            better = (sum(c[0] for c in after_cost), sum(c[1] for c in after_cost)) < (
                sum(c[0] for c in before_cost), sum(c[1] for c in before_cost))
            ok = better and feasible() and bounds_ok(changes) and trials < max_trials and not planner.exhausted
            if ok:
                trials += 1
                ok, code, placed = planner.transfer(pairs)
                if not ok:
                    refusals[code or 'no_safe_exchange'] += 1
                    refused.add(key)
            if not ok:
                for aid, to in pairs:
                    frm, kind = state.rows[aid]['person'], state.rows[aid]['slot'].duty_type
                    current[frm, kind] += 1
                    current[to, kind] -= 1
                return False
            for aid, frm, _ub, to, _ua in placed:
                held[frm].discard(aid)
                held[to].add(aid)
                for m in METRICS:
                    totals[m][frm] -= measure[aid][m]
                    totals[m][to] += measure[aid][m]
            planner.touched.update(state.rows[aid]['slot'].id for aid, *_ in placed)
            steps.append([[str(aid), str(to)] for aid, to in pairs])
            return True

        exchanges, improved = 0, True
        while improved and perf_counter() < deadline and trials < max_trials and not planner.exhausted:
            improved = False
            excess = rounds_of(current)
            for p in sorted((q for q in people if excess[q]), key=lambda q: (-excess[q], state.person_key(q))):
                if perf_counter() >= deadline:
                    break
                values = {k: current[p, k] for k in eligible_types[p]}
                if not rounds_excess(values, eligible_types[p]):
                    continue
                low, high = min(values.values()), max(values.values())
                surplus = sorted(aid for aid in held[p] if values.get(state.rows[aid]['slot'].duty_type) == high)
                wanted = sorted((aid for aid in movable if values.get(state.rows[aid]['slot'].duty_type) == low
                                 and state.rows[aid]['person'] != p and p in eligible[aid]),
                                key=lambda aid: (-current[state.rows[aid]['person'], state.rows[aid]['slot'].duty_type],
                                                 str(aid)))
                done = False
                for b in wanted:
                    q = state.rows[b]['person']
                    for a in surplus:
                        if state.rows[a].get('extra') != state.rows[b].get('extra') or q not in eligible[a]:
                            continue
                        if attempt([(a, q), (b, p)], lambda: fits(p, b, a) and fits(q, a, b)):
                            done = True
                            break
                    if done or perf_counter() >= deadline:
                        break
                    # Rotation: q gives b to p, p gives a to r, r gives c to q.
                    for a in surplus:
                        if state.rows[a].get('extra') != state.rows[b].get('extra') or not fits(p, b, a):
                            continue
                        for r in sorted(eligible[a] - {p, q}, key=str):
                            if blocked_by_fixed(a, r):
                                continue
                            for c in sorted(held[r], key=str):
                                if state.rows[c].get('extra') != state.rows[a].get('extra') or q not in eligible[c]:
                                    continue
                                if attempt([(b, p), (a, r), (c, q)], lambda: fits(q, c, b) and fits(r, a, c)):
                                    done = True
                                    break
                            if done:
                                break
                        if done or perf_counter() >= deadline:
                            break
                    if done or perf_counter() >= deadline:
                        break
                if done:
                    exchanges += 1
                    improved = True
        return exchanges

    if reviewed is not None:
        if reviewed.get('baseline_fingerprint') != baseline:
            raise ValueError('Reviewed duty-type baseline changed')
        for step in reviewed.get('reviewed_steps', []):
            pairs = [(UUID(aid), UUID(person)) for aid, person in step]
            ok, code, placed = planner.transfer(pairs)
            if not ok:
                raise ValueError('Reviewed duty-type exchange failed current canonical checks: ' + str(code))
            planner.touched.update(state.rows[aid]['slot'].id for aid, *_ in placed)
            steps.append(step)
    elif search_enabled and not neighbourhood_search:
        nogoods = []
        for round_index in range(max_rounds):
            report = []
            chosen = solve(nogoods, report)
            solves.append(dict(round=round_index + 1, tiers=report))
            if chosen is None:
                break
            if all(p == state.rows[aid]['person'] for aid, p in chosen.items()):
                proven = all(item.get('proven') for item in report)
                break
            refused = place(chosen)
            if not refused:
                proven = all(item.get('proven') for item in report)
                break
            nogoods.extend(refused)
            if trials >= max_trials or planner.exhausted:
                break
    elif search_enabled:
        nogoods, tried = [], set()
        improved = True
        deadline = perf_counter() + neighbourhood_budget_seconds
        # Fast targeted exchanges first; exact neighbourhoods use any time left once
        # they stop finding improvements.
        local_exchanges = exchange_search(deadline)

        def budget_left():
            return (neighbourhoods < max_neighbourhoods and trials < max_trials and not planner.exhausted
                    and perf_counter() < deadline)

        while improved and budget_left():
            improved = False
            current = counts()
            excess = rounds_of(current)
            deviation = {p: max((abs(current[p, k] - targets[p, k]) for k in eligible_types[p]), default=0)
                         for p in people}
            focus_order = sorted((p for p in people if excess[p] or deviation[p] > 1 + 1e-9),
                                 key=lambda p: (-excess[p], -deviation[p], state.person_key(p)))
            for focus in focus_order:
                if not budget_left():
                    break
                current = counts()
                members = partners(focus, current)
                held = tuple(sorted((str(aid), str(state.rows[aid]['person'])) for aid in movable
                                    if state.rows[aid]['person'] in members))
                key = (frozenset(members), held)
                if len(members) < 2 or key in tried:
                    continue
                tried.add(key)
                neighbourhoods += 1
                before_value = objective()
                report = []
                chosen = solve(nogoods, report, members=set(members), seconds=NEIGHBOURHOOD_SECONDS,
                               weighted=True)
                if chosen is None or all(p == state.rows[aid]['person'] for aid, p in chosen.items()):
                    continue
                nogoods.extend(place(chosen))
                if objective() < before_value:
                    improved = True
        solves.append(dict(local_exchanges=local_exchanges, neighbourhoods=neighbourhoods,
                           refused_exchanges=len(failed_cycles), budget_reached=not budget_left()))
        final_counts, final_holder = counts(), {aid: state.rows[aid]['person'] for aid in movable}
        proven = not any(round_status(p, final_counts, final_holder)[0] for p in people)
    after, after_totals = counts(), metric_totals()
    after_gaps = level_gaps(after_totals)
    assert dict(state.duties) == before_counts
    assert dict(state.extra_count) == before_extra
    final = holders()
    net = {aid: (aid, *start[aid], *final[aid]) for aid in movable if start[aid] != final[aid]}
    swaps = cycles = 0
    changed_reason = ('Duty-type rounds: each person works through every duty type they are eligible for '
                      'before repeating one. Individual totals and extra-duty credits are unchanged; weekend, '
                      'night, holiday, 24-hour and hours balance stay within the call-level bounds.')
    if net:
        base_moves = list(planner.moves)
        groups = _cycles({aid: (item[1], item[3]) for aid, item in net.items()})
        for group in groups:
            swaps += int(len(group) == 2)
            cycles += int(len(group) > 2)
            if record_moves:
                first_move = len(planner.moves)
                planner.record('swap' if len(group) > 1 else 'move', [net[aid] for aid in group])
                for move in planner.moves[first_move:]:
                    move['reason'] = changed_reason
            else:
                planner.touched.update(state.rows[aid]['slot'].id for aid in group)
        if record_moves:
            planner.moves = _merge(base_moves, planner.moves[len(base_moves):], changed_reason)
            planner.swaps += len(groups)
    rounds_before, rounds_after = rounds_of(before), rounds_of(after)
    mix_budget_exhausted = trials >= max_trials or planner.exhausted
    planner.exhausted = earlier_budget_exhausted or planner.exhausted

    start_holder = {aid: start[aid][0] for aid in movable}
    final_holder = {aid: state.rows[aid]['person'] for aid in movable}
    status_before = {p: round_status(p, before, start_holder) for p in people}
    status_after = {p: round_status(p, after, final_holder) for p in people}

    status = 'replayed_review' if reviewed is not None else (
        'proposal_refinement' if record_moves else 'offline_study_only')
    result = dict(
        status=status, rule='rounds', swaps=swaps, cycles=cycles, search_steps=len(steps),
        trials=trials, trial_limit=max_trials, inspections=inspections, inspection_limit=max_inspections,
        limit_reached=bool(search_enabled and not proven) or mix_budget_exhausted,
        method='neighbourhoods' if neighbourhood_search else 'exact_model', neighbourhoods=neighbourhoods,
        optimal=proven, prior_stage_budget_exhausted=earlier_budget_exhausted,
        mix_work=planner.work - earlier_work, mix_budget_exhausted=mix_budget_exhausted,
        refusals=dict(refusals), refused_exchanges=len(failed_cycles),
        before_score=round(score(before), 4), after_score=round(score(after), 4),
        rounds_before=sum(v * v for v in rounds_before.values()),
        rounds_after=sum(v * v for v in rounds_after.values()),
        people_outside_rounds_before=sum(1 for v in rounds_before.values() if v),
        people_outside_rounds_after=sum(1 for v in rounds_after.values() if v),
        round_exceptions_before=sum(1 for v in status_before.values() if v[0]),
        round_exceptions_after=sum(1 for v in status_after.values() if v[0]),
        supply_limited_after=sum(1 for v in status_after.values() if v[1]),
        duty_counts_preserved=dict(state.duties) == before_counts,
        extra_credits_preserved=dict(state.extra_count) == before_extra,
        profile_counts_preserved=profiles() == before_profiles,
        level_bounds=[dict(call_level=level, **{
            f'{m}_gap_before': before_gaps[level][m] for m in METRICS}, **{
            f'{m}_gap_after': after_gaps[level][m] for m in METRICS}, **{
            f'{m}_gap_bound': max(before_gaps[level][m], HOURS_TOLERANCE_MINUTES if m == 'minutes'
                                  else COUNT_TOLERANCE) for m in METRICS})
            for level in sorted(before_gaps, key=bd._level_order)],
        solver=solves, baseline_fingerprint=baseline, reviewed_steps=steps,
        people=[dict(person_id=str(p), person=state.name(p), call_level=state.level[p], total=state.duties[p],
                     before={k: before[p, k] for k in types if before[p, k]},
                     after={k: after[p, k] for k in types if after[p, k]},
                     targets={k: round(targets[p, k], 3) for k in types if targets[p, k]},
                     eligible_types=sorted(eligible_types[p]),
                     rounds_before=rounds_before[p], rounds_after=rounds_after[p],
                     round_exception=status_after[p][0], round_note=status_after[p][1]) for p in people],
        limitations=['Rounds rule: within each person\'s eligible duty types, a type repeats only when the '
                     'others are done for the round or impossible for them. Each person\'s total duties and '
                     'extra-duty credits stay fixed. Weekend, night, holiday and 24-hour counts may differ by '
                     f'up to {COUNT_TOLERANCE} within a call level (or the existing gap, if larger) and hours by '
                     f'up to {HOURS_TOLERANCE_MINUTES // 60} (or the existing gap). Fixed rows stay fixed; '
                     'ledger-backed duties exchange only with each other. Reviewed Apply and independent '
                     'clinical verification remain required.'])
    if reviewed is not None:
        # The reviewed witness is authoritative; report it unchanged once it validates.
        replayed = deepcopy(reviewed)
        if (replayed.get('swaps'), replayed.get('cycles')) != (swaps, cycles):
            raise ValueError('Reviewed duty-type exchanges no longer match')
        return replayed
    return result
