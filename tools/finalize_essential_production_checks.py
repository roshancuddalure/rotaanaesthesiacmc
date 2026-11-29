"""Reconcile fresh read-only production evidence and recheck operational fingerprints."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys

from smoke_authorized_production import ROOT, create_engine, Session, guards


def main():
    directory = ROOT/'docs/allocation-progress'
    target = directory/'production-essential-30min-final-verification.json'
    assert not target.exists(), 'Preserve previous evidence'
    read = lambda name: json.loads((directory/('production-essential-30min-'+name+'.json')).read_text())
    https, switch, modal = (read(name) for name in ('https-smoke','browser','balance-browser'))
    for result in (https, switch, modal):
        assert result['status'] == 'passed'
        assert all(check['passed'] for check in result['checks'])
    modes = {}
    for mode in ('equal', 'availability'):
        result = read(mode+'-readonly')
        assert result['status'] == 'simulation_complete' and result['database_enforced_readonly']
        assert result['operational_writes'] == result['orm_dirty_rows'] == result['orm_new_rows'] == 0
        assert result['coverage_after'] == dict(slots=480, filled_slots=480, unassigned_slots=0)
        assert result['independent_final_safety']['ok']
        assert result['all_holder_revalidation']['checked'] == 480
        assert not result['all_holder_revalidation']['failures']
        assert result['outside_scope_rows_unchanged']
        for name, expected in result['service_source_sha256'].items():
            assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest() == expected, name
        modes[mode] = dict(raw_count_gaps=[row['maximum']-row['minimum'] for row in result['after']],
            coverage=result['coverage_after'], checked=480, clinical_violations=0,
            placement_failures=0, ot_guard_present=result['all_holder_revalidation']['ot_guard_present'])
    variables = json.loads(sys.stdin.read())
    engine = create_engine(variables['DATABASE_PUBLIC_URL'].replace('postgresql://','postgresql+psycopg://',1),
        connect_args={'connect_timeout':10,'options':'-c default_transaction_read_only=on'})
    try:
        with Session(engine) as db:
            after = guards(db)
        assert after == https['protected_data_guards'], 'Protected operational data changed'
    finally:
        engine.dispose()
    result = dict(status='verified', recorded_at=datetime.now(timezone.utc).isoformat(),
        successful_https_browser_checks=sum(len(row['checks']) for row in (https,switch,modal)),
        protected_operational_data_unchanged=True, protected_data_guards=after,
        saved_policy=switch['saved_allocation_mode'], proposed_modes=modes,
        actual_saved_safety=read('saved-safety'),
        assignment_apply_performed=False, policy_save_performed=False,
        authentication_and_preview_cache_writes_only=True,
        note='The saved rota still requires reviewed repair; successful hypothetical proposals were not applied.')
    target.write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps({k:result[k] for k in ('status','successful_https_browser_checks','protected_operational_data_unchanged','saved_policy')}))


if __name__ == '__main__':
    main()
