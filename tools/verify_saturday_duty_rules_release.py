"""Verify independent Saturday and Sunday duty rules and safe existing-data review; no clinical writes."""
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
    bundles = [request(asset) for asset in assets if asset.endswith('.js')]
    assert any(b'Allocate on Saturdays' in bundle and b'Allocate on Sundays' in bundle for bundle in bundles)
    credentials = {}
    for line in (ROOT / 'cred/Login.txt').read_text(encoding='utf-8-sig').splitlines():
        if ':' in line:
            key, value = line.split(':', 1)
            credentials[key.strip().lower()] = value.strip()
    auth = json.loads(request('/api/v1/auth/sign-in', {
        'username': credentials['username'], 'password': credentials['password']}))
    token = auth['token']
    request('/api/v1/auth/me')
    rules = json.loads(request('/api/v1/admin/rota-rules/phase-one'))
    pac = [rule for rule in rules['duty_rules'] if rule['group'] == 'pac']
    assert pac and all(rule['allocate_on_sunday'] is False for rule in pac)
    assert all(isinstance(rule.get('allocate_on_sunday'), bool) for rule in rules['duty_rules'])
    assert all(rule.get('allocate_on_saturday') is True for rule in rules['duty_rules'])
    before = json.loads(request('/api/v1/analysis/monthly-statistics?month=2026-11'))
    job = json.loads(request('/api/v1/balance-duties/preview-jobs', {'month': '2026-11'}))
    while job['status'] in ('queued', 'running') and time.monotonic() < deadline:
        time.sleep(min(3, max(0, deadline - time.monotonic())))
        job = json.loads(request('/api/v1/balance-duties/preview-jobs/' + job['id']))
    review_needed = job['status'] == 'failed' and job.get('error_code') == 'duty_calendar_review_required'
    assert review_needed or job['status'] == 'completed', ('Unexpected preview result', job['status'], job.get('error_code'))
    if review_needed:
        assert any(day in job.get('error', '') for day in ('Saturday', 'Sunday'))
    after = json.loads(request('/api/v1/analysis/monthly-statistics?month=2026-11'))
    assert before['data_fingerprint'] == after['data_fingerprint']
    result = dict(at=datetime.now(timezone.utc).isoformat(), status='passed',
        checks=len(checks), pac_rules_sunday_disabled=len(pac),
        all_duties_expose_sunday_switch=True,
        all_duties_expose_saturday_switch=True, saturday_defaults_preserved=True, saved_rota_unchanged=True,
        existing_calendar_review_enforced=review_needed, preview_status=job['status'], apply_performed=False,
        rules_written=False, calendar_error_code=job.get('error_code'))
    (ROOT / 'docs/allocation-progress/saturday-duty-rules-live-verification.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(result))


if __name__ == '__main__':
    main()
