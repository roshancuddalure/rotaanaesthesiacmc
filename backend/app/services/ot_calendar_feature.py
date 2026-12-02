"""Database-backed OT switch shared by every worker and scheduling entry point."""

from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import func, inspect, select, text

from app.core.config import settings
from app.models import OtCalendar, RuleSetting, RuleVersion, Unit
from app.services.reference_registry import audit

KEY = "features.ot_calendar"
NAME = "Application feature settings"
LOCK = "duty-rota:ot-calendar-feature"


def _read(db):
    with db.no_autoflush:
        return db.execute(select(RuleSetting.value).join(RuleVersion).where(
            RuleVersion.name == NAME, RuleSetting.key == KEY)).scalar_one_or_none()


def is_enabled(db):
    # Hold a shared transaction lock before any scheduling table lock. A toggle
    # waits for in-flight checks; workers never consult a process-local override.
    transaction = db.get_transaction()
    if db.get_bind().dialect.name == "postgresql":
        cached = db.info.get("ot_calendar_feature")
        if transaction is not None and cached and cached[0] is transaction:
            return cached[1] if cached[1] is not None else settings.ot_calendar_enabled
        db.execute(text("SELECT pg_advisory_xact_lock_shared(hashtext(:key))"), {"key": LOCK})
    value = _read(db)
    enabled = value.get("enabled") if value else None
    if enabled is not None and not isinstance(enabled, bool):
        raise HTTPException(503, "Invalid saved OT setting; ask an administrator to repair it")
    if db.get_bind().dialect.name == "postgresql":
        db.info["ot_calendar_feature"] = (db.get_transaction(), enabled)
    return enabled if enabled is not None else settings.ot_calendar_enabled


def status(db):
    enabled = is_enabled(db)
    value = _read(db) or {}
    tables = set(inspect(db.connection()).get_table_names())
    ready = {"ot_calendars", "ot_calendar_versions"}.issubset(tables)
    saved_units = db.scalar(select(func.count()).select_from(OtCalendar)) if ready else 0
    active_units = db.scalar(select(func.count()).select_from(Unit).where(Unit.active_status == "active"))
    return {"enabled": enabled, "revision": value.get("revision", "environment"),
            "schema_ready": ready, "saved_units": saved_units, "active_units": active_units,
            "changed_by": value.get("changed_by"), "changed_at": value.get("changed_at"),
            "warning": "Missing or incomplete OT calendars can block new allocations. Disabling removes OT-calendar staffing protection; call eligibility, leave and rest rules still apply. Existing duties and saved calendars are preserved."}


def update(db, payload, operator):
    if db.get_bind().dialect.name == "postgresql":
        # Exclusive first, matching is_enabled -> scheduling_inputs lock order.
        db.execute(text("SET LOCAL lock_timeout = '5s'"))
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": LOCK})
    db.info.pop("ot_calendar_feature", None)
    from app.services.scheduling_inputs import lock_inputs
    lock_inputs(db)
    before = status(db)
    if payload.base_revision != before["revision"]:
        raise HTTPException(409, "OT setting changed. Reload before changing it again.")
    if payload.enabled and not before["schema_ready"]:
        raise HTTPException(409, "Install the OT calendar database migration before enabling it.")
    if payload.enabled == before["enabled"]:
        return before
    version = db.scalar(select(RuleVersion).where(RuleVersion.name == NAME))
    if version is None:
        version = RuleVersion(name=NAME, effective_from=date.today())
        db.add(version)
        db.flush()
    row = db.scalar(select(RuleSetting).where(RuleSetting.rule_version_id == version.id, RuleSetting.key == KEY))
    if row is None:
        row = RuleSetting(rule_version_id=version.id, key=KEY, value={})
        db.add(row)
    row.value = {"enabled": payload.enabled, "revision": str(uuid4()),
                 "changed_by": operator.display_name or operator.username,
                 "changed_at": datetime.now(timezone.utc).isoformat()}
    db.flush()
    audit(db, operator, "ot_calendar_feature_changed", row.id,
          {"before": before["enabled"], "after": payload.enabled, "revision": row.value["revision"]})
    db.flush()
    db.info.pop("ot_calendar_feature", None)
    result = status(db)
    db.commit()
    return result
