"""Read-only calendar impact counts; no person identities or connection secrets exported."""
import json
from pathlib import Path
import sys

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
from app.services import balance_duties as bd


def main():
    variables = json.loads(sys.stdin.read())
    engine = create_engine(variables['DATABASE_PUBLIC_URL'].replace('postgresql://', 'postgresql+psycopg://', 1),
        connect_args={'connect_timeout': 10, 'options': '-c default_transaction_read_only=on'})
    with Session(engine) as db:
        assert db.scalar(text('SHOW transaction_read_only')) == 'on'
        state = bd._load(db, '2026-11')
        rules = state.rules.duty_rules_by_key
        rows = [row for row in state.rows.values() if row['slot'].duty_date.weekday() == 6
                and row['slot'].duty_type in rules and not rules[row['slot'].duty_type].allocate_on_sunday]
        counts = {}
        for row in rows:
            kind = row['slot'].duty_type
            counts[kind] = counts.get(kind, 0) + 1
        result = dict(month='2026-11', database_enforced_readonly=True,
            sunday_assignments_requiring_review=len(rows), by_duty_type=counts,
            sunday_disabled_pac_types=[rule.key for rule in rules.values()
                if rule.group == 'pac' and not rule.allocate_on_sunday],
            assignments_changed=0, orm_new_count=len(db.new), orm_dirty_count=len(db.dirty))
        assert result['orm_new_count'] == result['orm_dirty_count'] == 0
        db.rollback()
    engine.dispose()
    (ROOT / 'docs/allocation-progress/sunday-duty-policy-production-impact.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(result))


if __name__ == '__main__':
    main()
