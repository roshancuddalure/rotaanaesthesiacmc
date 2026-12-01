"""Independent weekend calendars are enforced across allocation entry points."""
from datetime import date
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, DutySlot, Person
from app.services import balance_duties as bd, extra_duty as ed
from app.services.extra_duty_verify import check_month
from app.services.rota_assignment import validate_assignment
from app.services.rota_eligibility import eligibility
from app.services.rota_rules import DutyRule, get_phase_one_rules
from app.services.rota_template import TemplateGenerationOptions, duty_rules_for_day, generate_empty_template
from tests.test_extra_duty import db, user, assign, edit_rules, make_slot  # noqa:F401
from tests.test_sunday_duty_rules import PAC, configure_world
from tests.test_rota_rules_api import api, body_of, rule, RULES  # noqa:F401

SATURDAY = date(2026, 5, 2)


def configure_saturday(db, saturday=False, sunday=False):
    unit, person = configure_world(db, sunday)
    edit_rules(db, lambda rules: setattr(rules.duty_rules_by_key[PAC], 'allocate_on_saturday', saturday))
    return unit, person


@pytest.mark.parametrize('key,group', [('MAIN_PAC_PG', 'pac'), ('OTHER', 'other')])
def test_legacy_saturday_default_preserves_existing_calendar(key, group):
    rule = DutyRule(key=key, label=key, group=group, duration_hours=8)
    assert rule.allocate_on_saturday
    assert rule.allocate_on_sunday is (group != 'pac')
    assert DutyRule.model_validate(rule.model_dump()).allocate_on_saturday


@pytest.mark.parametrize('saturday,sunday,expected', [(False, False, 21), (False, True, 26), (True, False, 26), (True, True, 31)])
def test_actual_template_respects_independent_weekend_choices(db, saturday, sunday, expected):
    configure_saturday(db, saturday, sunday)
    generate_empty_template(db, '2026-05', TemplateGenerationOptions(duty_keys=[PAC]))
    rows = list(db.scalars(select(DutySlot)))
    assert len(rows) == expected
    assert sum(row.duty_date.weekday() == 5 for row in rows) == (5 if saturday else 0)
    assert sum(row.duty_date.weekday() == 6 for row in rows) == (5 if sunday else 0)


@pytest.mark.parametrize('saturday,sunday', [(False, False), (False, True), (True, False), (True, True)])
@pytest.mark.parametrize('day', [SATURDAY, date(2026, 5, 3), date(2026, 5, 4)])
def test_shared_eligibility_matches_calendar_without_changing_rest_flags(db, saturday, sunday, day):
    unit, person = configure_saturday(db, saturday, sunday)
    rule = get_phase_one_rules(db)[1].duty_rules_by_key[PAC]
    slot = make_slot(db, unit, day, duty_type=PAC, hours=8)
    context = SimpleNamespace(person=person, posting_type='1ST_CALL', day=day)
    expected = saturday if day.weekday() == 5 else sunday if day.weekday() == 6 else True
    assert eligibility(context, slot, rule).eligible is expected
    assert bool(duty_rules_for_day([rule], day, date(2026, 5, 1))) is expected
    assert rule.duration_hours == 8 and not rule.is_24hr


@pytest.mark.parametrize('mode', ['standard', 'all_units'])
def test_extra_and_manual_assignment_cannot_bypass_saturday_switch(db, mode):
    unit, person = configure_saturday(db)
    slot = make_slot(db, unit, SATURDAY, duty_type=PAC, hours=8)
    db.commit()
    validation = validate_assignment(db, slot=slot, person=person, replace_existing=False)
    assert any(row['code'] == 'saturday_not_allowed' for row in validation['issues'])
    plan = ed.plan_extra_duties(db, '2026-05', mode)
    assert plan['summary']['filled'] == 0
    assert plan['decisions'][0]['person_id'] is None
    assert 'Saturday' in plan['decisions'][0]['reason']
    assert not list(db.scalars(select(DutyAssignment)))


def test_saved_assignment_requires_review_and_is_preserved(db):
    unit, person = configure_saturday(db)
    slot = make_slot(db, unit, SATURDAY, duty_type=PAC, hours=8)
    row = assign(db, slot, person)
    row.source = 'safe_auto_fill_draft'
    db.commit()
    assert any(v['code'] == 'saturday_not_allowed' for v in check_month(db, '2026-05')['violations'])
    with pytest.raises(bd.BalanceError) as caught:
        bd.plan_balance(db, '2026-05')
    assert caught.value.code == 'duty_calendar_review_required'
    assert 'Saturday' in str(caught.value)
    assert db.get(DutyAssignment, row.id).person_id == person.id
    assert db.get(DutySlot, slot.id).template_status != 'excluded'


