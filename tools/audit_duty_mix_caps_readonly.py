from collections import Counter
from datetime import datetime,timezone
from pathlib import Path
import hashlib,json,sys,time
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'))
from sqlalchemy import create_engine,text
from sqlalchemy.orm import Session
from app.services import balance_duties as bd
from app.services.allocation_duty_mix import refine_duty_mix
from app.services.rota_rules import read_phase_one_rules
source=ROOT/'backend/app/services/allocation_duty_mix.py';r={'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'at':datetime.now(timezone.utc).isoformat(),'operational_writes':0,'max_trials':512,'max_inspections':60000}
out=Path(sys.argv[1]);assert not out.exists()
v=json.loads(sys.stdin.read());url=v['DATABASE_PUBLIC_URL'].replace('postgresql://','postgresql+psycopg://',1).replace('postgres://','postgresql+psycopg://',1)
engine=create_engine(url,connect_args={'connect_timeout':12,'options':'-c default_transaction_read_only=on -c statement_timeout=30000'})
try:
 with Session(engine,autoflush=False) as db:
  db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'));assert db.scalar(text('SHOW transaction_read_only'))=='on';r['database_enforced_readonly']=True
  s=bd._load(db,'2026-11',rules=read_phase_one_rules(db));started=time.monotonic();mix=refine_duty_mix(s,max_trials=512,max_inspections=60000);r['runtime_seconds']=time.monotonic()-started;r['mix']=mix;r['orm_dirty_count']=len(db.dirty);r['orm_new_count']=len(db.new);r['status']='ok';db.rollback()
except Exception as e:r['status']='failed';r['error_class']=type(e).__name__;r['error']=str(e)[:250]
finally:
 engine.dispose();out.write_text(json.dumps(r,indent=2),encoding='utf-8');print(json.dumps({k:r.get(k) for k in ['status','runtime_seconds','source_sha256']}));print(json.dumps({k:r.get('mix',{}).get(k) for k in ['swaps','cycles','trials','inspections','before_score','after_score','limit_reached']}))
