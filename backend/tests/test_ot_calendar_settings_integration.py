"""The saved switch controls actual allocation protection, beyond editor access."""

from uuid import uuid4

from app.core.config import settings
from app.models import UserAccount
from app.api.v1.ot_calendar_settings import FeatureUpdate
from app.services import ot_calendar_feature as feature
from app.services.ot_assignment_validation import validate_ot_assignment
from app.services.rota_rules import get_phase_one_rules
from tests.test_ot_assignment_integration import environment as environment, demand  # noqa: F401


def test_saved_switch_controls_canonical_assignment_guard(environment, monkeypatch):
    db, unit, people, target = environment
    demand(db, unit, minimum=4)
    _, rules = get_phase_one_rules(db)
    monkeypatch.setattr(settings, "ot_calendar_enabled", False)
    assert validate_ot_assignment(db, target, people[0], rules, replace_existing=False) is None
    operator = UserAccount(id=uuid4(), username="switch-admin", display_name="Switch Admin",
                           role="computer_admin", password_hash="test")
    db.add(operator)
    db.commit()
    enabled = feature.update(db, FeatureUpdate(enabled=True, base_revision="environment"), operator)
    assert enabled["enabled"] is True
    result = validate_ot_assignment(db, target, people[0], rules, replace_existing=False)
    assert result is not None and result["status"] != "feasible"
    feature.update(db, FeatureUpdate(enabled=False, base_revision=enabled["revision"]), operator)
    assert validate_ot_assignment(db, target, people[0], rules, replace_existing=False) is None
