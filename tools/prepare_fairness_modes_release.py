"""Create an isolated review candidate without touching previous verified releases."""
import ast
import argparse
import difflib
import hashlib
import json
from pathlib import Path
import subprocess
import sys

from prepare_equality_release import PATHS as EARLIER_PATHS

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT/'Debug/Allocation-release-r9'
PATCH = ROOT/'Review/Allocation_engine_fairness_modes_r9_candidate.patch'
EXTRA = [f'backend/app/services/{name}.py' for name in (
    'allocation_fairness_policy','allocation_weekend','rota_rules','limits','rota_publish','rota_report_360',
    'rota_compute','rota_auto_fill','rota_rules_admin')]
EXTRA += ['backend/app/services/allocation_nights.py',
          'backend/app/services/allocation_net_moves.py',
          'backend/tests/test_balance_night_refinement.py',
          'backend/tests/test_night_composed_roundtrip.py',
          'backend/tests/test_allocation_net_moves.py']
EXTRA += ['backend/tests/test_fairness_modes.py','backend/tests/test_fairness_targets.py',
          'backend/tests/test_generation_api.py','backend/tests/test_limits.py',
          'backend/tests/test_backup_clean_database.py','backend/tests/test_call_level_strict.py',
          'backend/tests/test_fairness_settings_concurrency.py',
          'backend/tests/test_extra_fairness_cache.py',
          'backend/tests/test_candidate_scope_snapshot_cache.py',
          'backend/tests/test_fairness_burden_oracle.py',
          'backend/tests/test_ot_validation_lazy_import.py',
          'backend/tests/test_balance_weekend_refinement.py',
          'backend/tests/test_ot_whole_month_oracle.py',
          'frontend/src/limits.ts','frontend/tests/limits.browser.mjs',
          'frontend/tests/fill-all.browser.mjs','docs/limits_callevel_fairness_contract.md']
EXTRA += [f'backend/app/services/{name}.py' for name in (
    'allocation_day_capacity','allocation_covered_targets','allocation_timing_policy','allocation_hours','leave','leave_semantics',
    'rota_safety','rota_template')]
EXTRA += [f'backend/tests/{name}.py' for name in (
    'test_approved_leave_intervals','test_partial_day_fairness','test_covered_demand_fairness',
    'test_balance_leave_repair','test_leave_semantics','test_confirmed_duty_timing','test_balance_hour_refinement')]
EXTRA += ['backend/app/domain/duty_types.py']
EXTRA += ['backend/tests/test_balance_individual_limit_repair.py']
EXTRA += ['backend/tests/test_balance_undo_input_concurrency.py']
EXTRA += ['backend/app/services/leave_impact.py',
          'backend/tests/test_leave_accounting_inventory.py',
          'backend/tests/test_leave_impact.py',
          'backend/tests/test_operational_import.py',
          'backend/tests/test_rota_report_360.py']
EXTRA += ['frontend/tests/fairness-leave-live.browser.mjs','docs/extra_duty_contract.md']
EXTRA += ['frontend/tests/fairness-asgi-live.browser.mjs',
          'tools/fairness_asgi_fixture_worker.py','tools/serve_fairness_integration_fixture.py']
EXTRA += [f'backend/app/services/{name}.py' for name in (
    'allocation_joint_nights', 'allocation_joint_night_checks',
    'allocation_flow_count_bound', 'balance_preview_jobs')]
EXTRA += [f'backend/tests/{name}.py' for name in (
    'test_joint_night_runtime', 'test_balance_preview_jobs', 'test_joint_night_model',
    'test_joint_night_flow_oracle', 'test_balance_preview_jobs_postgres')]
EXTRA += ['backend/app/api/v1/balance_duties.py', 'frontend/src/compute-conflict.ts']
EXTRA += ['backend/tests/test_month_full_objectives.py',
          'backend/tests/test_rota_intelligence.py',
          'tools/compare_month_allocation_architectures.py']
