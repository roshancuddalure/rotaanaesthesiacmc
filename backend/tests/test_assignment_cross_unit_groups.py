"""A unit override must never override effective duty-group eligibility."""
from datetime import date

import pytest
from sqlalchemy import select

from app.models import DutyAssignment
from app.services.rota_assignment import (
    RotaAssignmentError,
    assign_person_to_slot,
    validate_assignment,
)
from app.services.rota_setup import monthly_setup, update_scope_units
from tests.test_rota_eligibility_contract import (
    add_group,
    add_member,
    add_slot,
    add_unit,
    make_sessions,
    write_rules,
)


@pytest.mark.parametrize("case", ["missing_allowed", "excluded", "expired_allowed", "allowed"])
def test_cross_unit_override_preserves_dated_group_eligibility(case):
    engine, sessions = make_sessions()
    try:
        with sessions() as db:
            destination = add_unit(db, "UNIT_I")
            origin = add_unit(db, "UNIT_II")
            allowed = add_group(db, "audit_allowed", "Allowed third call", "3RD_CALL")
            excluded = add_group(db, "audit_excluded", "Excluded third call", "3RD_CALL")
            memberships = []
            if case in {"allowed", "excluded", "expired_allowed"}:
                memberships.append((allowed, date(2026, 1, 1),
                                    date(2026, 5, 9) if case == "expired_allowed" else None))
            if case == "excluded":
                memberships.append((excluded, date(2026, 1, 1), None))
            person = add_member(db, origin, "Cross-unit third call", "3RD_CALL", memberships)
            write_rules(db, {"MAIN_PAC_SR_A": {
                "active": True, "allowed_call_levels": ["3RD_CALL"],
                "allowed_cluster_keys": [allowed.key], "excluded_cluster_keys": [excluded.key],
            }})
            slot = add_slot(db, destination, "MAIN_PAC_SR_A")
            _, scope = monthly_setup(db, "2026-05")
            update_scope_units(db, scope, [origin.id, destination.id], [], True, True)

            validation = validate_assignment(db, slot=slot, person=person, replace_existing=False)
            codes = {issue["code"] for issue in validation["issues"]}
            assert "not_in_unit" in codes
            assert "scope_member_excluded" not in codes
            if case == "allowed":
                assert "call_subgroup_mismatch" not in codes
                result = assign_person_to_slot(
                    db, slot_id=slot.id, person_id=person.id,
                    override_reason="Reviewed cross-unit coverage",
                )
                assert result["assignment"]["person_id"] == str(person.id)
            else:
                assert validation["status"] == "blocked"
                assert "call_subgroup_mismatch" in codes
                with pytest.raises(RotaAssignmentError) as refused:
                    assign_person_to_slot(
                        db, slot_id=slot.id, person_id=person.id,
                        override_reason="This must not bypass the group",
                    )
                assert refused.value.validation["status"] == "blocked"
                assert db.scalar(select(DutyAssignment.id)) is None
    finally:
        engine.dispose()
