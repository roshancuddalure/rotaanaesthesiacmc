"""Private read-only duty-mix evidence; never applies a proposal."""
from collections import Counter,defaultdict
from datetime import datetime,timezone
import json,sys,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'))
from sqlalchemy import create_engine,text
from sqlalchemy.orm import Session
from app.services import balance_duties as bd
from app.services.rota_rules import read_phase_one_rules
out=Path(sys.argv[1]);assert not out.exists()
v=json.loads(sys.stdin.read());url=v['DATABASE_PUBLIC_URL'].replace('postgresql://','postgresql+psycopg://',1).replace('postgres://','postgresql+psycopg://',1)
engine=create_engine(url,connect_args={'connect_timeout':12,'options':'-c default_transaction_read_only=on -c statement_timeout=30000'})
r={'at':datetime.now(timezone.utc).isoformat(),'operational_writes':0,'month':'2026-11','private_identifiable_evidence':True}
source_files=['allocation_duty_mix.py','balance_duties.py','allocation_joint_nights.py','allocation_proposal_fairness.py','rota_candidates.py']
r['source_sha256_before']={f:hashlib.sha256((ROOT/'backend/app/services'/f).read_bytes()).hexdigest() for f in source_files}
try:
 with Session(engine,autoflush=False) as db:
  db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'));assert db.scalar(text('SHOW transaction_read_only'))=='on';r['database_enforced_readonly']=True
  rules=read_phase_one_rules(db);s=bd._load(db,'2026-11',rules=rules)
  def counts(state):
   result=defaultdict(Counter)
   for row in state.rows.values():result[row['person']][row['slot'].duty_type]+=1
   return result
  c=counts(s);targets=[p for p in s.ctx.persons.values() if 'praise' in p.canonical_name.lower() or ('christ' in p.canonical_name.lower() and 'thomas' in p.canonical_name.lower())]
  r['mode']=bd.fairness_mode(rules);r['coverage']={'slots':len(s.slots),'assignment_rows':len(s.rows),'unassigned':sum(not any(row['slot'].id==slot.id for row in s.rows.values()) for slot in s.slots)}
  r['people']=[]
  for p in targets:
   opportunities=Counter();blocked=Counter();available_dates=defaultdict(set)
   for slot in s.slots:
    code=s.structural_block(p.id,slot)
    if code is None:opportunities[slot.duty_type]+=1;available_dates[slot.duty_type].add(str(slot.duty_date))
    else:blocked[code]+=1
   rows=[{'assignment_id':str(aid),'date':str(row['slot'].duty_date),'type':row['slot'].duty_type,'movable':row['movable'],'extra':row['extra'],'source':row['source']} for aid,row in s.rows.items() if row['person']==p.id]
   r['people'].append({'person_id':str(p.id),'name':p.canonical_name,'call_level':s.level.get(p.id),'in_scope':p.id in s.level,'available_days':s.avail.get(p.id),'before':dict(c[p.id]),'total':sum(c[p.id].values()),'structurally_eligible_slots':dict(opportunities),'eligible_dates':{k:sorted(v) for k,v in available_dates.items()},'structural_refusals':dict(blocked),'assignments':rows})
  r['level_types']=[]
  for level,people in s.members_by_level.items():
   totals=Counter()
   for pid in people:totals.update(c[pid])
   r['level_types'].append({'level':level,'members':len(people),'duty_types':dict(totals),'people':[{'name':s.name(pid),'counts':dict(c[pid]),'total':sum(c[pid].values())} for pid in people]})
  if '--plan' in sys.argv:
   from app.services.rota_compute import context_hash
   from app.services.extra_duty_verify import load_month_state,check_state
   from types import SimpleNamespace
   r['context_hash_before']=context_hash(db)
   def burden(state):
    result=defaultdict(Counter)
    for row in state.rows.values():
     z=row['slot'];a=result[str(row['person'])];a['total']+=1;a['seconds']+=int((z.ends_at-z.starts_at).total_seconds());a['weekends']+=int(z.duty_date.weekday()>=5);a['nights']+=int(z.is_24hr or z.starts_at.hour>=18 or z.ends_at.date()>z.starts_at.date());a['is24hr']+=int(z.is_24hr)
    return {k:dict(v) for k,v in result.items()}
   r['burden_before']=burden(s)
   staffing_before=s.hard_blocked_ids(s.slots,cached=False)
   units_before=dict(s.slot_unit)
   quota_before={(aid,code) for aid in s.rows for code in s.existing_quota_codes(aid)}
   print(json.dumps({'phase':'planning_started'}),flush=True)
   original_load=bd._load
   bd._load=lambda *_args,**_kwargs:s
   try:plan,after=bd._plan(db,'2026-11')
   finally:bd._load=original_load
   ca=counts(after);r['plan_summary']=plan['summary'];r['plan_hash']=plan['plan_hash'];r['moves']=plan['moves'];r['burden_after']=burden(after)
   print(json.dumps({'phase':'planning_complete','moves':len(plan['moves']),'score':plan['summary'].get('duty_mix_refinement',{}).get('after_score')}),flush=True)
   staffing_after=after.hard_blocked_ids(after.slots,cached=False)
   r['staffing']={'before_hard_blocked':len(staffing_before),'after_hard_blocked':len(staffing_after),'checked_slots':len(after.slots),'new_hard_blocked':[str(sid) for sid in staffing_after if sid not in staffing_before],'worsened_existing':[str(sid) for sid in staffing_after if sid in staffing_before and after.slot_unit[sid]==units_before[sid] and staffing_after[sid]>staffing_before[sid]]}
   quota_after={(aid,code) for aid in after.rows for code in after.existing_quota_codes(aid)}
   r['new_unapproved_individual_limit_breaches']=[(str(aid),code) for aid,code in sorted(quota_after-quota_before,key=str)]
   for p in r['people']:p['after']=dict(ca[next(q.id for q in targets if str(q.id)==p['person_id'])])
   independent=load_month_state(db,'2026-11',rules)
   r['independent_before']=check_state(independent)
   changed={__import__('uuid').UUID(m['assignment_id']) for m in plan['moves']}
   for mapping in (independent.duties_by_person,independent.active_by_slot):
    for key,duties in mapping.items():mapping[key]=[d for d in duties if d.key not in changed]
   virtual=[]
   for assignment in independent.month_assignments:
    if assignment.id not in changed:virtual.append(assignment);continue
    row=after.rows[assignment.id];slot=row['slot'];z=SimpleNamespace(**{k:getattr(slot,k) for k in ['id','duty_date','duty_type','call_level','starts_at','ends_at','is_24hr','max_assignees']});z.unit_id=after.slot_unit[z.id]
    independent.add_duty(row['person'],z,assignment.id)
    virtual.append(SimpleNamespace(id=assignment.id,person_id=row['person'],duty_slot=z,duty_slot_id=z.id,source=assignment.source,created_at=assignment.created_at))
   independent.month_assignments=virtual
   r['independent_after']=check_state(independent)
   r['independent_changed']=check_state(independent,changed)
   def violation_keys(report):return {(v['slot_id'],v['person_id'],v['code']) for v in report['violations']}
   r['new_independent_violations']=[list(x) for x in sorted(violation_keys(r['independent_after'])-violation_keys(r['independent_before']))]
   r['context_hash_after']=context_hash(db);r['context_unchanged']=r['context_hash_before']==r['context_hash_after'];r['orm_dirty_count']=len(db.dirty);r['orm_new_count']=len(db.new)
   r['total_counts_preserved']=r['burden_before']==r['burden_after']
   if '--replay' in sys.argv:
    print(json.dumps({'phase':'reviewed_replay_started'}),flush=True)
    replay,replay_state=bd._plan(db,'2026-11',reviewed_plan=plan)
    r['reviewed_replay']={'plan_hash':replay['plan_hash'],'hash_matches':replay['plan_hash']==plan['plan_hash'],'moves_match':replay['moves']==plan['moves'],'burdens_match':burden(replay_state)==burden(after),'summary':replay['summary']}
    print(json.dumps({'phase':'reviewed_replay_complete','hash_matches':r['reviewed_replay']['hash_matches']}),flush=True)

  r['source_sha256_after']={f:hashlib.sha256((ROOT/'backend/app/services'/f).read_bytes()).hexdigest() for f in source_files};r['source_unchanged']=r['source_sha256_before']==r['source_sha256_after']
  db.rollback();r['rollback_complete']=True;r['status']='ok'
except Exception as e:
 r['status']='failed';r['error_class']=type(e).__name__;r['error']=str(e)[:300]
finally:
 engine.dispose();out.write_text(json.dumps(r,indent=2,default=str),encoding='utf-8')
 print(json.dumps({'status':r.get('status'),'output':str(out),'coverage':r.get('coverage'),'people':[{k:p.get(k) for k in ['name','call_level','before','after','structurally_eligible_slots','total']} for p in r.get('people',[])]}))
