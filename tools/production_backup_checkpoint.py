"""Full production backup with restore verification; local 50-commit checkpoint."""
import argparse
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from backup_named_snapshot import run

PROJECT = '680ef8b0-49be-47cb-a707-3ef9ce1786f5'


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True).strip()


def due(previous, head):
    if not previous:
        return True
    if previous == head:
        return False
    # A checkpoint on a different branch (or only a merged side branch) must
    # never exempt this branch from its own backup. At most 51 hashes suffice
    # to distinguish 49 from 50 first-parent commits without walking all history.
    recent = git('rev-list', '--first-parent', '--max-count=51', head).splitlines()
    return previous not in recent or recent.index(previous) >= 50


def verified_manifest(backup, expected_manifest_sha256=None):
    """Recheck retained archive bytes and the completed local restore evidence."""
    backup = Path(backup)
    manifest_path = backup/'manifest.json'
    contents = manifest_path.read_bytes()
    if expected_manifest_sha256 and hashlib.sha256(contents).hexdigest() != expected_manifest_sha256:
        raise RuntimeError('Backup manifest checksum mismatch; checkpoint refused.')
    manifest = json.loads(contents)
    verification = manifest.get('restore_verified', {})
    archive_name = manifest.get('dump', '')
    if not archive_name or Path(archive_name).name != archive_name:
        raise RuntimeError('Invalid archive path; checkpoint refused.')
    archive = backup/archive_name
    if (manifest.get('status') != 'backup_verified'
            or verification.get('all_table_hashes_match') is not True
            or verification.get('all_row_counts_match') is not True
            or verification.get('tables', 0) < 1
            or archive.stat().st_size != manifest.get('dump_bytes')
            or hashlib.sha256(archive.read_bytes()).hexdigest() != manifest.get('dump_sha256')):
        raise RuntimeError('Full backup archive/restore verification failed; checkpoint refused.')
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--force', action='store_true', help='Always back up, including before deployment')
    args = parser.parse_args()
    common = Path(git('rev-parse', '--path-format=absolute', '--git-common-dir'))
    state = common/'production-backup-checkpoint.json'
    backups = common.parent/'backups'/'production'
    head = git('rev-parse', 'HEAD')
    previous = json.loads(state.read_text()) if state.exists() else {}
    if not args.force and not due(previous.get('commit'), head):
        verified_manifest(previous['backup'], previous['manifest_sha256'])
        print('Production backup checkpoint: fewer than 50 first-parent commits since verified backup.')
        return
    variables = subprocess.run([shutil.which('railway') or 'railway', 'variables', '--project', PROJECT,
        '--service', 'Postgres', '--environment', 'production', '--json'], capture_output=True, timeout=90)
    if variables.returncode:
        raise RuntimeError('Railway production database credentials unavailable; backup refused.')
    url = json.loads(variables.stdout)['DATABASE_PUBLIC_URL']
    private = ROOT/'cred'
    private.mkdir(exist_ok=True)
    stamp = datetime.now(ZoneInfo('Asia/Kolkata'))
    folder = backups/stamp.strftime('%Y')/stamp.strftime('%m-%B')
    name = stamp.strftime('%Y-%m-%d_%H-%M-%S_IST')+'_'+head[:12]
    fd, temporary = tempfile.mkstemp(prefix='backup-connection-', dir=private)
    os.close(fd)
    connection = Path(temporary)
    try:
        if os.name == 'nt':
            identity = subprocess.check_output(['whoami'], text=True).strip()
            subprocess.run(['icacls', str(connection), '/inheritance:r', '/grant:r',
                identity+':F', 'SYSTEM:F', 'Administrators:F'], capture_output=True, check=True)
        connection.write_text(url, encoding='utf-8')
        run(connection, name, output_root=folder)
        manifest_path = folder/name/'manifest.json'
        verified_manifest(folder/name)
        data = dict(commit=head, created_at_ist=stamp.isoformat(), backup=str(folder/name),
            manifest_sha256=hashlib.sha256(manifest_path.read_bytes()).hexdigest(), interval=50,
            status='backup_verified', full_database=True)
        temporary_state = state.with_suffix('.tmp')
        temporary_state.write_text(json.dumps(data, indent=2))
        temporary_state.replace(state)
        print(json.dumps(data, indent=2))
    finally:
        connection.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
