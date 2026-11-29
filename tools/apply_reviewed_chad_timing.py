"""Apply only the reviewed CHAD metadata repair; preserve every duty holder."""
import argparse
import copy
import hashlib
from datetime import date, datetime, timezone
import json
from pathlib import Path
import sys
from uuid import UUID

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'backend'))
sys.path.insert(0, str(ROOT/'tools'))
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session
from app.models import DutySlot, RuleSetting, RotaRuleVersion
from app.db.session import Base
from app.services.rota_rules import read_phase_one_rules
from app.services.rota_rules_admin import rules_revision
from app.services.scheduling_inputs import lock_inputs
from app.services.scheduling_snapshot import capture


def sha(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),default=str).encode()).hexdigest()


def guards(db):
    result = {}
    for name in ('duty_assignments','leave_requests','person_postings','extra_duty_records'):
        table = Base.metadata.tables[name]
        rows = [dict(row) for row in db.execute(select(table).order_by(table.c.id)).mappings()]
        result[name] = dict(rows=len(rows),raw_all_columns_sha256=sha(rows))
    return result


def repair(db, review):
    db.execute(text("SET LOCAL lock_timeout='15s'"))
    lock_inputs(db)
    rules = read_phase_one_rules(db)
    assert rules_revision(rules) == review['current_effective_rules_revision'], 'Rules changed; new review needed'
    setting = db.get(RuleSetting, UUID(review['saved_setting_id']))
    assert sha(setting.value) == review['saved_setting_payload_sha256']
    preserved = guards(db)
    assert preserved == review['unchanged_data_guards'], 'Protected operational inputs changed'
    slots = list(db.scalars(select(DutySlot).where(DutySlot.duty_type == 'CHAD',
        DutySlot.duty_date >= date(2026,11,1), DutySlot.duty_date <= date(2026,11,30),
        DutySlot.template_status != 'excluded').order_by(DutySlot.duty_date, DutySlot.id)))
    assert len(slots) == 30
    assert all(not s.is_24hr and (s.ends_at-s.starts_at).total_seconds() == 86400 for s in slots)
    images = [dict(slot_id=str(s.id), date=str(s.duty_date), starts_at=s.starts_at.isoformat(),
        ends_at=s.ends_at.isoformat(), duration_hours=24, old_is_24hr=False, proposed_is_24hr=True,
        template_status=s.template_status, slot_source=s.source) for s in slots]
    assert sha(images) == review['slot_before_and_proposed_images_sha256']
    before_snapshot = capture(db).digest
    before = rules.model_dump(mode='json')
    payload = copy.deepcopy(setting.value)
    entries = [rule for rule in payload['duty_rules'] if rule['key'] == 'CHAD']
    assert len(entries) == 1
    for field, delta in review['exact_changed_rule_fields'].items():
        assert field in {'is_24hr','blocks_elective_same_day','blocks_elective_next_day'}
        assert entries[0][field] == delta['before']
        entries[0][field] = delta['proposed']
    setting.value = payload
    for slot in slots:
        slot.is_24hr = True
    db.flush()
    after_rules = read_phase_one_rules(db)
    assert rules_revision(after_rules) == review['proposed_effective_rules_revision']
    if db.scalar(select(RotaRuleVersion.id).limit(1)) is None:
        db.add(RotaRuleVersion(revision=review['current_effective_rules_revision'], rules=before,
            saved_by_name='Codex / project owner authorization 29 November 2026',
            changed_duties=[], note='Before reviewed CHAD metadata repair; no duty holders changed.'))
        db.flush()
    history = RotaRuleVersion(revision=rules_revision(after_rules), rules=after_rules.model_dump(mode='json'),
        saved_by_name='Codex / project owner authorization 29 November 2026', changed_duties=['CHAD'],
        note='Owner-confirmed CHAD 24-hour duty: three reviewed rule flags and 30 November slot flags repaired atomically. No holder, time, leave, posting or justice changes. Backup retained.')
    db.add(history)
    db.flush()
    assert guards(db) == preserved
    assert capture(db).digest != before_snapshot
    return dict(history_id=str(history.id), slots=30, rule_fields=list(review['exact_changed_rule_fields']),
        preserved_data_guards=preserved, before_snapshot=before_snapshot, after_snapshot=capture(db).digest,
        changed_assignments=0, changed_physical_times=0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--receipt', type=Path, required=True)
    args = parser.parse_args()
    assert not args.receipt.exists(), 'Preserve prior receipt'
    review = json.loads((ROOT/'docs/allocation-progress/revision20-chad-timing-repair-review.json').read_text())
    variables = json.loads(sys.stdin.read())
    url = variables['DATABASE_PUBLIC_URL'].replace('postgresql://','postgresql+psycopg://',1)
    engine = create_engine(url, connect_args={'connect_timeout':10})
    try:
        with Session(engine, autoflush=False) as db:
            result = repair(db, review)
            if args.apply:
                # The production write requires a completed full restore-verified backup.
                common = ROOT/'.git/production-backup-checkpoint.json'
                checkpoint = json.loads(common.read_text())
                manifest = json.loads((Path(checkpoint['backup'])/'manifest.json').read_text())
                assert manifest['status'] == 'backup_verified'
                assert manifest['restore_verified']['all_table_hashes_match']
                db.commit()
                result['status'] = 'committed'
            else:
                db.rollback()
                result['status'] = 'dry_run_rolled_back'
        result['at'] = datetime.now(timezone.utc).isoformat()
        args.receipt.write_text(json.dumps(result,indent=2))
        print(json.dumps({'status':result['status'],'slots':30,'changed_assignments':0}))
    finally:
        engine.dispose()


if __name__ == '__main__':
    main()
