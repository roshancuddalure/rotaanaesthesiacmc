"""Install local checkpoint hooks without replacing existing user hooks."""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def main():
    configured = subprocess.run(['git', 'config', '--get', 'core.hooksPath'], cwd=ROOT, capture_output=True, text=True)
    if configured.returncode == 0 and configured.stdout.strip():
        raise RuntimeError('Custom hooksPath exists; integrate checkpoints into it explicitly.')
    common = Path(subprocess.check_output(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], cwd=ROOT, text=True).strip())
    hooks = common/'hooks'
    hooks.mkdir(exist_ok=True)
    for name in ('post-commit', 'pre-push'):
        path = hooks/name
        body = '#!/bin/sh\n# duty-rota-production-backup-checkpoint\n' \
            'cd "$(git rev-parse --show-toplevel)" || exit 1\n' \
            'exec backend/.venv/Scripts/python.exe tools/production_backup_checkpoint.py\n'
        if path.exists() and path.read_text() != body:
            raise RuntimeError('Existing '+name+' hook preserved; explicit integration required.')
        path.write_text(body, encoding='utf-8', newline='\n')
        path.chmod(0o755)
    print('Local post-commit and pre-push 50-commit backup checkpoints installed.')


if __name__ == '__main__':
    main()
