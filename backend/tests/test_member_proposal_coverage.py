"""Coverage augmentation must repair greedy traps without weakening hard rules."""
from collections import Counter
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, DutySlot, LeaveRequest, RotaComputeJob
from app.services import rota_compute as compute
from app.services.extra_duty_verify import check_month
from app.services.generation_undo import revert
from app.services.rota_candidates import candidate_context
from app.services.rota_optimizer import validate_plan
from tests.test_balance_duties import db as db, user as user  # noqa: F401
from tests.test_balance_duties import (
    assign, edit_rules, relaxed, make_unit, member, setup_month, make_slot,
)


def coverage_world(db, *, protected=False, beta_level='1ST_CALL', beta_included=True,
                   beta_full_leave=False, same_day=False):
    def configure(rules):
        relaxed(rules)
        rules.fairness_rules.allocation_mode = 'equal_counts'
    edit_rules(db, configure)
    unit = make_unit(db, 'UNIT_I')
    other = make_unit(db, 'UNIT_II') if same_day or not beta_included else unit
    alpha = member(db, 'Alpha', unit)
    beta = member(db, 'Beta', other, level=beta_level)
    setup_month(db, [unit, other] if other != unit and beta_included else [unit])
    slots = [make_slot(db, unit, date(2026, 5, n)) for n in ((1, 1) if same_day else (1, 2))]
    if not same_day:
        db.add(LeaveRequest(person=beta, leave_type='ANNUAL_LEAVE',
            leave_slot='FULL_DAY' if beta_full_leave else 'PM',
            starts_on=date(2026, 5, 1) if beta_full_leave else date(2026, 5, 2),
            ends_on=date(2026, 5, 2), status='approved'))
    if protected:
        assign(db, slots[0], alpha, source='manual')
    db.commit()
    return slots, alpha, beta


def completed(db, user, engine='server'):
    response = compute.create_job(db, '2026-05', user, engine)
    job = db.get(RotaComputeJob, UUID(response['id']))
    for _ in range(20):
        if job.status not in {'queued', 'running'}:
            return job, compute.serialize(job)
        pending = job.state.get('pending')
        compute.advance(db, job, job.revision, pending['winner'] if pending else None,
                        pending['public']['token'] if pending else None)
    pytest.fail('Tiny coverage proposal did not complete within20 cooperative steps')


@pytest.mark.parametrize('engine', ['server', 'local_gpu'])
def test_real_member_completion_repairs_greedy_leave_rest_trap(db, user, engine):
    slots, alpha, beta = coverage_world(db)
    before_units = {s.id: s.unit_id for s in slots}
    # Independent full-coverage witness: Beta finishes before PM leave starts;
    # Alpha is free for the next duty. Canonical validation confirms every rule.
    witness = {str(slots[0].id): str(beta.id), str(slots[1].id): str(alpha.id)}
    assert not validate_plan(db, candidate_context(db, '2026-05'),
                             {str(s.id): s for s in slots}, witness)
    job, result = completed(db, user, engine)
    assert result['proposed'] == 2 and result['unresolved'] == 0
    assert Counter(d['person_id'] for d in result['decisions']) == Counter(witness.values())
    assert result['fairness_refinement']['after'][0]['gap'] == 0
    assert db.scalar(select(DutyAssignment.id)) is None
    assert {s.id: s.unit_id for s in db.scalars(select(DutySlot))} == before_units
    assert compute.apply_job(db, job, job.revision, user, dry_run=True)['validated']
    assert db.scalar(select(DutyAssignment.id)) is None
    compute.apply_job(db, job, job.revision, user)
    assert db.query(DutyAssignment).count() == 2
    assert check_month(db, '2026-05')['ok']
    revert(db, job, job.revision, user)
    assert db.scalar(select(DutyAssignment.id)) is None
    assert {s.id: s.unit_id for s in db.scalars(select(DutySlot))} == before_units


def test_same_day_unresolved_duty_can_use_other_included_posted_unit(db, user):
    slots, alpha, beta = coverage_world(db, same_day=True)
    job, result = completed(db, user)
    assert result['proposed'] == 2 and result['unresolved'] == 0
    assert sorted(Counter(d['person_id'] for d in result['decisions']).values()) == [1, 1]
    assert any(d['unit_id'] != d['original_unit_id'] for d in result['decisions'])
    assert db.scalar(select(DutyAssignment.id)) is None
    compute.apply_job(db, job, job.revision, user)
    assert check_month(db, '2026-05')['ok']


@pytest.mark.parametrize('restriction', ['protected', 'excluded_unit', 'wrong_call', 'approved_leave'])
def test_coverage_augmentation_never_bypasses_hard_restriction(db, user, restriction):
    slots, alpha, beta = coverage_world(db,
        protected=restriction == 'protected', beta_included=restriction != 'excluded_unit',
        beta_level='2ND_CALL' if restriction == 'wrong_call' else '1ST_CALL',
        beta_full_leave=restriction == 'approved_leave')
    before = {a.id: (a.person_id, a.duty_slot_id) for a in db.scalars(select(DutyAssignment))}
    job, result = completed(db, user)
    assert result['unresolved'] == 1
    assert all(d['person_id'] != str(beta.id) for d in result['decisions'])
    assert result['fairness_refinement']['status'] == 'review_needed'
    assert result['fairness_refinement']['warnings']
    assert {a.id: (a.person_id, a.duty_slot_id) for a in db.scalars(select(DutyAssignment))} == before
    if restriction == 'protected':
        assert result['decisions'][0]['action'] == 'preserved'
        assert next(iter(before.values()))[0] == alpha.id
