"""Real reviewed member Apply/Undo across template units, with safety intact."""
from datetime import date
from uuid import UUID

import pytest
from fastapi import HTTPException

from app.models import DutyAssignment, RotaComputeJob
from app.services import rota_compute as compute
from app.services.generation_undo import revert
from tests.test_balance_duties import (
    db as db, user as user, make_unit, member, setup_month, make_slot, edit_rules, relaxed,
)


def prepared(db, user, *, included=True, level='1ST_CALL'):
    edit_rules(db, relaxed)
    original, target = make_unit(db, 'UNIT_I'), make_unit(db, 'UNIT_II')
    setup_month(db, [original, target] if included else [original])
    for index in range(4):
        member(db, f'Original staff {index}', original)
    people = [member(db, f'Target staff {i}', target, level=level) for i in range(4)]
    slot = make_slot(db, original, date(2026, 5, 10))
    db.commit()
    response = compute.create_job(db, '2026-05', user, 'server')
    job = db.get(RotaComputeJob, UUID(response['id']))
    while job.status in {'queued', 'running'}:
        compute.advance(db, job, job.revision)
    state = dict(job.state)
    decision = dict(state['decisions'][0])
    decision.update(person_id=str(people[0].id), person_name=people[0].canonical_name,
                    action='assign', unit_id=str(target.id), original_unit_id=str(original.id), unit=target.name)
    state['decisions'] = [decision]
    job.state = state
    db.commit()
    return job, slot, original, target, people[0]


def test_unit_change_is_read_only_until_reviewed_apply_and_undo_restores_template(db, user):
    job, slot, original, target, person = prepared(db, user)
    dry = compute.apply_job(db, job, job.revision, user, dry_run=True)
    assert dry['validated']
    assert slot.unit_id == original.id and db.query(DutyAssignment).count() == 0
    assert not db.new and not db.dirty and not db.deleted
    compute.apply_job(db, job, job.revision, user)
    db.refresh(slot)
    assert slot.unit_id == target.id
    assert db.query(DutyAssignment).one().person_id == person.id
    assert job.state['result']['unit_changes'] == [dict(
        slot_id=str(slot.id), unit_id_before=str(original.id), unit_id_after=str(target.id))]
    assert revert(db, job, job.revision, user, dry_run=True)['reversal_validated']
    revert(db, job, job.revision, user)
    db.refresh(slot)
    assert slot.unit_id == original.id and db.query(DutyAssignment).count() == 0


@pytest.mark.parametrize('included,level', [(False, '1ST_CALL'), (True, '2ND_CALL')])
def test_unit_change_cannot_bypass_scope_or_call_level(db, user, included, level):
    job, slot, original, _target, _person = prepared(db, user, included=included, level=level)
    with pytest.raises(HTTPException):
        compute.apply_job(db, job, job.revision, user)
    assert slot.unit_id == original.id and db.query(DutyAssignment).count() == 0


def test_unit_change_reversal_refuses_intervening_edit(db, user):
    job, slot, original, _target, _person = prepared(db, user)
    compute.apply_job(db, job, job.revision, user)
    slot.unit_id = original.id
    db.commit()
    with pytest.raises(HTTPException):
        revert(db, job, job.revision, user)
    assert db.query(DutyAssignment).count() == 1
