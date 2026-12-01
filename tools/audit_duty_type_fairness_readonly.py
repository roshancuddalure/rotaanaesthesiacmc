"""Compare approved type-fairness changes on one server-enforced read-only snapshot.

Exports aggregate evidence only. Never Apply, publish, change rules or write rota
records. Railway secrets remain in subprocess memory, never logs or output files.
"""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
PROJECT = '680ef8b0-49be-47cb-a707-3ef9ce1786f5'
DATABASE = 'c3639a13-b1bb-40c1-b46b-e27fe2f616d8'
WEB = '64dc4764-bd8f-47f5-bb05-a54694d46629'


def variables(service):
    result = subprocess.run([shutil.which('railway') or 'railway', 'variables', '--project', PROJECT, '--service', service,
        '--environment', 'production', '--json'], capture_output=True, check=True, text=True)
    return json.loads(result.stdout)


def source_hash():
    names = ('allocation_duty_mix', 'allocation_duty_rounds', 'duty_type_opportunities',
             'duty_count_fairness', 'duty_type_search_score', 'balance_duties', 'rota_candidates', 'extra_duty',
             'allocation_objective_model', 'allocation_objectives', 'rota_optimizer')
    return hashlib.sha256(b''.join((ROOT / f'backend/app/services/{name}.py').read_bytes()
                                  for name in names)).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--month', default='2026-11')
    parser.add_argument('--baseline', default='1cd4e30')
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    if not re.fullmatch(r'[0-9a-f]{7,40}', args.baseline):
        parser.error('baseline must be a commit hash')
    initial_hash = source_hash()
    runtime = variables(WEB)
    os.environ['OT_CALENDAR_ENABLED'] = runtime.get('OT_CALENDAR_ENABLED', 'false')
    credentials = variables(DATABASE)
    del runtime
    from sqlalchemy import create_engine, text
    from sqlalchemy.orm import Session
    from app.core.config import settings
    from app.services import allocation_duty_mix as mix, balance_duties as balance
    from app.services.duty_type_opportunities import opportunity_index
    from app.services.allocation_duty_rounds import type_fairness_vector
    from app.services.extra_duty_verify import load_month_state
    from app.services.rota_rules import read_phase_one_rules

    original_mix = mix.refine_duty_mix
    baseline_file = ROOT / 'Debug/duty-type-baseline-mix.py'
    baseline_file.write_bytes(subprocess.check_output(['git', 'show',
        args.baseline + ':backend/app/services/allocation_duty_mix.py'], cwd=ROOT))
    spec = importlib.util.spec_from_file_location('audit_baseline_type_mix', baseline_file)
    legacy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(legacy)
    url = credentials['DATABASE_PUBLIC_URL'].replace('postgresql://', 'postgresql+psycopg://', 1)
    del credentials
    engine = create_engine(url, connect_args={'connect_timeout': 12,
        'options': '-c default_transaction_read_only=on -c statement_timeout=60000'})
    del url
    report = dict(at=datetime.now(timezone.utc).isoformat(), month=args.month,
        baseline_commit=args.baseline, candidate_source_hash=initial_hash, operational_writes=0,
        identifiers_exported=False, ot_guard_enabled=settings.ot_calendar_enabled, runs=[])
    try:
        with Session(engine, autoflush=False) as db:
            db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'))
            assert db.scalar(text('SHOW transaction_read_only')) == 'on'
            report['database_enforced_readonly'] = True
            initial = balance._load(db, args.month, rules=read_phase_one_rules(db))
            planner = balance._Planner(initial, balance.MAX_WORK)
            people = {p for members in initial.members_by_level.values() for p in members}
            eligible = opportunity_index([(aid, row['slot']) for aid, row in initial.rows.items()],
                people, lambda p, aid: planner.structural_ok(p, aid) is None)
            cohorts = {p: level for level, members in initial.members_by_level.items() for p in members}

            def metrics(state):
                counts = Counter((r['person'], r['slot'].duty_type) for r in state.rows.values())
                first, worst, outside, repeat = type_fairness_vector(counts, eligible, cohorts=cohorts)
                levels = {}
                for level, members in state.members_by_level.items():
                    totals = [state.duties.get(p, 0) for p in members]
                    deviations = [state.dev(p) for p in members]
                    if totals:
                        levels[level] = dict(minimum=min(totals), maximum=max(totals),
                            target_gap=max(deviations)-min(deviations),
                            squared_target_deviation=sum(v*v for v in deviations))
                return dict(assignment_rows=len(state.rows), first_turn_misses=first,
                    worst_raw_type_disparity=worst/100, people_outside_raw_rounds=outside,
                    repeat_cost=repeat, levels=levels)

            def independent_issues(state):
                check = load_month_state(db, args.month, rules=state.rules)
                removed = set(state.rows)
                for mapping in (check.duties_by_person, check.active_by_slot):
                    for key, duties in mapping.items():
                        mapping[key] = [duty for duty in duties if duty.key not in removed]
                for aid, row in state.rows.items():
                    check.add_duty(row['person'], row['slot'], aid)
                return {(aid, issue['code']) for aid, row in state.rows.items()
                    for issue in check.blockers(row['person'], row['slot'],
                        state.slot_unit[row['slot'].id], exclude_key=aid)}

            report['saved'] = metrics(initial)
            original_issues = independent_issues(initial)
            original_quotas = {(aid, code) for aid in initial.rows for code in initial.existing_quota_codes(aid)}
            original_staffing = initial.hard_blocked_ids(initial.slots, cached=False)
            original_units = dict(initial.slot_unit)
            for label, implementation in [('baseline', legacy.refine_duty_mix), ('candidate', original_mix)]:
                print(json.dumps({'phase': label, 'status': 'running'}), flush=True)
                mix.refine_duty_mix = implementation
                started = perf_counter()
                plan, state = balance._plan(db, args.month)
                elapsed = perf_counter() - started
                print(json.dumps({'phase': label, 'status': 'plan_built',
                    'elapsed_seconds': round(elapsed, 2)}), flush=True)
                summary = plan['summary']['duty_mix_refinement']
                issues = independent_issues(state)
                quotas = {(aid, code) for aid in state.rows for code in state.existing_quota_codes(aid)}
                staffing = state.hard_blocked_ids(state.slots, cached=False)
                worse = {sid for sid, count in staffing.items() if sid not in original_staffing
                    or (state.slot_unit[sid] == original_units[sid] and count > original_staffing[sid])}
                stage = dict(engine=label, elapsed_seconds=round(elapsed, 2), final=metrics(state),
                    new_independent_violations=len(issues-original_issues), new_quota_breaches=len(quotas-original_quotas),
                    new_or_worse_staffing_slots=len(worse), planned_rows=len(plan['moves']),
                    mix={k:summary.get(k) for k in ('first_turn_misses_before','first_turn_misses_after',
                        'worst_type_disparity_before','worst_type_disparity_after','round_exceptions_after',
                        'supply_limited_after','optimal','limit_reached','search_status','neighbourhoods',
                        'total_count_fairness_preserved','duty_counts_preserved','extra_credits_preserved','solver')})
                report['runs'].append(stage)
                print(json.dumps({'phase': label, 'status': 'independent_checks_complete',
                    'fairness': stage['final'], 'new_independent_violations': stage['new_independent_violations'],
                    'new_quota_breaches': stage['new_quota_breaches'],
                    'new_or_worse_staffing_slots': stage['new_or_worse_staffing_slots']}), flush=True)
                if label == 'candidate':
                    replay, _ = balance._plan(db, args.month,
                        reviewed_plan=json.loads(json.dumps(plan, default=str)))
                    report['reviewed_replay_matches'] = replay['plan_hash'] == plan['plan_hash']
                    assert report['reviewed_replay_matches']
                    assert not stage['new_independent_violations'] and not stage['new_quota_breaches'] and not worse
                    print(json.dumps({'phase': label, 'status': 'review_replayed'}), flush=True)
                print(json.dumps({'phase': label, 'status': 'checked', 'elapsed_seconds': round(elapsed, 2)}), flush=True)
            assert not db.new and not db.dirty
            db.rollback()
            report['rollback_complete'] = True
            report['source_stable'] = source_hash() == initial_hash
            base, candidate = [run['final'] for run in report['runs']]
            report['quality_gate'] = {
                key: candidate[key] <= base[key] for key in (
                    'first_turn_misses', 'worst_raw_type_disparity', 'repeat_cost')}
            report['quality_gate']['coverage_preserved'] = candidate['assignment_rows'] == base['assignment_rows']
            report['status'] = ('stale_candidate' if not report['source_stable'] else
                'passed' if all(report['quality_gate'].values()) else 'failed_quality')
    except Exception as exc:
        report['status'] = 'failed'
        report['error_class'] = type(exc).__name__
        report['error_code'] = getattr(exc, 'code', None)
    finally:
        mix.refine_duty_mix = original_mix
        engine.dispose()
        output = ROOT / args.output
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(report, indent=2), encoding='utf-8')
        print(json.dumps({'status': report['status'], 'operational_writes': 0}))


if __name__ == '__main__':
    main()
