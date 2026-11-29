"""Offline recovery/checkpoint regression tests; never connect to production."""
import hashlib
import importlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
checkpoint = importlib.import_module('production_backup_checkpoint')
hooks = importlib.import_module('install_production_backup_hooks')


def archive(folder, *, status='backup_verified', restore=True):
    folder.mkdir(parents=True, exist_ok=True)
    contents = b'offline-disposable-archive-fixture'
    (folder/'fixture.dump').write_bytes(contents)
    manifest = dict(status=status, dump='fixture.dump', dump_bytes=len(contents),
        dump_sha256=hashlib.sha256(contents).hexdigest(), restore_verified=dict(
            all_table_hashes_match=restore, all_row_counts_match=restore, tables=52))
    (folder/'manifest.json').write_text(json.dumps(manifest))
    return hashlib.sha256((folder/'manifest.json').read_bytes()).hexdigest()


class BackupOperationsTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.common = self.root/'.git'
        self.common.mkdir()
        self.state = self.common/'production-backup-checkpoint.json'

    def tearDown(self):
        self.temporary.cleanup()

    def _git(self, *args):
        return str(self.common) if args[0] == 'rev-parse' and '--git-common-dir' in args else 'b'*40

    def _run(self, args, **kwargs):
        if 'variables' in args:
            return subprocess.CompletedProcess(args, 0, json.dumps(
                {'DATABASE_PUBLIC_URL': 'postgresql://fixture:private@invalid.test/db'}).encode())
        return subprocess.CompletedProcess(args, 0, b'')

    def _main(self, runner):
        with patch.object(checkpoint, 'ROOT', self.root), patch.object(checkpoint, 'git', self._git), \
                patch.object(checkpoint, 'run', runner), patch.object(checkpoint.subprocess, 'run', self._run), \
                patch.object(checkpoint.subprocess, 'check_output', return_value='offline-user'), \
                patch.object(sys, 'argv', ['checkpoint', '--force']):
            checkpoint.main()

    def test_verified_archive_and_restore_evidence(self):
        expected = archive(self.root/'saved')
        result = checkpoint.verified_manifest(self.root/'saved', expected)
        self.assertEqual(result['restore_verified']['tables'], 52)

    def test_archive_corruption_refuses_checkpoint(self):
        archive(self.root/'saved')
        (self.root/'saved/fixture.dump').write_bytes(b'corrupt')
        with self.assertRaisesRegex(RuntimeError, 'verification failed'):
            checkpoint.verified_manifest(self.root/'saved')

    def test_manifest_tampering_refuses_checkpoint(self):
        expected = archive(self.root/'saved')
        manifest = self.root/'saved/manifest.json'
        manifest.write_bytes(manifest.read_bytes()+b' ')
        with self.assertRaisesRegex(RuntimeError, 'checksum mismatch'):
            checkpoint.verified_manifest(self.root/'saved', expected)

    def test_false_restore_evidence_refuses_checkpoint(self):
        archive(self.root/'saved', restore=False)
        with self.assertRaisesRegex(RuntimeError, 'verification failed'):
            checkpoint.verified_manifest(self.root/'saved')

    def test_failed_status_refuses_checkpoint(self):
        archive(self.root/'saved', status='verification_failed')
        with self.assertRaisesRegex(RuntimeError, 'verification failed'):
            checkpoint.verified_manifest(self.root/'saved')

    def test_backup_failure_preserves_checkpoint_and_erases_credential(self):
        self.state.write_text('{"commit":"old-trusted-checkpoint"}')
        before = self.state.read_bytes()
        def failure(connection, name, output_root):
            self.assertIn('fixture:private', connection.read_text())
            raise RuntimeError('injected restore failure')
        with self.assertRaisesRegex(RuntimeError, 'injected restore failure'):
            self._main(failure)
        self.assertEqual(self.state.read_bytes(), before)
        self.assertEqual(list((self.root/'cred').iterdir()), [])

    def test_claimed_success_with_bad_archive_never_advances(self):
        self.state.write_text('{"commit":"old-trusted-checkpoint"}')
        before = self.state.read_bytes()
        def invalid(connection, name, output_root):
            folder = output_root/name
            archive(folder)
            (folder/'fixture.dump').write_bytes(b'corrupt')
        with self.assertRaises(RuntimeError):
            self._main(invalid)
        self.assertEqual(self.state.read_bytes(), before)
        self.assertEqual(list((self.root/'cred').iterdir()), [])

    def test_verified_success_advances_atomic_checkpoint_and_erases_credential(self):
        def successful(connection, name, output_root):
            self.assertTrue(connection.exists())
            archive(output_root/name)
        self._main(successful)
        saved = json.loads(self.state.read_text())
        self.assertEqual(saved['commit'], 'b'*40)
        self.assertTrue(saved['full_database'])
        self.assertEqual(saved['interval'], 50)
        checkpoint.verified_manifest(saved['backup'], saved['manifest_sha256'])
        self.assertEqual(list((self.root/'cred').iterdir()), [])

    def test_atomic_replace_failure_preserves_old_checkpoint(self):
        self.state.write_text('{"commit":"old-trusted-checkpoint"}')
        before = self.state.read_bytes()
        def successful(connection, name, output_root):
            archive(output_root/name)
        with patch.object(Path, 'replace', side_effect=OSError('injected atomic replace failure')):
            with self.assertRaisesRegex(OSError, 'atomic replace failure'):
                self._main(successful)
        self.assertEqual(self.state.read_bytes(), before)
        self.assertEqual(list((self.root/'cred').iterdir()), [])

    def test_hook_conflict_preserves_both_existing_hooks_without_partial_install(self):
        directory = self.common/'hooks'
        directory.mkdir()
        user_hook = directory/'pre-push'
        user_hook.write_text('existing institute hook\n')
        with patch.object(hooks, 'ROOT', self.root), \
                patch.object(hooks.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, '')), \
                patch.object(hooks.subprocess, 'check_output', return_value=str(self.common)):
            with self.assertRaisesRegex(RuntimeError, 'Existing pre-push hook preserved'):
                hooks.main()
        self.assertFalse((directory/'post-commit').exists())
        self.assertEqual(user_hook.read_text(), 'existing institute hook\n')

    def test_custom_hooks_path_is_never_clobbered(self):
        with patch.object(hooks, 'ROOT', self.root), patch.object(hooks.subprocess, 'run',
                return_value=subprocess.CompletedProcess([], 0, 'institution-hooks')):
            with self.assertRaisesRegex(RuntimeError, 'Custom hooksPath exists'):
                hooks.main()
        self.assertFalse((self.common/'hooks').exists())

    def test_hook_installation_is_idempotent(self):
        with patch.object(hooks, 'ROOT', self.root), \
                patch.object(hooks.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, '')), \
                patch.object(hooks.subprocess, 'check_output', return_value=str(self.common)):
            hooks.main()
            before = {p.name: p.read_bytes() for p in (self.common/'hooks').iterdir()}
            hooks.main()
            self.assertEqual(before, {p.name:p.read_bytes() for p in (self.common/'hooks').iterdir()})
        for body in before.values():
            self.assertIn(b'exec backend/.venv/Scripts/python.exe tools/production_backup_checkpoint.py', body)
            self.assertNotIn(b'|| true', body)

    def _chad_main(self, corrupt):
        chad = importlib.import_module('apply_reviewed_chad_timing')
        review = self.root/'docs/allocation-progress/revision20-chad-timing-repair-review.json'
        review.parent.mkdir(parents=True)
        review.write_text('{}')
        backup = self.root/'saved'
        expected = archive(backup)
        if corrupt:
            (backup/'fixture.dump').write_bytes(b'corrupt')
        self.state.write_text(json.dumps(dict(backup=str(backup), manifest_sha256=expected)))
        session = MagicMock()
        session.__enter__.return_value = session
        with patch.object(chad, 'ROOT', self.root), patch.object(chad, 'create_engine'), \
                patch.object(chad, 'Session', return_value=session), \
                patch.object(chad, 'repair', return_value={'slots':30,'changed_assignments':0}), \
                patch.object(sys, 'stdin', io.StringIO(json.dumps(
                    {'DATABASE_PUBLIC_URL':'postgresql://offline:fixture@invalid.test/db'}))), \
                patch.object(sys, 'argv', ['chad', '--apply', '--receipt', str(self.root/'receipt.json')]):
            if corrupt:
                with self.assertRaisesRegex(RuntimeError, 'verification failed'):
                    chad.main()
                session.commit.assert_not_called()
                self.assertFalse((self.root/'receipt.json').exists())
            else:
                chad.main()
                session.commit.assert_called_once()
                self.assertEqual(json.loads((self.root/'receipt.json').read_text())['status'], 'committed')

    def test_chad_commit_is_blocked_by_corrupted_retained_backup(self):
        self._chad_main(corrupt=True)

    def test_chad_commit_accepts_only_verified_retained_backup(self):
        self._chad_main(corrupt=False)


