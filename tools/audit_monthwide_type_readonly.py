"""Independent current whole-pipeline fairness audit. PostgreSQL enforces READ ONLY.

Exports anonymous aggregates only. No apply/publish or production writes.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sys
from time import perf_counter
from uuid import UUID

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'backend')]
from tools.audit_duty_type_fairness_readonly import variables, WEB, DATABASE


def source_hash(backend=None):
    return hashlib.sha256(b''.join(path.read_bytes() for path in sorted(
        ((backend or ROOT / 'backend') / 'app/services').glob('*.py')))).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--month', default='2026-11')
    parser.add_argument('--output', required=True)
    parser.add_argument('--backend-snapshot', help='Optional immutable backend tree for genuine released-pipeline baseline')
    args = parser.parse_args()
    started = perf_counter()
    backend = Path(args.backend_snapshot).resolve() if args.backend_snapshot else ROOT / 'backend'
    sys.path.insert(0, str(backend))
    initial_hash = source_hash(backend)
    runtime = variables(WEB)
    os.environ['OT_CALENDAR_ENABLED'] = runtime.get('OT_CALENDAR_ENABLED', 'false')
    del runtime
    credentials = variables(DATABASE)
    from sqlalchemy import create_engine, text
    from sqlalchemy.orm import Session
    from app.services import balance_duties as balance
    from app.services.extra_duty_verify import load_month_state
    from app.services.rota_rules import read_phase_one_rules
    from app.services.duty_type_opportunities import opportunity_index
    from app.services.allocation_duty_rounds import type_fairness_vector
    from app.services.duty_count_fairness import count_fairness, count_fairness_preserved
    from app.services.rota_compute import context_hash
    from app.services.rota_rules_admin import rules_revision
    engine = create_engine(credentials['DATABASE_PUBLIC_URL'].replace(
        'postgresql://', 'postgresql+psycopg://', 1), connect_args={'connect_timeout': 12,
        'options': '-c default_transaction_read_only=on -c statement_timeout=60000'})
    del credentials
    report = dict(at=datetime.now(timezone.utc).isoformat(), month=args.month,
        operational_writes=0, identifiers_exported=False, source_hash=initial_hash)
    try:
        with Session(engine, autoflush=False) as db:
            db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'))
            assert db.scalar(text('SHOW transaction_read_only')) == 'on'
            report['database_enforced_readonly'] = True
            initial = balance._load(db, args.month, rules=read_phase_one_rules(db))
            report['input_context_hash'] = context_hash(db)
            report['input_rules_revision'] = rules_revision(initial.rules)
            planner = balance._Planner(initial, balance.MAX_WORK)
            people = {p for members in initial.members_by_level.values() for p in members}
            eligible = opportunity_index([(aid, row['slot']) for aid, row in initial.rows.items()],
                people, lambda p, aid: planner.structural_ok(p, aid) is None)
            cohorts = {p: level for level, members in initial.members_by_level.items() for p in members}

            def metrics(state):
                counts = Counter((r['person'], r['slot'].duty_type) for r in state.rows.values())
                missing, gap, outside, repeat = type_fairness_vector(counts, eligible, cohorts=cohorts)
                return dict(first_turn_misses=missing, worst_type_gap=gap / 100,
                    people_outside_rounds=outside, repeat_cost=repeat,
                    duty_count_gaps={level: max(state.duties.get(p, 0) for p in members)
                        - min(state.duties.get(p, 0) for p in members)
                        for level, members in state.members_by_level.items() if members})

            def independent_issues(state):
                check = load_month_state(db, args.month, rules=state.rules)
                removed = set(state.rows)
                for mapping in (check.duties_by_person, check.active_by_slot):
                    for key, duties in mapping.items():
                        mapping[key] = [duty for duty in duties if duty.key not in removed]
                for aid, row in state.rows.items():
                    check.add_duty(row['person'], row['slot'], aid)
                return {(aid, row['person'], issue['code']) for aid, row in state.rows.items()
                    for issue in check.blockers(row['person'], row['slot'],
                        state.slot_unit[row['slot'].id], exclude_key=aid)}

            before_issues = independent_issues(initial)
            before_quotas = {(aid, row['person'], code) for aid, row in initial.rows.items()
                             for code in initial.existing_quota_codes(aid)}
            before_staffing = initial.hard_blocked_ids(initial.slots, cached=False)
            before_units = dict(initial.slot_unit)
            protected = {aid: (row['person'], initial.slot_unit[row['slot'].id])
                         for aid, row in initial.rows.items() if not row['movable']}
            print(json.dumps({'phase': 'whole_pipeline', 'status': 'running'}), flush=True)
            plan_started = perf_counter()
            plan, state = balance._plan(db, args.month)
            report['plan_call_seconds'] = round(perf_counter() - plan_started, 2)
            report['planning_seconds'] = round(perf_counter() - started, 2)
            report['planning_seconds_scope'] = 'Overall through plan build, including credentials, load and initial audit; not solver-only runtime.'
            report['saved_metrics'], report['proposal_metrics'] = metrics(initial), metrics(state)
            report['count_policy'] = dict(mode=state.rules.fairness_rules.allocation_mode,
                allowed_adjusted_gap=state.gap,
                vector_columns=['total', 'adjusted_gap', 'maximum_absolute_deviation', 'squared_deviation'],
                saved_vectors=count_fairness(initial.duties, initial.members_by_level, initial.share),
                proposal_vectors=count_fairness(state.duties, state.members_by_level, state.share),
                saved_levels_satisfy={level: initial.level_ok(level) for level in initial.levels()},
                proposal_levels_satisfy={level: state.level_ok(level) for level in state.levels()})
            report['assignment_rows'] = len(state.rows)
            report['proposed_moves'] = len(plan['moves'])
            report['checks'] = dict(
                input_context_matches_reviewed_plan=report['input_context_hash'] == plan['context_hash'],
                input_rules_match_reviewed_plan=report['input_rules_revision'] == plan['rules_revision'],
                coverage_preserved=set(state.rows) == set(initial.rows),
                clinical_safety_preserved=not (independent_issues(state) - before_issues),
                quota_safety_preserved=not ({(aid, row['person'], code) for aid, row in state.rows.items()
                    for code in state.existing_quota_codes(aid)} - before_quotas),
                protected_assignments_preserved=all((state.rows[aid]['person'],
                    state.slot_unit[state.rows[aid]['slot'].id]) == value for aid, value in protected.items()),
                strict_saved_count_vector_nonregression=count_fairness_preserved(state.duties,
                    count_fairness(initial.duties, initial.members_by_level, initial.share),
                    initial.members_by_level, initial.share),
                selected_count_policy_satisfied=all(state.level_ok(level) for level in state.levels()))
            staffing = state.hard_blocked_ids(state.slots, cached=False)
            report['checks']['staffing_preserved'] = not {sid for sid, count in staffing.items()
                if sid not in before_staffing or (state.slot_unit[sid] == before_units[sid]
                    and count > before_staffing[sid])}
            credits = Counter(initial.extra_count)
            for aid, before in initial.rows.items():
                if before['extra'] and before['person'] != state.rows[aid]['person']:
                    credits[before['person']] -= 1
                    credits[state.rows[aid]['person']] += 1
            report['checks']['ledger_row_identity_preserved'] = set(initial.records) == set(state.records)
            report['checks']['reported_extra_credits_match_final_holders'] = all(
                person['extra_after'] == credits[UUID(person['person_id'])]
                for person in plan['members'])
            for key in ('first_turn_misses', 'worst_type_gap', 'repeat_cost'):
                report['checks'][key + '_not_worse_than_saved'] = (
                    report['proposal_metrics'][key] <= report['saved_metrics'][key])
            print(json.dumps({'phase': 'independent_checks', 'checks': report['checks'],
                'saved': report['saved_metrics'], 'proposal': report['proposal_metrics']}), flush=True)
            replay, replayed = balance._plan(db, args.month,
                reviewed_plan=json.loads(json.dumps(plan, default=str)))
            report['checks']['reviewed_replay_matches'] = replay['plan_hash'] == plan['plan_hash'] and {
                aid: row['person'] for aid, row in replayed.rows.items()} == {
                aid: row['person'] for aid, row in state.rows.items()}
            contract = plan['summary'].get('pipeline_type_contract', {})
            report['pipeline_contract'] = {key: contract.get(key) for key in (
                'saved', 'final', 'protected_after_count_balance', 'saved_metrics_preserved', 'basis', 'limitation')}
            report['burden_guards'] = {name: (plan['summary'].get(name) or {}).get('type_priority_guard')
                for name in ('weekend_refinement', 'hours_refinement', 'night_refinement', 'joint_night_refinement')}
            refinement = plan['summary'].get('duty_mix_refinement', {})
            report['type_step'] = {key: refinement.get(key) for key in (
                'first_turn_misses_before', 'first_turn_misses_after',
                'worst_type_disparity_before', 'worst_type_disparity_after',
                'search_status', 'limit_reached', 'monthwide', 'solver')}
            assert not db.new and not db.dirty
            db.rollback()
            report['rollback_complete'] = True
            report['source_stable'] = source_hash(backend) == initial_hash
            safety = [value for key, value in report['checks'].items()
                      if not key.endswith('_not_worse_than_saved')
                      and key != 'strict_saved_count_vector_nonregression']
            report['status'] = 'passed' if all(safety) and report['source_stable'] else 'failed'
    except Exception as exc:
        report['status'], report['error_class'] = 'failed', type(exc).__name__
        report['error_code'] = getattr(exc, 'code', None)
    finally:
        engine.dispose()
        report['elapsed_seconds'] = round(perf_counter() - started, 2)
        (ROOT / args.output).write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
        print(json.dumps({'status': report['status'], 'operational_writes': 0}), flush=True)


if __name__ == '__main__':
    main()
