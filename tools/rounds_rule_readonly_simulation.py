"""Compare the previous and rounds-rule duty-type phases on one read-only snapshot.

Usage: railway variables --service Postgres --environment production --json |
       python tools/rounds_rule_readonly_simulation.py OUTPUT.json LEGACY_MIX.py [MONTH]

The database session is read-only (server enforced) and rolled back. Only
aggregate metrics are written; no names, identifiers or credentials.
"""
from collections import Counter, defaultdict
import importlib.util
import json
from pathlib import Path
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def spread(values):
    values = list(values)
    return max(values) - min(values) if values else 0


def metrics(state, eligible_types):
    from app.services.allocation_duty_mix import rounds_excess
    counts = Counter((r['person'], r['slot'].duty_type) for r in state.rows.values())
    people = sorted({p for group in state.members_by_level.values() for p in group}, key=str)
    excess = {p: rounds_excess({k: counts[p, k] for k in eligible_types[p]}, eligible_types[p]) for p in people}
    within = Counter(spread(counts[p, k] for k in eligible_types[p]) for p in people if len(eligible_types[p]) > 1)
    levels = {}
    for level, members in state.members_by_level.items():
        if len(members) < 2:
            continue
        def total(f):
            out = Counter()
            for r in state.rows.values():
                out[r['person']] += f(r['slot'])
            return [out[p] for p in members]
        type_spreads = {}
        for kind in sorted({k for p in members for k in eligible_types[p]}):
            holders = [counts[p, kind] for p in members if kind in eligible_types[p]]
            if len(holders) > 1:
                type_spreads[kind] = spread(holders)
        levels[level] = dict(
            members=len(members),
            duties_gap=spread(total(lambda s: 1)),
            hours_gap=round(spread(total(lambda s: (s.ends_at - s.starts_at).total_seconds())) / 3600, 2),
            weekend_gap=spread(total(lambda s: int(s.duty_date.weekday() >= 5))),
            night_gap=spread(total(lambda s: int(s.is_24hr or s.starts_at.hour >= 18
                                                 or s.ends_at.date() > s.starts_at.date()))),
            h24_gap=spread(total(lambda s: int(bool(s.is_24hr)))),
            worst_same_type_gap=max(type_spreads.values(), default=0),
            mean_same_type_gap=round(sum(type_spreads.values()) / len(type_spreads), 2) if type_spreads else 0)
    return dict(people=len(people),
                people_outside_rounds=sum(1 for v in excess.values() if v),
                rounds_shortfall_squares=sum(v * v for v in excess.values()),
                worst_rounds_excess=max(excess.values(), default=0),
                within_person_type_spread_histogram={str(k): v for k, v in sorted(within.items())},
                levels=levels)


def main():
    from sqlalchemy import create_engine, text
    from sqlalchemy.orm import Session
    from app.services import allocation_duty_mix as mix, balance_duties as balance
    output, legacy_source = map(Path, sys.argv[1:3])
    month = sys.argv[3] if len(sys.argv) > 3 else '2026-11'
    spec = importlib.util.spec_from_file_location('legacy_duty_mix', legacy_source)
    legacy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(legacy)
    current = mix.refine_duty_mix
    import os
    if os.environ.get('SIMULATE_SUNDAY_ALLOWED'):
        # In-memory only: lets the duty-type phase be compared on a month whose saved
        # Sunday duties predate the Sunday policy. No rule or duty is written.
        original_load = balance._load
        def load(*args, **kwargs):
            state = original_load(*args, **kwargs)
            for rule in state.rules.duty_rules:
                rule.allocate_on_sunday = True
            return state
        balance._load = load
    variables = json.loads(sys.stdin.read())
    url = variables['DATABASE_PUBLIC_URL'].replace('postgresql://', 'postgresql+psycopg://', 1)
    engine = create_engine(url, connect_args={'connect_timeout': 12,
        'options': '-c default_transaction_read_only=on -c statement_timeout=60000'})
    evidence = {'month': month, 'operational_writes': 0, 'identifiers_exported': False, 'runs': [],
                'simulated_sunday_allowed': bool(os.environ.get('SIMULATE_SUNDAY_ALLOWED'))}
    try:
        with Session(engine, autoflush=False) as db:
            db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'))
            assert db.scalar(text('SHOW transaction_read_only')) == 'on'
            evidence['database_enforced_readonly'] = True
            initial = balance._load(db, month)
            planner = balance._Planner(initial, balance.MAX_WORK)
            people = sorted({p for g in initial.members_by_level.values() for p in g}, key=str)
            eligible_types = defaultdict(set)
            for aid, row in initial.rows.items():
                if row['movable']:
                    for p in people:
                        if planner.structural_ok(p, aid) is None:
                            eligible_types[p].add(row['slot'].duty_type)
            evidence['saved'] = metrics(initial, eligible_types)
            for label, implementation in [('previous', legacy.refine_duty_mix), ('rounds_rule', current)]:
                stage = {'engine': label}
                def measured(*args, **kwargs):
                    kwargs.pop('reviewed', None) if label == 'previous' else None
                    started = perf_counter()
                    try:
                        return implementation(*args, **kwargs)
                    finally:
                        stage['duty_type_phase_seconds'] = round(perf_counter() - started, 2)
                mix.refine_duty_mix = measured
                print(json.dumps({'phase': 'planning', 'engine': label}), flush=True)
                started = perf_counter()
                plan, state = balance._plan(db, month)
                stage['total_seconds'] = round(perf_counter() - started, 2)
                stage['plan_hash'] = plan['plan_hash']
                stage['move_rows'] = len(plan['moves'])
                summary = plan['summary']['duty_mix_refinement']
                stage['phase_summary'] = {k: summary.get(k) for k in (
                    'swaps', 'cycles', 'trials', 'limit_reached', 'optimal', 'refusals', 'before_score',
                    'after_score', 'rounds_before', 'rounds_after', 'people_outside_rounds_before',
                    'people_outside_rounds_after', 'duty_counts_preserved', 'extra_credits_preserved',
                    'level_bounds', 'solver', 'refused_exchanges', 'round_exceptions_before',
                    'round_exceptions_after', 'supply_limited_after', 'method')}
                stage['final'] = metrics(state, eligible_types)
                stage['totals'] = sorted(Counter(r['person'] for r in state.rows.values()).values())
                evidence['runs'].append(stage)
                output.write_text(json.dumps(evidence, indent=2), encoding='utf-8')
                if label == 'rounds_rule':
                    again, _ = balance._plan(db, month)
                    evidence['rounds_rule_repeat_plan_hash_matches'] = again['plan_hash'] == plan['plan_hash']
                    replay, _ = balance._plan(db, month, reviewed_plan=json.loads(json.dumps(plan, default=str)))
                    evidence['rounds_rule_reviewed_replay_matches'] = replay['plan_hash'] == plan['plan_hash']
            a, b = evidence['runs']
            evidence['same_individual_totals'] = a['totals'] == b['totals']
            evidence['orm_dirty_count'], evidence['orm_new_count'] = len(db.dirty), len(db.new)
            db.rollback()
            evidence['rollback_complete'] = True
            evidence['status'] = 'ok'
    except Exception as exc:
        import traceback
        evidence.update(status='failed', error_class=type(exc).__name__,
                        error=traceback.format_exc().replace(str(variables.get('DATABASE_PUBLIC_URL')), '<redacted>'))
    finally:
        mix.refine_duty_mix = current
        engine.dispose()
        output.write_text(json.dumps(evidence, indent=2), encoding='utf-8')
    print(json.dumps({'status': evidence['status']}))


if __name__ == '__main__':
    main()
