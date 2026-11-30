"""Reconciliation across saved-month API, final report and both exports."""
from collections import Counter
from io import BytesIO
import openpyxl
from sqlalchemy import select
from app.models import DutyAssignment, DutySlot, LeaveRequest, RotaPeriod
from uuid import UUID
from datetime import date
from app.services.duty_statistics import build_monthly_statistics
from app.services import rota_report_360 as report
from app.api.v1.analysis import get_monthly_statistics
from tests.test_rota_report_360 import make_session, seed_realistic_month, _no_verify, MONTH


def test_monthly_register_person_types_hours_and_report_parity(monkeypatch):
    db=make_session()
    try:
        _no_verify(monkeypatch)
        seed_realistic_month(db,history_months=0,evil_name=True)
        stats=build_monthly_statistics(db,MONTH)
        assert stats['availability_error'] is None
        assignments=[e for e in stats['register'] if e['assignment_id']]
        assert len({e['assignment_id'] for e in assignments})==len(assignments)==stats['totals']['duties']
        assert stats['totals']['ordinary']+stats['totals']['extra']==len(assignments)
        assert stats['totals']['unassigned']>0
        for person in stats['people']:
            duties=[e for e in assignments if e['person_id']==person['person_id']]
            assert person['total']==len(duties)==sum(person['duty_type_counts'].values())
            assert person['total']==person['regular']+person['hours24']
            assert person['hours']==round(sum(e['hours'] for e in duties),2)
        assert Counter(e['duty_type'] for e in assignments)==Counter({r['key']:r['total'] for r in stats['by_duty_type']})
        api=get_monthly_statistics(MONTH,db)
        data=report.build_report_data(db,MONTH)
        assert 'individual_statistics' not in data['section_errors']
        assert 'duty_register' not in data['section_errors']
        assert stats==api==data['individual_statistics']
        assert stats['register']==data['duty_register']
        text=report.render_html(data)
        assert 'Individual duty statistics' in text and 'Complete duty register' in text
        assert '<script>alert' not in text
        assert 'id="person-duty-data"' in text
        assert 'data-report-person="'+stats['people'][0]['person_id']+'"' in text
        assert '<script src=' not in text
        import re
        embedded=re.search(r'<script type="application/json" id="person-duty-data">(.*?)</script>',text,re.S).group(1)
        import json
        assert json.loads(embedded)['register']==stats['register']
        assert '<' not in embedded
        assert stats['data_fingerprint'] in text
        workbook=openpyxl.load_workbook(BytesIO(report.render_xlsx(data)),data_only=True)
        assert 'Individual statistics' in workbook.sheetnames and 'Duty register' in workbook.sheetnames
        values=list(workbook['Individual statistics'].values)
        assert any(stats['data_fingerprint'] in str(v) for row in values for v in row)
        headers=next(row for row in values if 'Available days' in row)
        assert 'Regular' in headers and 'Hours' in headers and 'Member ID' in headers
        register=list(workbook['Duty register'].values)
        assert any('Assignment ID' in row for row in register)
        assert sum(1 for row in register if any(e['assignment_id'] in row for e in assignments))==len(assignments)
        slot=db.get(DutySlot,UUID(assignments[0]['slot_id']))
        slot.ends_at=slot.starts_at;db.commit()
        missing=build_monthly_statistics(db,MONTH)
        assert missing['totals']['duties']==stats['totals']['duties']
        assert missing['totals']['unknown_hours_duties']>=1
        assert next(e for e in missing['register'] if e['assignment_id']==assignments[0]['assignment_id'])['hours'] is None
        assert sum(p['unknown_hours_duties'] for p in missing['people'])==missing['totals']['unknown_hours_duties']

    finally:
        db.close()


def test_saved_changes_and_approval_refresh_canonical_payload(monkeypatch):
    db=make_session()
    try:
        _no_verify(monkeypatch)
        seed_realistic_month(db,history_months=0)
        before=build_monthly_statistics(db,MONTH)
        person=next(p for p in before['people'] if p['available_days'] is not None and p['available_days']>0)
        for _ in range(2):
            db.add(LeaveRequest(person_id=UUID(person['person_id']),leave_type='ANNUAL_LEAVE',leave_slot='AM',starts_on=date(2026,5,12),ends_on=date(2026,5,12),status='approved'))
        db.commit()
        fractional=build_monthly_statistics(db,MONTH)
        assert next(p for p in fractional['people'] if p['person_id']==person['person_id'])['available_days']==person['available_days']-0.5
        before=fractional
        assignment=db.scalar(select(DutyAssignment).where(DutyAssignment.status.in_(['draft','assigned','confirmed'])))
        assignment.status='cancelled';db.commit()
        changed=get_monthly_statistics(MONTH,db)
        assert changed['totals']['duties']==before['totals']['duties']-1
        assert changed['data_fingerprint']!=before['data_fingerprint']
        period=db.scalar(select(RotaPeriod).where(RotaPeriod.starts_on==report.month_bounds(MONTH)[0]))
        period.status='published';db.commit()
        published=get_monthly_statistics(MONTH,db)
        assert published['period_status']=='published'
        assert published['totals']==changed['totals']
        assert report.build_report_data(db,MONTH)['individual_statistics']==published
        assert not db.new and not db.dirty and not db.deleted
    finally:
        db.close()