class RealGitCadenceTests(unittest.TestCase):
    def test_real_pre_push_hook_blocks_when_backup_process_fails(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            executable = root/'backend/.venv/Scripts/python.exe'
            executable.parent.mkdir(parents=True)
            executable.write_text('#!/bin/sh\nexit 23\n', newline='\n')
            executable.chmod(0o755)
            with patch.object(hooks, 'ROOT', root):
                hooks.main()
            bash = Path('C:/Program Files/Git/bin/bash.exe')
            interpreter = str(bash) if bash.exists() else 'sh'
            result = subprocess.run([interpreter, str(root/'.git/hooks/pre-push')], cwd=root,
                capture_output=True, text=True)
            self.assertEqual(result.returncode, 23, result.stderr)

    def test_49_50_and_divergent_or_merged_side_branch(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            def git(*args):
                return subprocess.check_output(['git', *args], cwd=root, text=True).strip()
            git('init', '-q')
            git('config', 'user.name', 'Offline Backup Test')
            git('config', 'user.email', 'offline@example.invalid')
            git('commit', '--allow-empty', '-qm', 'baseline')
            initial = git('rev-parse', 'HEAD')
            git('branch', 'side')
            for index in range(49):
                git('commit', '--allow-empty', '-qm', 'fixture '+str(index))
            with patch.object(checkpoint, 'ROOT', root):
                head49 = git('rev-parse', 'HEAD')
                self.assertFalse(checkpoint.due(initial, head49))
                self.assertFalse(checkpoint.due(head49, head49))
                self.assertTrue(checkpoint.due(None, head49))
                git('commit', '--allow-empty', '-qm', 'fiftieth')
                self.assertTrue(checkpoint.due(initial, git('rev-parse', 'HEAD')))
                main = git('branch', '--show-current')
                git('checkout', '-q', 'side')
                git('commit', '--allow-empty', '-qm', 'side branch backup')
                side = git('rev-parse', 'HEAD')
                self.assertTrue(checkpoint.due(head49, side))
                git('checkout', '-q', main)
                git('merge', '--no-ff', '-qm', 'side merge', 'side')
                self.assertTrue(checkpoint.due(side, git('rev-parse', 'HEAD')))


if __name__ == '__main__':
    unittest.main()
