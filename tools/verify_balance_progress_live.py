"""Verify native web dialog/job progress while hashing protected production data."""
import json
from pathlib import Path
import subprocess
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
sys.path.insert(0,str(ROOT/'backend'))
from audit_duty_type_fairness_readonly import variables,DATABASE
from apply_reviewed_chad_timing import guards
from sqlalchemy import create_engine,text
from sqlalchemy.orm import Session

def main():
    output=ROOT/'docs/allocation-progress/balance-progress-live-data-guard.json'
    assert not output.exists(), 'Preserve prior evidence'
    values=variables(DATABASE)
    engine=create_engine(values['DATABASE_PUBLIC_URL'].replace('postgresql://','postgresql+psycopg://',1),
        connect_args={'connect_timeout':10,'options':'-c default_transaction_read_only=on'})
    report={'status':'running','apply_performed':False}
    try:
        with Session(engine) as db:
            assert db.scalar(text('SHOW transaction_read_only'))=='on'
            before=guards(db)
        child=subprocess.run(['node','tests/balance-progress-live.browser.mjs'],cwd=ROOT/'frontend',capture_output=True,timeout=1100)
        with Session(engine) as db:
            report['saved_operational_data_unchanged']=guards(db)==before
        report['browser_exit_code']=child.returncode
        assert child.returncode==0, 'See aggregate browser receipt for failure'
        assert report['saved_operational_data_unchanged']
        report['status']='passed'
    finally:
        engine.dispose()
        output.write_text(json.dumps(report,indent=2))
    print(json.dumps(report))

if __name__=='__main__':main()
