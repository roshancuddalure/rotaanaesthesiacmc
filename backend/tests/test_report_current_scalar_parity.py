"""Compare every report section with the retained ORM current-month loader."""
from datetime import date, datetime

import pytest
from sqlalchemy import inspect, select

from app.models import DutyAssignment, DutySlot, Person, PersonPosting, RotaPeriod
from app.services import rota_report_360 as report
from tests.test_rota_report_360 import make_session, seed_realistic_month


@pytest.mark.parametrize('seed', range(8))
def test_current_scalar_snapshot_matches_complete_orm_report(monkeypatch, seed):
    with make_session() as db:
        seed_realistic_month(db, month='2026-06', members_per_unit=6,
                             history_months=1, open_every=7, copies=1)
        for index, row in enumerate(db.scalars(select(DutyAssignment).order_by(DutyAssignment.id))):
            row.status = ('assigned', 'confirmed', 'draft', 'cancelled', 'ASSIGNED')[(index + seed) % 5]
        for index, slot in enumerate(db.scalars(select(DutySlot).order_by(DutySlot.id))):
            if (index + seed) % 11 == 0:
                slot.template_status = 'excluded'
        person = Person(canonical_name=f'Zero duty current scalar {seed}',
                        call_level='4TH_CALL', active_status='active')
        db.add(person)
        db.flush()
        unit_id = next(db.scalars(select(PersonPosting.unit_id)))
        db.add(PersonPosting(person_id=person.id, unit_id=unit_id, posting_type='4TH_CALL',
                             starts_on=date(2026, 6, 1), source='unit_board'))
        period = db.scalar(select(RotaPeriod).where(RotaPeriod.starts_on == date(2026, 6, 1)))
        if seed in (6, 7):
            # An older historical period cannot displace the working period.
            db.add(RotaPeriod(name='Older historical shadow', starts_on=period.starts_on,
                             ends_on=period.ends_on, status='historical',
                             created_at=datetime(2020, 1, 1)))
        db.commit()
        now = datetime(2026, 11, 29, 8, 0)
        monkeypatch.setattr(report, '_independent_check', lambda *_: {
            'available': False, 'error': 'Deterministic parity fixture'})
        original = report._load_report_core
        monkeypatch.setattr(report, '_load_report_core', report.load_month_core)
        expected = report.build_report_data(db, '2026-06', now=now)
        db.expire_all()
        monkeypatch.setattr(report, '_load_report_core', original)
        actual = report.build_report_data(db, '2026-06', now=now)
        assert not actual['section_errors']
        assert actual == expected
        assert any(row['name'] == person.canonical_name and row['total'] == 0
                   for row in actual['workload'])


def test_public_context_keeps_session_bound_entities_and_build_uses_snapshots(monkeypatch):
    with make_session() as db:
        seed_realistic_month(db, month='2026-06', members_per_unit=6,
                             history_months=0, open_every=7, copies=1)
        context = report.load_context(db, '2026-06')
        slot = context.core.slots[0]
        assert inspect(slot).session is db
        assert inspect(slot.unit).session is db
        assert context.units[slot.unit_id] is slot.unit
        assert inspect(context.core.active[0]).session is db
        assert inspect(context.core.postings[0]).session is db
        assert inspect(context.persons[context.core.active[0].person_id]).session is db
        entities = [context.core.period, *context.core.slots, *context.core.active,
                    *context.core.postings, *context.units.values(),
                    *context.persons.values(), *context.ledger, *context.batches]
        entities.extend(row.person for row in context.core.active)
        entities.extend(row.person for row in context.core.postings)
        entities.extend(row.unit for row in context.core.postings)
        assert all(inspect(entity).session is db for entity in entities if entity is not None)
        seen = []
        original = report.load_context

        def recording_context(*args, **kwargs):
            seen.append(kwargs.get('snapshots', False))
            return original(*args, **kwargs)

        monkeypatch.setattr(report, 'load_context', recording_context)
        data = report.build_report_data(db, '2026-06')
        assert seen == [True]
        assert not data['section_errors']
