"""Persisted switch: authority, stale clients, scheduling fingerprints and guards."""

from sqlalchemy import select

from app.core.config import settings
from app.models import NormalizationEvent, RuleSetting, RuleVersion
from app.services import ot_calendar_feature as feature
from app.services.scheduling_snapshot import capture
from tests.test_ot_calendar_api import api as api, url  # noqa: F401

API = "/api/v1/admin/ot-calendar-settings"


def change(client, enabled, revision=None):
    revision = revision or client.get(API).json()["revision"]
    return client.put(API, json={"enabled": enabled, "base_revision": revision})


def test_disabled_switch_is_accessible_and_persists_across_sessions(api, monkeypatch):
    client, sessions, unit_id, _, _ = api
    monkeypatch.setattr(settings, "ot_calendar_enabled", False)
    before = client.get(API).json()
    assert before["enabled"] is False and before["schema_ready"] is True
    assert client.get(url(unit_id)).status_code == 503
    result = change(client, True)
    assert result.status_code == 200, result.text
    assert result.json()["enabled"] is True
    assert result.json()["changed_by"] == "OT Admin"
    assert client.get(url(unit_id)).status_code == 200
    with sessions() as db:
        assert feature.is_enabled(db) is True
        event = db.scalar(select(NormalizationEvent).where(NormalizationEvent.action == "ot_calendar_feature_changed"))
        assert event.entity_id is not None
        assert event.details["before"] is False and event.details["after"] is True
    assert change(client, False).json()["enabled"] is False
    assert client.get(url(unit_id)).status_code == 503
    # Environment fallback never overrides an explicit saved false.
    monkeypatch.setattr(settings, "ot_calendar_enabled", True)
    assert client.get(API).json()["enabled"] is False


def test_stale_client_cannot_reenable_and_noop_does_not_add_history(api):
    client, sessions, _, _, _ = api
    base = client.get(API).json()["revision"]
    assert change(client, False, base).status_code == 200
    assert change(client, True, base).status_code == 409
    assert change(client, False).status_code == 200
    with sessions() as db:
        assert db.query(NormalizationEvent).filter_by(action="ot_calendar_feature_changed").count() == 1
        assert db.query(RuleVersion).filter_by(name=feature.NAME).count() == 1
        assert db.query(RuleSetting).filter_by(key=feature.KEY).count() == 1


def test_switch_requires_admin_for_reads_and_writes_even_when_disabled(api):
    client, _, _, state, _ = api
    assert change(client, False).status_code == 200
    state["user"].role = "rota_board_member"
    assert client.get(API).status_code == 403
    assert client.put(API, json={"enabled": True, "base_revision": "environment"}).status_code == 403


def test_strict_input_and_changed_snapshot_when_toggled(api):
    client, sessions, _, _, _ = api
    with sessions() as db:
        before = capture(db).digest
    for enabled in ("false", 0, None):
        assert client.put(API, json={"enabled": enabled, "base_revision": "environment"}).status_code == 422
    assert change(client, False).status_code == 200
    with sessions() as db:
        after = capture(db).digest
    assert before != after
    assert change(client, True).status_code == 200
    with sessions() as db:
        assert capture(db).digest != before  # revision prevents ABA stale previews


def test_enable_refuses_missing_migration(api, monkeypatch):
    client, _, _, _, _ = api
    assert change(client, False).status_code == 200
    original = feature.status
    monkeypatch.setattr(feature, "status", lambda db: {**original(db), "schema_ready": False})
    response = change(client, True)
    assert response.status_code == 409
    assert client.get(API).json()["enabled"] is False