EXTRA += ['backend/tests/test_report_trend_period_snapshot.py']
EXTRA += ['backend/tests/test_report_scalar_history_parity.py']
EXTRA += ['backend/tests/test_report_current_scalar_parity.py']
EXTRA += ['backend/app/services/allocation_proposal_fairness.py',
          'backend/app/services/reviewed_unit_changes.py',
          'backend/app/services/generation_undo.py',
          'backend/tests/test_member_proposal_fairness.py',
          'backend/tests/test_reviewed_member_unit_changes.py',
          'backend/tests/test_assignment_cross_unit_groups.py',
          'backend/tests/test_generation_reliability.py',
          'frontend/src/rota-compute.ts', 'frontend/src/proposal-fairness.ts',
          'frontend/tests/proposal-fairness.test.mjs']
EXTRA += ['tools/prepare_fairness_modes_release.py',
          'tools/serve_member_finalisation_fixture.py',
          'frontend/tests/member-finalisation-asgi.browser.mjs']
EXTRA += ['backend/app/services/allocation_proposal_coverage.py',
          'backend/app/services/rota_review_export.py',
          'backend/tests/test_member_proposal_coverage.py',
          'backend/tests/test_extra_ledgerless_fairness_repro.py',
          'backend/tests/test_reviewed_excluded_duty_reproduction.py',
          'backend/tests/test_reviewed_excluded_history_export.py',
          'backend/tests/test_legacy_coverage_repair.py']


def git(*args, cwd=ROOT):
    return subprocess.run(['git',*args],cwd=cwd,capture_output=True,check=True).stdout


