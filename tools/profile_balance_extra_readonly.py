"""Profile saved-month planners without changing the operational database.

Supply Railway Postgres variables JSON on stdin. Output contains function names,
aggregate counts and timings only, never names, IDs, assignments or credentials.
Profiling overhead changes timings; overlapping cumulative totals are attribution,
not an end-to-end performance or GPU-benefit claim.
"""
import argparse
import cProfile
from datetime import datetime, timezone
import json
from pathlib import Path
import pstats
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--month", default="2026-11")
    parser.add_argument("--workload", choices=["balance", "extra", "both"], default="both")
    args = parser.parse_args()
    if args.output.exists():
        raise RuntimeError("Preserve earlier profile evidence")
    from sqlalchemy import create_engine, text
    from sqlalchemy.orm import Session
    from app.services import balance_duties, extra_duty

    variables = json.loads(sys.stdin.read())
    url = variables["DATABASE_PUBLIC_URL"].replace("postgresql://", "postgresql+psycopg://", 1)
    engine = create_engine(url, connect_args={"connect_timeout": 12,
        "options": "-c default_transaction_read_only=on -c statement_timeout=30000"})
    evidence = {"at": datetime.now(timezone.utc).isoformat(), "month": args.month,
                "operational_writes": 0, "identifiers_exported": False,
                "purpose": "Attribution only. Profiling affects latency; cumulative times overlap.",
                "profiles": []}
    try:
        with Session(engine, autoflush=False) as db:
            db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
            assert db.scalar(text("SHOW transaction_read_only")) == "on"
            evidence["database_enforced_readonly"] = True
            workloads = []
            if args.workload in {"balance", "both"}:
                workloads.append(("balance", lambda: balance_duties.plan_balance(db, args.month)))
            if args.workload in {"extra", "both"}:
                workloads.append(("extra_standard", lambda: extra_duty.plan_extra_duties(db, args.month)))
                workloads.append(("extra_all_units", lambda: extra_duty.plan_extra_duties(db, args.month, "all_units")))
            for name, call in workloads:
                print(json.dumps({"phase": "profiling", "workload": name}), flush=True)
                profile = cProfile.Profile()
                started = perf_counter()
                try:
                    result = profile.runcall(call)
                except extra_duty.ExtraDutyError as exc:
                    evidence["profiles"].append({"workload": name,
                        "wall_seconds": perf_counter() - started,
                        "status": "planner_refused", "code": exc.code})
                    args.output.write_text(json.dumps(evidence, indent=2), encoding="utf-8")
                    continue
                stats = pstats.Stats(profile)
                rows = [{"function": f"{Path(key[0]).name}:{key[1]}:{key[2]}",
                         "calls": values[1], "self_seconds": values[2],
                         "cumulative_seconds": values[3]}
                        for key, values in stats.stats.items()]
                summary = result.get("summary", {})
                evidence["profiles"].append({"workload": name,
                    "wall_seconds": perf_counter() - started,
                    "profile_cpu_seconds": stats.total_tt,
                    "summary": {k: summary[k] for k in ["moves", "swaps", "work", "work_budget",
                        "slots_considered", "assigned", "unfilled"] if k in summary},
                    "by_self": sorted(rows, key=lambda x: x["self_seconds"], reverse=True)[:45],
                    "by_cumulative": sorted(rows, key=lambda x: x["cumulative_seconds"], reverse=True)[:45],
                    "ranking_functions": [x for x in rows if any(s in x["function"] for s in
                        ["rank_candidates", "justice_key", ":sorted", ":sort", ":gain", ":ranks"])]})
                args.output.write_text(json.dumps(evidence, indent=2), encoding="utf-8")
            evidence["orm_dirty_count"] = len(db.dirty)
            evidence["orm_new_count"] = len(db.new)
            assert not db.dirty and not db.new
            db.rollback()
            evidence["rollback_complete"] = True
            evidence["status"] = "ok"
    except Exception as exc:
        evidence.update(status="failed", error_class=type(exc).__name__)
    finally:
        engine.dispose()
        args.output.write_text(json.dumps(evidence, indent=2), encoding="utf-8")
    print(json.dumps({"status": evidence["status"], "profiles": len(evidence["profiles"])}))


if __name__ == "__main__":
    main()
