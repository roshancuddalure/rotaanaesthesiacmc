"""Verify measured server execution and unchanged production rota; never Apply or publish."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import ssl
import time
import urllib.request

import certifi

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'https://rotaanaesthesiacmc-production-a630.up.railway.app'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seconds', type=int, default=240)
    args = parser.parse_args()
    deadline = time.monotonic() + args.seconds
    token = None
    tls = ssl.create_default_context(cafile=certifi.where())
    checks = []

    def request(path, payload=None):
        headers = {'Accept': 'application/json'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        if payload is not None:
            headers['Content-Type'] = 'application/json'
        remaining = max(1, deadline - time.monotonic())
        req = urllib.request.Request(ORIGIN + path, headers=headers,
            data=json.dumps(payload).encode() if payload is not None else None)
        with urllib.request.urlopen(req, context=tls, timeout=min(60, remaining)) as response:
            body = response.read()
        checks.append(path)
        return body

    request('/api/health')
    html = request('/').decode()
    assets = re.findall(r'(?:src|href)="(/assets/[^\"]+)"', html)
    assert assets
    assert any(b'Workload scope:' in request(asset) for asset in assets if asset.endswith('.js'))
    credentials = {}
    for line in (ROOT / 'cred/Login.txt').read_text(encoding='utf-8-sig').splitlines():
        if ':' in line:
            key, value = line.split(':', 1)
            credentials[key.strip().lower()] = value.strip()
    auth = json.loads(request('/api/v1/auth/sign-in', {
        'username': credentials['username'], 'password': credentials['password']}))
    token = auth['token']
    request('/api/v1/auth/me')
    before = json.loads(request('/api/v1/analysis/monthly-statistics?month=2026-11'))
    job = json.loads(request('/api/v1/balance-duties/preview-jobs', {'month': '2026-11'}))
    while job['status'] in ('queued', 'running') and time.monotonic() < deadline:
        time.sleep(min(3, max(0, deadline - time.monotonic())))
        job = json.loads(request('/api/v1/balance-duties/preview-jobs/' + job['id']))
    assert job['status'] == 'completed', ('Preview not completed within live verification budget', job['status'])
    plan = job['preview']
    execution = plan['summary']['compute_execution']
    assert execution['engine'] == 'server_cpu' and execution['gpu_used'] is False
    assert execution['browser_preference_applied'] is False
    assert execution['stage_ms'] and all(ms >= 0 for ms in execution['stage_ms'].values())
    mix = plan['summary']['duty_mix_refinement']
    assert mix['trial_limit'] == 512
    assert mix['after_score'] < mix['before_score']
    assert all(mix[key] for key in ('duty_counts_preserved', 'extra_credits_preserved', 'profile_counts_preserved'))
    assert len({move['assignment_id'] for move in plan['moves']}) == len(plan['moves'])
    (ROOT / 'Debug/balance_extra_execution_live_preview_private.json').write_text(json.dumps(plan), encoding='utf-8')
    after = json.loads(request('/api/v1/analysis/monthly-statistics?month=2026-11'))
    assert before['data_fingerprint'] == after['data_fingerprint']
    result = dict(at=datetime.now(timezone.utc).isoformat(), status='passed',
        checks=len(checks), compute_execution=execution, duty_counts_preserved=True, extra_credits_preserved=True,
        profile_counts_preserved=True, saved_rota_unchanged=True, apply_performed=False,
        before_score=mix['before_score'], after_score=mix['after_score'],
        swaps=mix['swaps'], cycles=mix['cycles'], proposed_rows=len(plan['moves']),
        trial_limit=mix['trial_limit'], limit_reached=mix['limit_reached'])
    (ROOT / 'docs/allocation-progress/balance-extra-execution-live-verification.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(result))


if __name__ == '__main__':
    main()