def main():
    global RELEASE, PATCH
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh-owned-release', action='store_true')
    parser.add_argument('--release-path', default=str(RELEASE.relative_to(ROOT)))
    parser.add_argument('--patch-path', default=str(PATCH.relative_to(ROOT)))
    args = parser.parse_args()
    RELEASE = (ROOT / args.release_path).resolve()
    PATCH = (ROOT / args.patch_path).resolve()
    if not RELEASE.is_relative_to(ROOT / 'Debug') or not PATCH.is_relative_to(ROOT / 'Review'):
        raise RuntimeError('Candidate and patch must stay inside workspace Debug and Review')
    paths=sorted(set(EARLIER_PATHS+EXTRA))
    refresh=args.refresh_owned_release
    if RELEASE.exists() and not refresh:
        raise RuntimeError('Preserve existing revision9 worktree; explicitly review any refresh')
    if PATCH.exists() and not refresh:
        raise RuntimeError('Preserve existing revision9 patch')
    if refresh:
        if git('rev-parse','HEAD',cwd=RELEASE) != git('rev-parse','HEAD'):
            raise RuntimeError('Candidate base differs from current HEAD; create a fresh named candidate')
        git('apply','--reverse','--check',str(PATCH),cwd=RELEASE)
    source_bytes={p:(ROOT/p).read_bytes() for p in paths}
    snapshot={p:hashlib.sha256(content).hexdigest() for p,content in source_bytes.items()}
    base=git('rev-parse','HEAD').decode().strip()
    known=set(git('ls-tree','-r','--name-only','HEAD').decode().splitlines())
    tracked=[p for p in paths if p in known]
    new=[p for p in paths if p not in known]
    data=git('diff','--binary','HEAD','--',*tracked)
    for path in new:
        # A UTF-8 BOM is part of the source. Stripping it makes the generated
        # new-file patch impossible to reverse against the exact reviewed bytes.
        content=source_bytes[path].decode('utf-8').replace('\r\n','\n')
        data+=(f'diff --git a/{path} b/{path}\nnew file mode 100644\n'+''.join(
            difflib.unified_diff([],content.splitlines(keepends=True),fromfile='/dev/null',tofile='b/'+path))).encode()
    if snapshot!={p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in paths}:
        raise RuntimeError('Source changed during preparation; previous candidate preserved')
    if refresh:
        patch_history=ROOT/'docs/allocation-progress/candidate-patches'
        patch_history.mkdir(exist_ok=True)
        previous_data=PATCH.read_bytes()
        previous_patch=patch_history/(hashlib.sha256(previous_data).hexdigest()+'.patch')
        if not previous_patch.exists():
            previous_patch.write_bytes(previous_data)
        archive=ROOT/'docs/allocation-progress/fairness-modes-release-initial.patch'
        if not archive.exists():
            archive.write_bytes(PATCH.read_bytes())
        for path in paths:
            (RELEASE/path).parent.mkdir(parents=True, exist_ok=True)
            (RELEASE/path).write_bytes(source_bytes[path])
        PATCH.write_bytes(data)
        git('apply','--reverse','--check',str(PATCH),cwd=RELEASE)
    else:
        PATCH.write_bytes(data)
        git('worktree','add','--detach',str(RELEASE),base)
        git('apply','--check',str(PATCH),cwd=RELEASE)
        git('apply',str(PATCH),cwd=RELEASE)
        # Git may normalize CRLF according to the checkout configuration. Preserve
        # the exact reviewed bytes after proving that the patch applies cleanly.
        for path in paths:
            (RELEASE/path).parent.mkdir(parents=True, exist_ok=True)
            (RELEASE/path).write_bytes(source_bytes[path])
    git('apply','--reverse','--check',str(PATCH),cwd=RELEASE)
    # The untouched index is the clean candidate base. This checks the new patch
    # forwards against that base without mutating either index or worktree.
    git('diff','--cached','--quiet',cwd=RELEASE)
    git('apply','--cached','--check',str(PATCH),cwd=RELEASE)
    if snapshot != {p:hashlib.sha256((RELEASE/p).read_bytes()).hexdigest() for p in paths}:
        raise RuntimeError('Candidate owned-file bytes differ from reviewed source snapshot')
    root_modules = {p.relative_to(ROOT/'backend/app') for p in (ROOT/'backend/app').rglob('*.py')}
    candidate_modules = {p.relative_to(RELEASE/'backend/app') for p in (RELEASE/'backend/app').rglob('*.py')}
    if root_modules != candidate_modules:
        raise RuntimeError('Candidate backend module inventory differs from reviewed source')
    checked=[]
    for path in sorted((ROOT/'backend/app').rglob('*.py')):
        relative=path.relative_to(ROOT)
        other=RELEASE/relative
        if not other.exists() or ast.dump(ast.parse(path.read_text(encoding='utf-8-sig'))) != ast.dump(
                ast.parse(other.read_text(encoding='utf-8-sig'))):
            raise RuntimeError(f'Isolated source mismatch:{relative}')
        checked.append(str(relative).replace('\\','/'))
    if snapshot != {p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in paths}:
        raise RuntimeError('Source changed during verification; do not certify this candidate')
    manifest=dict(base_commit=base,patch=str(PATCH.relative_to(ROOT)),
        patch_sha256=hashlib.sha256(data).hexdigest(),release=str(RELEASE.relative_to(ROOT)),
        backend_ast_equal_files=len(checked),
        clean_base_forward_patch_check=True, reverse_patch_check=True,
        owned_bytes_equal=True, source_unchanged_during_preparation=True,
        paths=snapshot,
        production_deployed=False,release_approved=False,
        status='DO NOT RELEASE: final verification and deployment approval pending')
    objective_tree=ast.parse((ROOT/'backend/app/services/allocation_objectives.py').read_text(encoding='utf-8-sig'))
    manifest['optimizer_objective_revision']=next(ast.literal_eval(node.value)
        for node in objective_tree.body if isinstance(node,ast.Assign)
        and any(isinstance(target,ast.Name) and target.id=='OPTIMIZER_OBJECTIVE_REVISION' for target in node.targets))
    manifest['status'] = (f"DO NOT RELEASE: revision{manifest['optimizer_objective_revision']} "
                          'final verification and deployment approval pending')
    (ROOT/'docs/allocation-progress/fairness-modes-release-manifest.json').write_text(
        json.dumps(manifest,indent=2),encoding='utf-8')
    print(f"Isolated fairness review candidate created; optimizer revision {manifest['optimizer_objective_revision']}; {len(checked)} backend modules match. No deployment.")


if __name__=='__main__':
    main()
