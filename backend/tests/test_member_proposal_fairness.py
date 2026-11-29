"""Real member proposal fairness, including the reported 12-versus-1 shape."""
from collections import Counter
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, DutySlot, RotaComputeJob
from app.services import rota_compute as compute
from app.services.allocation_proposal_fairness import refine_member_proposal
from app.services.rota_candidates import candidate_context
from tests.test_balance_duties import db as db, user as user  # noqa: F401
from tests.test_balance_duties import assign, edit_rules, leave, make_slot, make_unit, member, relaxed, setup_month


def world(db, *, blocked=False, fixed=False):
    def configure(rules):
        relaxed(rules)
        rules.fairness_rules.allocation_mode = 'equal_counts'
    edit_rules(db, configure)
    a = make_unit(db, 'UNIT_I')
    b = make_unit(db, 'UNIT_II')
    alpha = member(db, 'Alpha', a)
    beta = member(db, 'Beta', b)
    setup_month(db, [a, b])
    slots = [make_slot(db, a, date(2026, 5, d)) for d in range(1, 24, 2)]
    slots.append(make_slot(db, b, date(2026, 5, 25)))
    if blocked:
        leave(db, beta, date(2026, 5, 1), date(2026, 5, 24))
    if fixed:
        assign(db, slots[0], alpha, source='manual')
    db.commit()
    return slots, alpha, beta


def decisions(slots, alpha, beta, *, fixed=False):
    return [dict(slot_id=str(s.id), person_id=None if fixed and i == 0 else str(alpha.id if i < 12 else beta.id),
                 person_name='', action='preserved' if fixed and i == 0 else 'proposed', reason='',
                 is_24hr=True, weekend=s.duty_date.weekday() >= 5, score=0, score_parts={})
            for i, s in enumerate(slots)]


def test_virtual_balance_repairs_twelve_vs_one_without_writing(db):
    slots, alpha, beta = world(db)
    original_units = {s.id: s.unit_id for s in slots}
    revised, summary = refine_member_proposal(db, candidate_context(db, '2026-05'),
        {str(s.id): s for s in slots}, decisions(slots, alpha, beta))
    assert summary['before'][0]['gap'] == 11
    assert summary['after'][0]['gap'] == 1
    assert sorted(Counter(d['person_id'] for d in revised).values()) == [6, 7]
    assert summary['status'] == 'within_target'
    assert any(d['unit_id'] != d['original_unit_id'] for d in revised)
    assert db.scalar(select(DutyAssignment.id)) is None
    assert {s.id: s.unit_id for s in db.scalars(select(DutySlot))} == original_units
    assert not db.new and not db.dirty and not db.deleted


def test_protected_saved_duty_stays_fixed_during_virtual_balance(db):
    slots, alpha, beta = world(db, fixed=True)
    old = db.scalar(select(DutyAssignment))
    revised, summary = refine_member_proposal(db, candidate_context(db, '2026-05'),
        {str(s.id): s for s in slots}, decisions(slots, alpha, beta, fixed=True))
    assert revised[0]['action'] == 'preserved' and revised[0]['person_id'] is None
    assert summary['after'][0]['gap'] <= 2
    assert db.get(DutyAssignment, old.id).person_id == alpha.id
    assert slots[0].unit_id == old.duty_slot.unit_id
    assert not db.new and not db.dirty and not db.deleted


def test_leave_is_not_bypassed_to_force_equal_counts(db):
    slots, alpha, beta = world(db, blocked=True)
    revised, summary = refine_member_proposal(db, candidate_context(db, '2026-05'),
        {str(s.id): s for s in slots}, decisions(slots, alpha, beta))
    assert summary['status'] == 'review_needed'
    assert summary['after'][0]['gap'] == 11
    assert all(d['person_id'] != str(beta.id) for d in revised[:-1])
    assert db.scalar(select(DutyAssignment.id)) is None


@pytest.mark.parametrize('engine', ['server', 'local_gpu'])
def test_actual_member_completion_balances_cross_unit_before_review(db, user, engine):
    slots, alpha, beta = world(db)
    before_units = {s.id: s.unit_id for s in slots}
    response = compute.create_job(db, '2026-05', user, engine)
    job = db.get(RotaComputeJob, UUID(response['id']))
    while job.status in {'queued', 'running'}:
        pending = job.state.get('pending')
        compute.advance(db, job, job.revision, pending['winner'] if pending else None,
                        pending['public']['token'] if pending else None)
    result = compute.serialize(job)
    assert result['proposed'] == 13
    assert result['fairness_refinement']['after'][0]['gap'] <= 2
    assert any(d.get('unit_id') != d.get('original_unit_id') for d in result['decisions'])
    assert db.scalar(select(DutyAssignment.id)) is None
    assert compute.apply_job(db, job, job.revision, user, dry_run=True)['validated']
    assert db.scalar(select(DutyAssignment.id)) is None
    assert {s.id: s.unit_id for s in slots} == before_units
    compute.apply_job(db, job, job.revision, user)
    assert sorted(Counter(a.person_id for a in db.scalars(select(DutyAssignment))).values()) == [6, 7]
    from app.services.extra_duty_verify import check_month
    assert check_month(db, '2026-05')['ok']
    from app.services.generation_undo import revert
    revert(db, job, job.revision, user)
    assert db.scalar(select(DutyAssignment.id)) is None
    assert {s.id: s.unit_id for s in db.scalars(select(DutySlot))} == before_units


def test_legacy_atomic_autofill_balances_twelve_vs_one_and_audits_final_holders(db):
    from app.models import RotaAutoFillEvent
    from app.services.rota_auto_fill import run_safe_auto_fill
    slots, alpha, beta = world(db)
    result = run_safe_auto_fill(db, '2026-05')
    assert result['assigned_slots'] == 13
    assert result['summary']['fairness_refinement']['before'][0]['gap'] == 11
    assert result['summary']['fairness_refinement']['after'][0]['gap'] == 1
    rows = list(db.scalars(select(DutyAssignment)))
    assert sorted(Counter(str(a.person_id) for a in rows).values()) == [6, 7]
    events = list(db.scalars(select(RotaAutoFillEvent)))
    for event in events:
        assert event.person_id == db.get(DutyAssignment, event.assignment_id).person_id
    assert any((e.details or {}).get('final_balance') for e in events)


def test_extra_preview_exposes_complete_final_policy_gap(db, user):
    from app.services import extra_duty as ed
    slots, alpha, beta = world(db)
    for slot in slots[:-1]:
        assign(db, slot, alpha)
    db.commit()
    result = ed.plan_extra_duties(db, '2026-05', ed.MODE_ALL_UNITS)
    assert result['summary']['allocation_mode'] == 'equal_counts'
    level = next(r for r in result['summary']['fairness'] if r['call_level'] == '1ST_CALL')
    assert level['minimum'] == 1 and level['maximum'] == 12 and level['gap'] == 11
    assert result['summary']['balance_needed'] is True
    assert 'Balance duties' in result['summary']['fairness_review']
    assert db.query(DutyAssignment).count() == 12
