"""Check live assets and a reviewed Balance preview; never Apply or publish duties."""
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
    parser.add_argument('--seconds', type=int, default=360)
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
    assert any(b'Unreceived eligible person/type pairs' in request(asset) for asset in assets if asset.endswith('.js'))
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
    mix = plan['summary']['duty_mix_refinement']
    assert mix['total_count_fairness_preserved'] and mix['extra_credits_preserved']
    assert mix['first_turn_misses_after'] <= mix['first_turn_misses_before']
    assert mix['worst_type_disparity_after'] <= mix['worst_type_disparity_before']
    assert mix['disparity_basis'] == 'eligible_call_level_peers'
    assert mix['search_status'] in ('model_optimal', 'best_found', 'not_searched')
    assert mix['type_coverage'] and mix['people']
    assert all('type_diagnostics' in person for person in mix['people'])
    assert not mix['optimal'] or mix.get('proof_scope')
    assert len({move['assignment_id'] for move in plan['moves']}) == len(plan['moves'])
    (ROOT / 'Debug/duty_type_fairness_live_preview_private.json').write_text(json.dumps(plan), encoding='utf-8')
    after = json.loads(request('/api/v1/analysis/monthly-statistics?month=2026-11'))
    assert before['data_fingerprint'] == after['data_fingerprint']
    result = dict(at=datetime.now(timezone.utc).isoformat(), status='passed',
        checks=len(checks), total_count_fairness_preserved=True, extra_credits_preserved=True,
        saved_rota_unchanged=True, apply_performed=False,
        first_turn_misses_before=mix['first_turn_misses_before'],
        first_turn_misses_after=mix['first_turn_misses_after'],
        worst_type_disparity_before=mix['worst_type_disparity_before'],
        worst_type_disparity_after=mix['worst_type_disparity_after'],
        proposed_rows=len(plan['moves']), search_status=mix['search_status'],
        limit_reached=mix['limit_reached'], coverage_groups=len(mix['type_coverage']))
    (ROOT / 'docs/allocation-progress/duty-type-fairness-live-verification.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(result))


if __name__ == '__main__':
    main()
