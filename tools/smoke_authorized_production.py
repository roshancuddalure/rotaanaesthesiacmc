"""Authenticated HTTPS smoke check; no Apply, generation, publish or policy writes."""
from datetime import datetime, timezone
import argparse
import hashlib
import json
import ssl
from pathlib import Path
import sys
import urllib.error
import urllib.request
import certifi

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'backend'))
sys.path.insert(0,str(ROOT/'tools'))
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from apply_reviewed_chad_timing import guards

ORIGIN = 'https://rotaanaesthesiacmc-production-a630.up.railway.app'
TLS = ssl.create_default_context(cafile=certifi.where())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--receipt', type=Path, default=ROOT/'docs/allocation-progress/production-authorized-https-smoke.json')
    args = parser.parse_args()
    output = args.receipt
    assert not output.exists()
    variables = json.loads(sys.stdin.read())
    engine = create_engine(variables['DATABASE_PUBLIC_URL'].replace('postgresql://','postgresql+psycopg://',1),
        connect_args={'connect_timeout':10,'options':'-c default_transaction_read_only=on'})
    report = dict(started_at=datetime.now(timezone.utc).isoformat(),checks=[],
        assignment_apply_performed=False, rota_published=False, token_exported=False)
    token = None

    def request(path, data=None, authenticate=True):
        headers = {'Accept':'application/json'}
        if token and authenticate:
            headers['Authorization'] = 'Bearer '+token
        if data is not None:
            headers['Content-Type'] = 'application/json'
        req = urllib.request.Request(ORIGIN+path,headers=headers,
            data=None if data is None else json.dumps(data).encode())
        try:
            with urllib.request.urlopen(req,timeout=240,context=TLS) as response:
                return response.status,response.read(),response.headers
        except urllib.error.HTTPError as exc:
            return exc.code,exc.read(),exc.headers

    try:
        with Session(engine) as db:
            before = guards(db)
        for path in ['/api/health','/']:
            code,body,headers = request(path,authenticate=False)
            assert code == 200,(path,code)
            if path == '/':
                import re
                assets = re.findall(r'(?:src|href)="(/assets/[^\"]+)"',body.decode())
                assert assets
                for asset in assets:
                    status,content,_ = request(asset,authenticate=False)
                    assert status == 200
                    report['checks'].append(dict(name='built static asset',passed=True,sha256=hashlib.sha256(content).hexdigest()))
            report['checks'].append(dict(name=path,passed=True,http_status=code))
        code,_,_ = request('/api/v1/admin/limits',authenticate=False)
        assert code == 401
        report['checks'].append(dict(name='unauthenticated admin access refused',passed=True,http_status=code))
        credentials = {}
        for line in (ROOT/'cred/Login.txt').read_text(encoding='utf-8-sig').splitlines():
            if ':' in line:
                key,value = line.split(':',1)
                credentials[key.strip().lower()] = value.strip()
        code,body,_ = request('/api/v1/auth/sign-in',
            {'username':credentials['username'],'password':credentials['password']},authenticate=False)
        assert code == 200, 'Stored credentials did not authenticate; no token logged.'
        token = json.loads(body)['token']
        report['checks'].append(dict(name='normal HTTPS sign-in',passed=True))
        for path in ['/api/v1/auth/me','/api/v1/admin/limits',
                     '/api/v1/admin/rota-rules/phase-one','/api/v1/balance-duties/status?month=2026-11']:
            code,body,_ = request(path)
            assert code == 200,(path,code)
            result = json.loads(body)
            if path.endswith('/phase-one'):
                rule = next(rule for rule in result['duty_rules'] if rule['key']=='CHAD')
                assert rule['is_24hr'] and rule['blocks_elective_same_day'] and rule['blocks_elective_next_day']
                report['chad_rule_via_live_api'] = '24-hour/rest flags enabled'
            if path.endswith('/limits'):
                (ROOT/'Debug/production-limits-smoke-private.json').write_text(json.dumps(result))
            report['checks'].append(dict(name=path,passed=True,http_status=code))
        code,body,_ = request('/api/v1/balance-duties/preview',{'month':'2026-11'})
        assert code == 200, ('Reviewed preview HTTP status',code)
        preview = json.loads(body)
        # Store operational preview privately; aggregate report never exports a token or names.
        (ROOT/'Debug/production-balance-preview-private.json').write_text(json.dumps(preview))
        report['checks'].append(dict(name='reviewed November Balance preview; no Apply',passed=True,http_status=code))
        report['preview_top_level_fields'] = sorted(preview)
        with Session(engine) as db:
            after = guards(db)
            flags = db.execute(text("SELECT count(*) AS total, count(*) FILTER (WHERE is_24hr) AS flagged FROM duty_slots WHERE duty_type='CHAD' AND duty_date >= '2026-11-01' AND duty_date < '2026-12-01' AND template_status <> 'excluded'" )).mappings().one()
            assert flags['total'] == flags['flagged'] == 30
        assert before == after
        report.update(status='passed',protected_operational_data_unchanged=True,
            protected_data_guards=after,chad_dated_slots_flagged=30,
            authentication_session_created=True, preview_cache_may_be_created=True,
            completed_at=datetime.now(timezone.utc).isoformat())
        output.write_text(json.dumps(report,indent=2))
        print(json.dumps({'status':'passed','checks':len(report['checks']),
            'duty_holders_unchanged':True,'chad_slots_flagged':30}))
    finally:
        engine.dispose()


if __name__ == '__main__':
    main()
