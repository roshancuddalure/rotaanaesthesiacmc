"""Sunday duty requirements are a calendar rule, independent of member eligibility."""
from datetime import date
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models import DutyAssignment, DutySlot
from app.services import balance_duties as bd, extra_duty as ed
from app.services.extra_duty_verify import check_month
from app.services.rota_assignment import validate_assignment
from app.services.rota_eligibility import eligibility
from app.services.rota_rules import DutyRule, default_phase_one_rules, get_phase_one_rules
from app.services.rota_template import TemplateGenerationOptions, duty_rules_for_day, generate_empty_template
from tests.test_extra_duty import (db, user, assign, edit_rules, make_slot, make_unit, member, setup_month)  # noqa:F401

PAC = 'MAIN_PAC_PG'
SUNDAY = date(2026, 5, 3)


@pytest.mark.parametrize('key,group', [('PAC', 'pac'), ('MAIN_PAC_PG', 'pac'), ('RC_PAC_SR_B', 'pac'), ('CUSTOM_PAC', 'other')])
def test_legacy_pac_defaults_to_no_sunday_but_explicit_choice_is_respected(key, group):
    raw = dict(key=key, label=key, group=group, duration_hours=8)
    assert DutyRule(**raw).allocate_on_sunday is False
    assert DutyRule(**raw, allocate_on_sunday=True).allocate_on_sunday is True
    assert DutyRule.model_validate(DutyRule(**raw).model_dump()).allocate_on_sunday is False


def test_other_duties_keep_sundays_and_every_pac_variant_defaults_off():
    rules = default_phase_one_rules()
    assert all(not r.allocate_on_sunday for r in rules.duty_rules if r.group == 'pac')
    assert rules.duty_rules_by_key['MAIN_1ST_24HR'].allocate_on_sunday


def test_sunday_switch_also_applies_to_24_hour_duties_without_affecting_saturdays():
    rule = default_phase_one_rules().duty_rules_by_key['MAIN_1ST_24HR']
    rule.allocate_on_sunday = False
    assert duty_rules_for_day([rule], SUNDAY, date(2026, 5, 1)) == []
    assert duty_rules_for_day([rule], date(2026, 5, 2), date(2026, 5, 1)) == [rule]
    assert rule.is_24hr and rule.blocks_elective_next_day


def configure_world(db, enabled=False):
    unit = make_unit(db, 'SUNDAY_UNIT')
    person = member(db, 'Sunday Member', unit)
    for name in ('Sunday Cover A', 'Sunday Cover B'):
        member(db, name, unit)
    setup_month(db, [unit])
    def update(rules):
        r = rules.duty_rules_by_key[PAC]
        r.active = True
        r.allocate_on_sunday = enabled
        r.allowed_call_levels = ['1ST_CALL']
        r.allowed_cluster_keys = []
    edit_rules(db, update)
    return unit, person


@pytest.mark.parametrize('enabled,expected', [(False, 26), (True, 31)])
def test_actual_month_template_omits_disabled_sundays_without_empty_placeholders(db, enabled, expected):
    configure_world(db, enabled)
    generate_empty_template(db, '2026-05', TemplateGenerationOptions(duty_keys=[PAC]))
    rows = list(db.scalars(select(DutySlot)))
    assert len(rows) == expected
    assert all(enabled or row.duty_date.weekday() != 6 for row in rows)
    assert any(row.duty_date.weekday() == 5 for row in rows)
    assert all(row.duty_type == PAC for row in rows)


@pytest.mark.parametrize('enabled', [False, True])
@pytest.mark.parametrize('day', [date(2026, 5, 2), SUNDAY, date(2026, 5, 4)])
def test_shared_eligibility_and_template_day_policy_agree(db, enabled, day):
    unit, person = configure_world(db, enabled)
    rule = get_phase_one_rules(db)[1].duty_rules_by_key[PAC]
    slot = make_slot(db, unit, day, duty_type=PAC, hours=8)
    context = SimpleNamespace(person=person, posting_type='1ST_CALL', day=day)
    expected = day.weekday() != 6 or enabled
    decision = eligibility(context, slot, rule)
    assert decision.eligible is expected
    assert bool(duty_rules_for_day([rule], day, date(2026, 5, 1))) is expected


@pytest.mark.parametrize('mode', ['standard', 'all_units'])
def test_extra_filling_and_manual_validation_cannot_bypass_disabled_sunday(db, mode):
    unit, person = configure_world(db)
    slot = make_slot(db, unit, SUNDAY, duty_type=PAC, hours=8)
    db.commit()
    validation = validate_assignment(db, slot=slot, person=person, replace_existing=False)
    assert any(row['code'] == 'sunday_not_allowed' for row in validation['issues'])
    plan = ed.plan_extra_duties(db, '2026-05', mode)
    assert plan['summary']['filled'] == 0
    assert plan['decisions'][0]['person_id'] is None
    assert 'Sunday' in plan['decisions'][0]['reason']
    assert not list(db.scalars(select(DutyAssignment)))


def test_saved_sunday_assignment_is_preserved_flagged_and_not_reassigned_to_hide_issue(db):
    unit, person = configure_world(db)
    slot = make_slot(db, unit, SUNDAY, duty_type=PAC, hours=8)
    row = assign(db, slot, person)
    row.source = 'safe_auto_fill_draft'
    db.commit()
    report = check_month(db, '2026-05')
    assert any(v['code'] == 'sunday_not_allowed' for v in report['violations'])
    with pytest.raises(bd.BalanceError) as caught:
        bd.plan_balance(db, '2026-05')
    assert caught.value.code == 'duty_calendar_review_required'
    assert db.get(DutyAssignment, row.id).person_id == person.id
    assert db.get(DutySlot, slot.id).template_status != 'excluded'


def test_turning_sundays_back_on_restores_eligibility_without_changing_call_level(db):
    unit, person = configure_world(db, True)
    slot = make_slot(db, unit, SUNDAY, duty_type=PAC, hours=8)
    rule = get_phase_one_rules(db)[1].duty_rules_by_key[PAC]
    context = SimpleNamespace(person=person, posting_type='1ST_CALL', day=SUNDAY)
    assert eligibility(context, slot, rule).eligible
    context.posting_type = '2ND_CALL'
    person.call_level = '2ND_CALL'
    assert not eligibility(context, slot, rule).eligible


def test_safe_autoassignment_does_not_fill_disabled_sunday(db):
    from app.services.rota_auto_fill import run_safe_auto_fill
    unit, _person = configure_world(db)
    make_slot(db, unit, SUNDAY, duty_type=PAC, hours=8)
    db.commit()
    result = run_safe_auto_fill(db, '2026-05')
    assert result['assigned_slots'] == 0
    assert not list(db.scalars(select(DutyAssignment)))


def test_sunday_diagnostics_do_not_misreport_a_non_running_duty_as_no_members(db):
    from app.services.rota_rules_admin import duty_eligibility, member_snapshots, rule_problems
    from app.models import Person
    configure_world(db)
    rules = get_phase_one_rules(db)[1]
    people = list(db.scalars(select(Person)))
    counts = duty_eligibility(rules, {}, member_snapshots(people, SUNDAY), SUNDAY)
    assert counts[PAC]['scheduled_today'] is False
    assert counts[PAC]['eligible_now'] == 0
    problems = rule_problems(db, rules, duties=counts)
    assert not any(row['duty_key'] == PAC and row['code'] == 'nobody_eligible' for row in problems)
