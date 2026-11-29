"""Aggregate actual saved-rota safety over normal HTTPS; never allocate or Apply."""
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import ssl
import urllib.request
import certifi

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'https://rotaanaesthesiacmc-production-a630.up.railway.app'
OUTPUT = ROOT/'docs/allocation-progress/production-essential-30min-saved-safety.json'


def main():
    assert not OUTPUT.exists(), 'Preserve prior evidence'
    credentials = {}
    for line in (ROOT/'cred/Login.txt').read_text(encoding='utf-8-sig').splitlines():
        if ':' in line:
            key, value = line.split(':', 1)
            credentials[key.strip().lower()] = value.strip()
    tls = ssl.create_default_context(cafile=certifi.where())
    req = urllib.request.Request(ORIGIN+'/api/v1/auth/sign-in',
        data=json.dumps({k: credentials[k] for k in ('username','password')}).encode(),
        headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req, context=tls, timeout=60) as response:
        token = json.loads(response.read())['token']
    req = urllib.request.Request(ORIGIN+'/api/v1/extra-duty/verify?month=2026-11',
        headers={'Authorization':'Bearer '+token})
    with urllib.request.urlopen(req, context=tls, timeout=180) as response:
        assert response.status == 200
        saved = json.loads(response.read())
    report = dict(recorded_at=datetime.now(timezone.utc).isoformat(), status='completed',
        http_status=200, month='2026-11', saved_rota_safe=saved['ok'],
        checker='production strict_blockers via existing verify endpoint', checked=saved['checked'],
        violation_codes=dict(Counter(v['code'] for v in saved['violations'])),
        violating_members=len({v.get('person_id') for v in saved['violations']}),
        violation_events=len(saved['violations']),
        interpretation='Saved institute rota was not modified. A successful safe proposed plan is separate evidence and has not been applied.',
        allocation_writes=0, token_exported=False, identifiers_exported=False)
    OUTPUT.write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report))


if __name__ == '__main__':
    main()
