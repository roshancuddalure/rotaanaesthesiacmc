"""Capture anonymous numeric ordering inputs from a disposable monthly fixture.

Ordinal encoding preserves full lexicographic order, including date/name/UUID
tie-breaks, without exporting any of those original fields. Instrumentation is
for benchmark input collection only; elapsed time is not a latency gate.
"""
from collections import Counter
from datetime import date
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def main():
    from tests import test_extra_duty as fixture
    output = Path(sys.argv[1])
    if output.exists():
        raise RuntimeError("Preserve earlier evidence")
    generator = fixture.db.__wrapped__()
    db = next(generator)
    frames, sizes = {}, Counter()

    def capture(frame, event, _value):
        if event != "return" or frame.f_code.co_name != "rank_candidates":
            return
        entries = frame.f_locals.get("entries", [])
        count = len(entries)
        sizes[count] += 1
        if count < 2 or count in frames or len(frames) >= 24:
            return
        keys = [(*row[0][0], row[0][1]) for row in entries]
        lookup = [{value: ordinal for ordinal, value in enumerate(sorted({key[col] for key in keys}))}
                  for col in range(len(keys[0]))]
        rows = [[lookup[col][value] for col, value in enumerate(key)] for key in keys]
        # Reverse the already-sorted entries to exercise a nontrivial rank order.
        rows.reverse()
        frames[count] = {"kernel": "lexicographic", "version": 3,
                         "rows": rows, "ties": list(range(count))}

    try:
        units = [fixture.make_unit(db, f"UNIT_{i:02d}", campus="MAIN" if i % 2 else "RANI")
                 for i in range(10)]
        people = [fixture.member(db, f"Synthetic {u:02d}-{p:02d}", units[u])
                  for u in range(10) for p in range(15)]
        fixture.setup_month(db, units)
        for day in range(1, 32):
            for unit in units:
                fixture.make_slot(db, unit, date(2026, 5, day))
        for index, person in enumerate(people[::7]):
            fixture.leave(db, person, date(2026, 5, 1 + index % 28), date(2026, 5, 3 + index % 28))
        db.commit()
        sys.setprofile(capture)
        plan = fixture.ed.plan_extra_duties(db, fixture.MONTH)
        sys.setprofile(None)
        result = {"source": "disposable_150_people_310_open_slots_fixture", "identifiers_exported": False,
                  "rank_pool_size_histogram": dict(sorted(sizes.items())),
                  "ranking_calls": sum(sizes.values()), "frames": [frames[n] for n in sorted(frames)],
                  "summary": {k: plan["summary"].get(k) for k in ["slots_considered", "assigned", "unfilled"]}}
        output.write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(json.dumps({"ranking_calls": sum(sizes.values()), "frames": len(frames),
                          "minimum_rows": min(sizes), "maximum_rows": max(sizes)}))
    finally:
        sys.setprofile(None)
        generator.close()


if __name__ == "__main__":
    main()
