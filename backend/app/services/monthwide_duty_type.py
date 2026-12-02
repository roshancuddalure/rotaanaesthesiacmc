"""Bounded whole-month CP-SAT search with explicit, honestly labelled gap probes.

The caller owns the clinical model and validates returned holders canonically.
An infeasible probe proves only infeasibility of its supplied model/policy; a
time limit is never reported as impossibility. No constraints are relaxed here.
"""
from time import perf_counter

from ortools.sat.python import cp_model


def solve_monthwide(model, x, options, tiers, *, holder, seconds,
                    gap_expression, gap_scale=100, report=None):
    """Return best model witness, probing raw peer gaps one and two first.

``tiers`` is an ordered list of (name, integer expression). Each completed
priority is bounded before the next starts. A FEASIBLE priority is an achieved
bound, not a proved optimum. ``report`` contains serializable solver evidence.
"""
    from app.services.balance_progress import note
    report = report if report is not None else []
    started = perf_counter()
    deadline = started + max(0.0, seconds)
    active_model = model.clone()
    active_model.clear_hints()
    for key, var in x.items():
        active_model.add_hint(active_model.get_bool_var_from_proto_index(var.index),
                              int(holder[key[0]] == key[1]))
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 7
    chosen = None

    def run(candidate, allowance, *, tier, gap=None):
        remaining = deadline - perf_counter()
        if remaining <= 0:
            return None
        solver.parameters.max_time_in_seconds = max(.001, min(remaining, allowance))
        note(f"Whole-month search: testing a duty-type gap of {gap}." if gap is not None else "Whole-month search: improving " + tier.replace("_", " ") + ".")
        tick = perf_counter()
        status = solver.solve(candidate)
        item = dict(tier=tier, gap=gap, status=solver.status_name(status),
                    scope='whole_month_holder_model', seconds=round(perf_counter() - tick, 4))
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            item['proven'] = status == cp_model.OPTIMAL
            if candidate.has_objective():
                item.update(value=round(solver.objective_value),
                            best_bound=solver.best_objective_bound)
        report.append(item)
        return status

    def save_witness(candidate):
        candidate.clear_hints()
        for index in range(len(candidate.proto.variables)):
            var = candidate.get_int_var_from_proto_index(index)
            candidate.add_hint(var, solver.value(var))
        return {aid: next(p for p in choices if solver.value(x[aid, p]))
                for aid, choices in options.items()}

    # Successful feasibility probes are witnesses, not optimized objectives.
    # Keep the cap only after finding a witness. UNKNOWN never rules it out.
    for gap in (1, 2):
        candidate = active_model.clone()
        candidate.add(gap_expression <= gap * gap_scale)
        status = run(candidate, max(.001, seconds * .18), tier='gap_feasibility', gap=gap)
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            chosen = save_witness(candidate)
            active_model = candidate
            break
    for index, (name, expression) in enumerate(tiers):
        remaining = deadline - perf_counter()
        if remaining <= 0:
            break
        active_model.minimize(expression)
        # Earlier priorities receive more time. Every lower priority has an
        # explicit bound retaining the best achieved upper bound above it.
        allowance = remaining if index == len(tiers) - 1 else remaining / min(3, len(tiers) - index)
        status = run(active_model, allowance, tier=name)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            break
        chosen = save_witness(active_model)
        active_model.add(expression <= round(solver.objective_value))
    return chosen
