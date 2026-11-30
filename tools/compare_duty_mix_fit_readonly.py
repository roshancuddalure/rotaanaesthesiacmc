"""Compare preserved and optimized duty-mix full plans in one read-only snapshot."""
import importlib.util
import json
from pathlib import Path
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def main():
    from sqlalchemy import create_engine, text
    from sqlalchemy.orm import Session
    from app.services import allocation_duty_mix as mix, balance_duties as balance
    output, legacy_source = map(Path, sys.argv[1:3])
    if output.exists():
        raise RuntimeError("Preserve earlier evidence")
    spec = importlib.util.spec_from_file_location("duty_mix_preserved_profile_baseline", legacy_source)
    legacy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(legacy)
    optimized = mix.refine_duty_mix
    variables = json.loads(sys.stdin.read())
    url = variables["DATABASE_PUBLIC_URL"].replace("postgresql://", "postgresql+psycopg://", 1)
    engine = create_engine(url, connect_args={"connect_timeout": 12,
        "options": "-c default_transaction_read_only=on -c statement_timeout=30000"})
    evidence = {"month": "2026-11", "operational_writes": 0, "identifiers_exported": False,
                "source": "same_repeatable_read_snapshot", "runs": []}
    results = []
    try:
        with Session(engine, autoflush=False) as db:
            db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
            assert db.scalar(text("SHOW transaction_read_only")) == "on"
            evidence["database_enforced_readonly"] = True
            for label, implementation in [("preserved", legacy.refine_duty_mix), ("optimized", optimized)]:
                stage = {"name": label}
                def measured(*args, **kwargs):
                    started = perf_counter()
                    try:
                        return implementation(*args, **kwargs)
                    finally:
                        stage["duty_mix_wall_seconds"] = perf_counter() - started
                mix.refine_duty_mix = measured
                print(json.dumps({"phase": "planning", "implementation": label}), flush=True)
                started = perf_counter()
                plan = balance.plan_balance(db, "2026-11")
                stage["total_wall_seconds"] = perf_counter() - started
                stage["plan_hash"] = plan["plan_hash"]
                stage["move_rows"] = len(plan["moves"])
                stage["before_score"] = plan["summary"]["duty_mix_refinement"]["before_score"]
                stage["after_score"] = plan["summary"]["duty_mix_refinement"]["after_score"]
                results.append(plan)
                evidence["runs"].append(stage)
                output.write_text(json.dumps(evidence, indent=2), encoding="utf-8")
            a, b = results
            evidence["parity"] = {"plan_hash": a["plan_hash"] == b["plan_hash"],
                "context_hash": a["context_hash"] == b["context_hash"],
                "moves": a["moves"] == b["moves"],
                "members": a["members"] == b["members"],
                "duty_mix_summary": a["summary"]["duty_mix_refinement"] == b["summary"]["duty_mix_refinement"]}
            evidence["orm_dirty_count"] = len(db.dirty)
            evidence["orm_new_count"] = len(db.new)
            assert not db.dirty and not db.new
            assert all(evidence["parity"].values())
            db.rollback()
            evidence["rollback_complete"] = True
            evidence["status"] = "ok"
    except Exception as exc:
        evidence.update(status="failed", error_class=type(exc).__name__)
    finally:
        mix.refine_duty_mix = optimized
        engine.dispose()
        output.write_text(json.dumps(evidence, indent=2), encoding="utf-8")
    print(json.dumps({"status": evidence["status"], "parity": evidence.get("parity")}))


if __name__ == "__main__":
    main()
