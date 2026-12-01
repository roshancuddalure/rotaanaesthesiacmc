"""Preserve the achieved monthly count policy while repairing duty-type mix."""
EPS = 1e-6
SCALE = 1000


def count_fairness(counts, groups, shares):
    result = {}
    for level, people in groups.items():
        if not people:
            continue
        deviations = [counts.get(p, 0) - shares.get(p, 0) for p in people]
        result[level] = (sum(counts.get(p, 0) for p in people),
                         max(deviations) - min(deviations),
                         max(abs(v) for v in deviations), sum(v * v for v in deviations))
    return result


def count_fairness_preserved(counts, baseline, groups, shares):
    after = count_fairness(counts, groups, shares)
    return all(after[level][0] == values[0] and all(
        new <= old + EPS for new, old in zip(after[level][1:], values[1:]))
        for level, values in baseline.items())


def add_count_fairness_bounds(model, totals, original, groups, shares, top):
    """Integer model guard; full precision is checked again before transfer."""
    bound = max(1, top * SCALE + max((abs(round(v * SCALE)) for v in shares.values()), default=0))
    for people in groups.values():
        if not people:
            continue
        before = [original.get(p, 0) * SCALE - round(shares.get(p, 0) * SCALE) for p in people]
        deviations = [totals[p] * SCALE - round(shares.get(p, 0) * SCALE) for p in people]
        model.add(sum(totals[p] for p in people) == sum(original.get(p, 0) for p in people))
        high, low = model.new_int_var(-bound, bound, ''), model.new_int_var(-bound, bound, '')
        model.add_max_equality(high, deviations)
        model.add_min_equality(low, deviations)
        model.add(high - low <= max(before) - min(before))
        squares = []
        for expression in deviations:
            dev = model.new_int_var(-max(map(abs, before)), max(map(abs, before)), '')
            model.add(dev == expression)
            square = model.new_int_var(0, max(map(abs, before)) ** 2, '')
            model.add_multiplication_equality(square, [dev, dev])
            squares.append(square)
        model.add(sum(squares) <= sum(v * v for v in before))
