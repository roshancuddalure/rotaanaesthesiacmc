"""Print/Excel renderers for the canonical monthly statistics payload."""
from app.services.report_person_dialog import person_button
FIELDS = [("name","Member","text",30),("call_level","Call level","text",14),("unit","Unit","text",22),("total","Total","int",9),("hours24","24-hour","int",9),("regular","Regular","int",9),("hours","Hours","dec",10),("weekend","Weekend","int",9),("holidays","Holiday","int",9),("ordinary","Ordinary","int",9),("extra","Extra","int",9),("available_days","Available days","dec",14),("unknown_hours_duties","Unknown timing","int",14)]
REGISTER = [("date","Date","text",12),("person","Member","text",30),("unit","Unit","text",22),("call_level","Person call level","text",16),("duty_call_level","Duty call level","text",16),("duty_label","Duty","text",25),("starts_at","Starts","dt",20),("ends_at","Ends","dt",20),("hours","Hours","dec",9),("category","Category","text",14),("status","Status","text",14),("slot_id","Slot ID","text",38),("assignment_id","Assignment ID","text",38),("person_id","Member ID","text",38)]


def statistics_columns(stats):
    return FIELDS + [(t['key'],t['label'],'int',14) for t in stats.get('by_duty_type',[])] + [('person_id','Member ID','text',38)]


def statistics_values(stats):
    return [[r.get(k) for k,_,_,_ in FIELDS]+[r['duty_type_counts'].get(t['key'],0) for t in stats.get('by_duty_type',[])] + [r['person_id']] for r in stats.get('people',[])]


def html_statistics(data):
    from app.services.rota_report_360 import _table, e
    stats = data.get('individual_statistics') or {}
    explanation = f"Saved rota status: {stats.get('period_status','unknown')}. Fairness approach: {stats.get('allocation_mode','unknown')}. Counts and hours are separate. Available days give context; null means unavailable."
    warnings = '<p>Some saved duty timings are missing or invalid. Hours show known hours only.</p>' if stats.get('totals',{}).get('unknown_hours_duties') else ''
    warnings += '<p>Availability could not be computed.</p>' if stats.get('availability_error') else ''
    warnings += '<p>Repeated person/slot assignments found; review the saved rota.</p>' if stats.get('duplicate_person_slot_assignments') else ''
    return '<p>'+e(explanation)+'</p>'+warnings+_table([(e(label),'') for _,label,_,_ in FIELDS],[[person_button(r['person_id'],r['name']) if k=='name' else e(r.get(k)) for k,_,_,_ in FIELDS] for r in stats.get('people',[])],'Individual duty statistics',cls='tbl stats-print')+_table([(h,'') for h in ['Member','Call level','Unit','Duty type','Count']],[[person_button(r['person_id'],r['name']),e(r['call_level']),e(r['unit']),e(t['label']),e(r['duty_type_counts'].get(t['key'],0))] for r in stats.get('people',[]) for t in stats.get('by_duty_type',[]) if r['duty_type_counts'].get(t['key'],0)],'Individual duty-type breakdown',cls='tbl stats-print')+'<p>Source fingerprint: '+e(stats.get('data_fingerprint'))+'</p>'


def html_register(data):
    from app.services.rota_report_360 import _table, e
    fields = REGISTER[:11]
    return _table([(e(label),'') for _,label,_,_ in fields],[[person_button(r.get('person_id'),r.get('person')) if k=='person' else e(str(r.get(k)).replace('T',' ') if k in ('starts_at','ends_at') and r.get(k) else r.get(k)) for k,_,_,_ in fields] for r in data.get('duty_register',[])],'Complete duty register','Unassigned slots are included and never add to person totals.',cls='tbl stats-print')


def write_statistics(ws,data,table,heading,unavailable,formats):
    r=heading(ws,'Individual duty statistics','Same saved-month source as Duty Analysis. Counts and hours are separate; available days give context. Hours are known hours; missing timings are excluded and flagged.')
    if unavailable(ws,'individual_statistics',r):
        return
    stats=data['individual_statistics']
    columns=statistics_columns(stats)
    table(ws,r,0,[(label,kind,width) for _,label,kind,width in columns],statistics_values(stats))
    ws.freeze_panes(r+1,3)
    ws.write_string(r+len(stats.get('people',[]))+3,0,'Source fingerprint: '+str(stats.get('data_fingerprint','')),formats['text'])
    ws.write_string(r+len(stats.get('people',[]))+4,0,'Status: '+str(stats.get('period_status',''))+'; fairness: '+str(stats.get('allocation_mode','')),formats['text'])
    if stats.get('availability_error'):
        ws.write_string(r+len(stats.get('people',[]))+5,0,'Availability unavailable: '+stats['availability_error'],formats['text'])


def write_register(ws,data,table,heading,unavailable):
    r=heading(ws,'Complete duty register','Every active saved assignment plus unassigned slots; open rows never add to person totals.')
    if unavailable(ws,'duty_register',r):
        return
    table(ws,r,0,[(label,kind,width) for _,label,kind,width in REGISTER],[[row.get(k) for k,_,_,_ in REGISTER] for row in data['duty_register']])
    ws.freeze_panes(r+1,2)
