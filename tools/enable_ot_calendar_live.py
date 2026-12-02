"""Owner-authorized OT switch activation with read-only operational data guards."""

import argparse
import json
from pathlib import Path
import sys

import httpx
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tools"))
from audit_duty_type_fairness_readonly import DATABASE, variables  # noqa: E402
from apply_reviewed_chad_timing import guards, sha  # noqa: E402
from app.db.session import Base  # noqa: E402

ORIGIN = "https://rotaanaesthesiacmc-production-a630.up.railway.app"
ENDPOINT = "/api/v1/admin/ot-calendar-settings"


def snapshot(engine):
    with Session(engine) as db:
        assert db.scalar(text("SHOW transaction_read_only")) == "on"
        result = guards(db)
        for name in ("duty_slots", "ot_calendars", "ot_calendar_versions"):
            table = Base.metadata.tables[name]
            rows = [dict(row) for row in db.execute(select(table).order_by(table.c.id)).mappings()]
            result[name] = {"rows": len(rows), "sha256": sha(rows)}
        return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--enable", action="store_true", help="Explicitly activate the owner-approved switch")
    args = parser.parse_args()
    values = variables(DATABASE)
    engine = create_engine(values["DATABASE_PUBLIC_URL"].replace("postgresql://", "postgresql+psycopg://", 1),
        connect_args={"connect_timeout": 12, "options": "-c default_transaction_read_only=on"})
    credentials = {}
    for line in (ROOT / "cred/Login.txt").read_text(encoding="utf-8-sig").splitlines():
        key, sep, value = line.partition(":")
        if sep:
            credentials[key.strip().lower()] = value.strip()
    report = {"status": "running", "activation_requested": args.enable, "allocations_applied": False}
    try:
        before = snapshot(engine)
        with httpx.Client(base_url=ORIGIN, timeout=30) as client:
            auth = client.post("/api/v1/auth/sign-in", json={"username": credentials["username"], "password": credentials["password"]})
            assert auth.status_code == 200, "Production sign-in failed"
            client.headers["Authorization"] = "Bearer " + auth.json()["token"]
            response = client.get(ENDPOINT)
            assert response.status_code == 200, f"Settings read failed: HTTP {response.status_code}"
            initial = response.json()
            assert initial["schema_ready"], "Production OT schema is not ready"
            report["before_enabled"] = initial["enabled"]
            if args.enable and not initial["enabled"]:
                response = client.put(ENDPOINT, json={"enabled": True, "base_revision": initial["revision"]})
                assert response.status_code == 200, f"Activation failed: HTTP {response.status_code}; refresh before retry"
            final = client.get(ENDPOINT).json()
            if args.enable:
                assert final["enabled"] is True
            units = client.get("/api/v1/units")
            assert units.status_code == 200
            if final["enabled"] and units.json():
                calendar = client.get(f"/api/v1/admin/ot-calendars/{units.json()[0]['id']}")
                assert calendar.status_code == 200
                report["calendar_read_http"] = 200
            report["settings"] = final
        after = snapshot(engine)
        report["operational_and_calendar_data_unchanged"] = before == after
        assert before == after, "Operational data changed during verification; investigate concurrent activity"
        report["status"] = "PASS"
    finally:
        engine.dispose()
        (ROOT / "docs/allocation-progress/ot-admin-switch-live.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
