"""Shared definitions of the duty-type rounds rule (approved 30 November 2026).

Within a person's eligible duty types, a type repeats only when every other
eligible type is done for the round or impossible for them. It ranks after hard
rules and equal total counts, and before weekend, hours and night balance.
"""

# CP-SAT costs grow as excess squared for this many units, then linearly; the
# cost stays convex while keeping each model small.
ROUND_UNITS = 6
# Greedy ranking weights. All stay below one duty of total-count fairness
# (rota_candidates.EQUALITY_WEIGHT = 100,000), which keeps priority over rounds.
REPEAT_WEIGHT = 30_000  # per round ahead of this person's least-held type
TYPE_WEIGHT = 3_000  # per duty of this type already held
GREEDY_CAP = 90_000


def rounds_excess(counts, eligible):
    """Premature repeats: duties beyond one round ahead of the person's least-held eligible type.

    Every such duty counts, so each repeat moved to an unheld type is progress
    (counts 2,2,2,1,0 score 3, not just the worst gap of 1). Zero exactly when
    the eligible counts differ by at most one.
    """
    values = [counts.get(kind, 0) for kind in eligible]
    if len(values) < 2:
        return 0
    low = min(values)
    return sum(max(0, value - low - 1) for value in values)


def rounds_cost(excess):
    """Exact objective value of one person's excess (see ``ROUND_UNITS``)."""
    if excess <= ROUND_UNITS:
        return excess * excess
    return ROUND_UNITS * ROUND_UNITS + (2 * ROUND_UNITS + 1) * (excess - ROUND_UNITS)


def add_rounds_cost(model, counts, top, *, exact=True):
    """Linear ``rounds_cost`` of the ``rounds_excess`` of the CP-SAT ``counts`` (two or more).

    ``exact`` makes the expression equal the cost for any fixed counts. When it
    is only minimised, a free floor no higher than every count gives the same
    optimum (the cost falls as the floor rises) with a lighter model.
    """
    low = model.new_int_var(0, top, '')
    if exact:
        model.add_min_equality(low, counts)
    else:
        for count in counts:
            model.add(low <= count)
    repeats = []
    for count in counts:
        repeat = model.new_int_var(0, top, '')
        if exact:
            model.add_max_equality(repeat, [0, count - low - 1])
        else:
            model.add(repeat >= count - low - 1)
        repeats.append(repeat)
    top *= len(counts)
    excess = model.new_int_var(0, top, '')
    model.add(excess == sum(repeats))
    # Exact split: ordered units, and a tail only once every unit is used.
    units = [model.new_bool_var('') for _ in range(ROUND_UNITS)]
    for earlier, later in zip(units, units[1:]):
        model.add_implication(later, earlier)
    tail = model.new_int_var(0, top, '')
    model.add(sum(units) + tail == excess)
    model.add(tail <= top * units[-1])
    return sum((2 * n - 1) * unit for n, unit in enumerate(units, 1)) + (2 * ROUND_UNITS + 1) * tail


def add_convex(model, base, options, cost):
    """Ordered unary steps: an exact, LP-tight linear form of convex ``cost(base + sum(options))``,
    measured from ``cost(base)``."""
    steps = [model.new_bool_var('') for _ in options]
    for earlier, later in zip(steps, steps[1:]):
        model.add_implication(later, earlier)
    model.add(sum(options) == sum(steps))
    return sum((cost(base + n) - cost(base + n - 1)) * step for n, step in enumerate(steps, 1))


def greedy_penalty(type_counts, duty_type, eligible_types=None):
    """Ranking penalty for giving a person one more ``duty_type``.

    Zero-held eligible types count. An omitted eligibility set is a legacy
    fallback for callers with no scheduling context; all allocation paths supply
    the dated opportunity set. An ineligible type never creates a false deficit.
    """
    held = type_counts.get(duty_type, 0)
    kinds = set(type_counts) if eligible_types is None else set(eligible_types)
    kinds.add(duty_type)
    lowest = min(type_counts.get(kind, 0) for kind in kinds)
    return min(GREEDY_CAP, REPEAT_WEIGHT * (held - lowest) + TYPE_WEIGHT * held)


def type_fairness_vector(counts, eligible, *, targets=None, cohorts=None, scale=100):
    """Independent value of the shared type objectives (lower is better).

    First turns and worst peer disparity precede reducing the number of people
    outside rounds, then repeat severity. Opportunity targets centre peer gaps
    when availability or fixed duties differ. No ineligible zero is counted.
    """
    from collections import defaultdict
    peers = defaultdict(list)
    missing = outside = repeat = 0
    for person, kinds in eligible.items():
        values = {kind: counts.get((person, kind), 0) for kind in kinds}
        missing += sum(value == 0 for value in values.values())
        excess = rounds_excess(values, kinds)
        outside += bool(excess)
        repeat += rounds_cost(excess)
        for kind, value in values.items():
            target = 0 if targets is None else targets.get((person, kind), 0)
            peers[(None if cohorts is None else cohorts.get(person), kind)].append(
                value * scale - round(target * scale))
    worst = max((max(values) - min(values) for values in peers.values()), default=0)
    return missing, worst, outside, repeat


def add_type_fairness_terms(model, counts, eligible, top, *, targets=None, cohorts=None, scale=100):
    """Exact model expressions corresponding to the first three vector fields."""
    from collections import defaultdict
    zeros, outside, peers = [], [], defaultdict(list)
    target_bound = max((abs(round(value * scale)) for value in (targets or {}).values()), default=0)
    bound = max(1, top * scale + target_bound)
    for person, kinds in eligible.items():
        values = []
        for kind in kinds:
            count = counts.get((person, kind), 0)
            values.append(count)
            if isinstance(count, int):
                zero = int(count == 0)
            else:
                zero = model.new_bool_var('')
                model.add(count == 0).only_enforce_if(zero)
                model.add(count >= 1).only_enforce_if(zero.Not())
            zeros.append(zero)
            target = 0 if targets is None else targets.get((person, kind), 0)
            peers[(None if cohorts is None else cohorts.get(person), kind)].append(
                count * scale - round(target * scale))
        if len(values) > 1 and all(isinstance(value, int) for value in values):
            outside.append(int(max(values) - min(values) > 1))
        elif len(values) > 1:
            high, low = model.new_int_var(0, top, ''), model.new_int_var(0, top, '')
            model.add_max_equality(high, values)
            model.add_min_equality(low, values)
            bad = model.new_bool_var('')
            model.add(high - low >= 2).only_enforce_if(bad)
            model.add(high - low <= 1).only_enforce_if(bad.Not())
            outside.append(bad)
    gaps = []
    for values in peers.values():
        high, low = model.new_int_var(-bound, bound, ''), model.new_int_var(-bound, bound, '')
        model.add_max_equality(high, values)
        model.add_min_equality(low, values)
        gaps.append(high - low)
    worst = model.new_int_var(0, 2 * bound, '')
    model.add_max_equality(worst, gaps or [0])
    return [('type_first_turns', sum(zeros)), ('worst_type_disparity', worst),
            ('people_outside_type_rounds', sum(outside))]
