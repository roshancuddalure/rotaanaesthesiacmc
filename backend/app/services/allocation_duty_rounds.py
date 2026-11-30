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
    """How far a person's eligible type counts exceed the rounds rule (spread above one)."""
    values = [counts.get(kind, 0) for kind in eligible]
    return max(0, max(values) - min(values) - 1) if len(values) > 1 else 0


def rounds_cost(excess):
    """Exact objective value of one person's excess (see ``ROUND_UNITS``)."""
    if excess <= ROUND_UNITS:
        return excess * excess
    return ROUND_UNITS * ROUND_UNITS + (2 * ROUND_UNITS + 1) * (excess - ROUND_UNITS)


def add_rounds_cost(model, counts, top, *, exact=True):
    """Linear ``rounds_cost`` of the spread of the CP-SAT ``counts`` (two or more).

    ``exact`` makes the expression equal the cost for any fixed counts. When it
    is only minimised, pairwise lower bounds give the same optimum with a much
    tighter linear relaxation (``exact=False``).
    """
    excess = model.new_int_var(0, top, '')
    if exact:
        high, low = model.new_int_var(0, top, ''), model.new_int_var(0, top, '')
        model.add_max_equality(high, counts)
        model.add_min_equality(low, counts)
        model.add_max_equality(excess, [0, high - low - 1])
    else:
        for first in counts:
            for second in counts:
                if first is not second:
                    model.add(excess >= first - second - 1)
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


def greedy_penalty(type_counts, duty_type):
    """Ranking penalty for giving a person one more ``duty_type``.

    Only types the person already holds are compared, so a type they cannot do
    never counts against them. Fewer of this type, and this type being their
    least-held, rank first.
    """
    held = type_counts.get(duty_type, 0)
    lowest = min([held, *(count for count in type_counts.values() if count)])
    return min(GREEDY_CAP, REPEAT_WEIGHT * (held - lowest) + TYPE_WEIGHT * held)
