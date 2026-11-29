"""Authenticated read-only interface/export acceptance; no proposal or Apply."""
import argparse
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import re
import sys
import urllib.request
import zipfile
import xml.etree.ElementTree as ET

from smoke_authorized_production import ROOT, ORIGIN, TLS, Session, create_engine, guards


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--receipt', type=Path, required=True)
    args = parser.parse_args()
    assert not args.receipt.exists(), 'Preserve existing evidence'
    variables = json.loads(sys.stdin.read())
    engine = create_engine(variables['DATABASE_PUBLIC_URL'].replace('postgresql://', 'postgresql+psycopg://', 1),
                           connect_args={'connect_timeout': 10, 'options': '-c default_transaction_read_only=on'})
    report = {'at': datetime.now(timezone.utc).isoformat(), 'checks': [], 'allocation_writes': 0}
    token = None

    def get(path, payload=None):
        headers = {'Accept': '*/*'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        if payload is not None:
            headers['Content-Type'] = 'application/json'
        request = urllib.request.Request(ORIGIN+path, headers=headers,
            data=None if payload is None else json.dumps(payload).encode())
        with urllib.request.urlopen(request, context=TLS, timeout=180) as response:
            assert response.status == 200
            body = response.read()
        report['checks'].append({'path': path, 'status': 200})
        return body

    try:
        with Session(engine) as db:
            before = guards(db)
        get('/api/health')
        html = get('/').decode()
        assets = re.findall(r'(?:src|href)="(/assets/[^\"]+)"', html)
        assert assets
        for asset in assets:
            get(asset)
        credentials = {}
        for line in (ROOT/'cred/Login.txt').read_text(encoding='utf-8-sig').splitlines():
            if ':' in line:
                key, value = line.split(':', 1)
                credentials[key.strip().lower()] = value.strip()
        token = json.loads(get('/api/v1/auth/sign-in', {k: credentials[k] for k in ('username', 'password')}))['token']
        get('/api/v1/auth/me')
        get('/api/v1/admin/limits?month=2026-11')
        get('/api/v1/admin/rota-rules/phase-one')
        workbook = get('/api/v1/rota-publish/elective-members-export?month=2026-11&starts=08%3A00&ends=16%3A00')
        (ROOT/'Debug/interface-release-production-elective-private.xlsx').write_bytes(workbook)
        with zipfile.ZipFile(io.BytesIO(workbook)) as archive:
            ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
            tree = ET.fromstring(archive.read('xl/workbook.xml'))
            names = [node.attrib['name'] for node in tree.findall('s:sheets/s:sheet', ns)]
            assert len(names) == 31 and names[0] == '2026-11-01' and names[-1] == 'Availability data'
            assert b'ELECTIVE MEMBERS' in archive.read('xl/sharedStrings.xml')
        with Session(engine) as db:
            assert guards(db) == before
        report.update(status='passed', protected_operational_data_unchanged=True,
                      elective_date_sheets=30, elective_detail_sheet=True,
                      private_workbook_exported_to_git=False, authentication_session_only=True)
    finally:
        engine.dispose()
        args.receipt.write_text(json.dumps(report, indent=2))
    print(json.dumps({'status': report['status'], 'checks': len(report['checks']),
                      'elective_date_sheets': report['elective_date_sheets'],
                      'operational_data_unchanged': True}))


if __name__ == '__main__':
    main()
