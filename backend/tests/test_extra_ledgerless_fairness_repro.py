"""Disposable regression for ordinary-safe rows created through Extra duties."""
from collections import Counter
from copy import deepcopy
from uuid import UUID

import pytest

from sqlalchemy import select

from app.models import DutyAssignment, ExtraDutyRecord, ExtraDutyBatch
from app.services import balance_duties as balance, extra_duty as extra
from tests.test_balance_duties import db as db, user as user  # noqa: F401
from tests.test_member_proposal_fairness import world


def test_all_extra_safe_no_ledger_rows_can_reach_final_fairness(db, user):
    slots, alpha, beta = world(db)
    proposal = extra.preview(db, '2026-05', user)
    assert proposal['summary']['filled'] == 13
    extra.apply(db, '2026-05', proposal['token'], proposal['plan_hash'], user)
    counts = Counter(a.person_id for a in db.scalars(select(DutyAssignment)))
    assert sorted(counts.values()) == [1, 12]
    records = list(db.scalars(select(ExtraDutyRecord)))
    assert len(records) < 13
    assert balance.movable_count(db, '2026-05') == 13
    final = balance.plan_balance(db, '2026-05')
    assert max(m['after'] for m in final['members']) - min(m['after'] for m in final['members']) <= 2, {
        'records': len(records), 'members': final['members'],
        'overrides': [d['overridden_rules'] for d in proposal['decisions']],
    }
    review = balance.preview(db, '2026-05', user)
    before = {a.id: (a.person_id, a.source, a.override_reason, a.duty_slot.unit_id)
              for a in db.scalars(select(DutyAssignment))}
    ledger_before = {r.id: balance._record_state(r) for r in records}
    applied = balance.apply(db, '2026-05', review['token'], review['plan_hash'], user)
    assert sorted(Counter(a.person_id for a in db.scalars(select(DutyAssignment))).values()) == [6, 7]
    assert len(list(db.scalars(select(ExtraDutyRecord)))) == len(records)
    from app.services.extra_duty_verify import check_month
    assert check_month(db, '2026-05')['ok']
    balance.undo(db, UUID(applied['batch_id']), user)
    assert {a.id: (a.person_id, a.source, a.override_reason, a.duty_slot.unit_id)
            for a in db.scalars(select(DutyAssignment))} == before
    assert {r.id: balance._record_state(r) for r in db.scalars(select(ExtraDutyRecord))} == ledger_before


@pytest.mark.parametrize('tamper', ['none', 'missing_batch', 'wrong_person', 'wrong_unit',
                                  'ledger_decision', 'overrides', 'duplicate_batch',
                                  'ambiguous_batch', 'void_record'])
def test_ledgerless_provenance_never_guesses_missing_or_corrupt_credit(db, tamper):
    slots, alpha, beta = world(db)
    slot = slots[0]
    assignment = DutyAssignment(duty_slot=slot, person=alpha, status='assigned',
                               source=extra.EXTRA_DUTY_SOURCE)
    db.add(assignment)
    db.flush()
    decision = dict(slot_id=str(slot.id), person_id=str(alpha.id), action='assign',
                    home_unit_id=str(slot.unit_id), assigned_unit_id=str(slot.unit_id),
                    ledger=False, overridden_rules=[])
    image = dict(slot_id=str(slot.id), assignment_id=str(assignment.id), person_id=str(alpha.id),
                 unit_id_before=str(slot.unit_id), unit_id_after=str(slot.unit_id))
    batch = ExtraDutyBatch(rota_period_id=slot.rota_period_id, month='2026-05', status='applied',
                          plan_hash='fixture', context_hash='fixture', rules_revision='fixture',
                          summary={'mode':'standard'}, decisions=[decision], before_image=[image])
    if tamper == 'wrong_person':
        decision['person_id'] = str(beta.id)
    elif tamper == 'wrong_unit':
        image['unit_id_before'] = str(beta.postings[0].unit_id)
    elif tamper == 'ledger_decision':
        decision['ledger'] = True
    elif tamper == 'overrides':
        decision['overridden_rules'] = ['monthly_24hr_limit']
    if tamper != 'missing_batch':
        db.add(batch)
    if tamper in {'duplicate_batch', 'ambiguous_batch'}:
        other_decisions = deepcopy([decision])
        if tamper == 'ambiguous_batch':
            other_decisions[0]['ledger'] = True
        db.add(ExtraDutyBatch(rota_period_id=slot.rota_period_id, month='2026-05', status='applied',
            plan_hash='duplicate', context_hash='fixture', rules_revision='fixture',
            summary={'mode':'standard'}, decisions=other_decisions, before_image=deepcopy([image])))
    if tamper == 'void_record':
        db.flush()
        db.add(ExtraDutyRecord(person_id=alpha.id, assignment_id=assignment.id, slot_id=slot.id,
            batch_id=batch.id, month='2026-05', duty_date=slot.duty_date, duty_type=slot.duty_type,
            status='void', overridden_rules=['monthly_24hr_limit'], justice={}, reason='void fixture'))
    db.flush()
    proven = balance._ordinary_extra_rows(db, [assignment], slot.rota_period_id, '2026-05')
    assert (assignment.id in proven) is (tamper == 'none')