def test_auto_fill_skips_disabled_saturday(db):
    from app.services.rota_auto_fill import run_safe_auto_fill
    unit, _ = configure_saturday(db)
    make_slot(db, unit, SATURDAY, duty_type=PAC, hours=8)
    db.commit()
    assert run_safe_auto_fill(db, '2026-05')['assigned_slots'] == 0
    assert not list(db.scalars(select(DutyAssignment)))


def test_saturday_diagnostics_explain_calendar_instead_of_missing_members(db):
    from app.services.rota_rules_admin import duty_eligibility, member_snapshots, rule_problems
    configure_saturday(db)
    rules = get_phase_one_rules(db)[1]
    people = list(db.scalars(select(Person)))
    counts = duty_eligibility(rules, {}, member_snapshots(people, SATURDAY), SATURDAY)
    assert counts[PAC]['scheduled_today'] is False
    assert counts[PAC]['calendar_day'] == 'Saturday'
    problems = rule_problems(db, rules, duties=counts)
    assert not any(row['duty_key'] == PAC and row['code'] == 'nobody_eligible' for row in problems)


def test_overnight_duty_keeps_full_duration_and_rest_when_saturday_disabled():
    from app.services.rota_rules import default_phase_one_rules
    rule = default_phase_one_rules().duty_rules_by_key['MAIN_1ST_24HR']
    rule.allocate_on_saturday = False
    assert not duty_rules_for_day([rule], SATURDAY, date(2026, 5, 1))
    assert duty_rules_for_day([rule], date(2026, 5, 1), date(2026, 5, 1)) == [rule]
    assert rule.is_24hr and rule.duration_hours == 24 and rule.blocks_elective_next_day


def test_independent_weekend_flags_survive_api_save_history_and_restore(api):
    client, _, _ = api
    original, body = body_of(client)
    assert rule(body, PAC)['allocate_on_saturday'] is True
    assert rule(body, PAC)['allocate_on_sunday'] is False
    rule(body, PAC).update(allocate_on_saturday=False, allocate_on_sunday=True)
    saved = client.put(RULES, json=body)
    assert saved.status_code == 200, saved.text
    assert rule(saved.json(), PAC)['allocate_on_saturday'] is False
    assert rule(saved.json(), PAC)['allocate_on_sunday'] is True
    versions = client.get(f'{RULES}/versions').json()
    detail = client.get(f"{RULES}/versions/{versions[0]['version_id']}").json()
    assert rule(detail['rules'], PAC)['allocate_on_saturday'] is False
    restored = client.post(f"{RULES}/versions/{versions[-1]['version_id']}/restore",
                           json={'base_revision': saved.json()['revision']})
    assert restored.status_code == 200, restored.text
    assert rule(restored.json(), PAC)['allocate_on_saturday'] is True
    assert rule(restored.json(), PAC)['allocate_on_sunday'] is False
    assert restored.json()['revision'] == original['revision']


@pytest.mark.parametrize('engine', ['server', 'local_gpu'])
def test_compute_preview_and_apply_preserve_weekend_calendar(db, user, engine):
    from uuid import UUID
    from app.models import RotaComputeJob
    from app.services import rota_compute as compute, template_compute as template
    from app.services.compute_kernels import ranks
    configure_saturday(db, saturday=False, sunday=True)
    response = template.start(db, '2026-05', user, {
        'duty_keys': [PAC], 'starts_on': '2026-05-01', 'ends_on': '2026-05-04',
        'replace_existing': True}, engine)
    job = db.get(RotaComputeJob, UUID(response['id']))
    for _ in range(100):
        if job.status not in {'queued', 'running'}:
            break
        pending = compute.serialize(job)['frame']
        compute.advance(db, job, job.revision,
                        ranks(pending['rows'], pending['ties']).index(0) if pending else None,
                        pending['token'] if pending else None)
    assert job.status == 'completed'
    assert not list(db.scalars(select(DutySlot)))
    compute.apply_job(db, job, job.revision, user)
    rows = list(db.scalars(select(DutySlot)))
    assert {row.duty_date for row in rows} == {date(2026, 5, 1), date(2026, 5, 3), date(2026, 5, 4)}
