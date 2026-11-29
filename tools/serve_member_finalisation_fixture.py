"""Disposable real-API fixture for the 12-versus-1 member-draft regression."""
from pathlib import Path
import sys
from threading import Lock

ROOT = Path(__file__).resolve().parents[1]
APP_ROOT = ROOT / 'Debug/Allocation-release-r20' if '--release-candidate' in sys.argv else ROOT
sys.path.insert(0, str(APP_ROOT / 'backend'))

from fastapi import Depends  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from sqlalchemy import create_engine, select  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402
from app.db.session import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import DutyAssignment, DutySlot, UserAccount  # noqa: E402
from app.services.auth import hash_secret  # noqa: E402
from app.services.allocation_objectives import OPTIMIZER_OBJECTIVE_REVISION  # noqa: E402
from tests.test_member_proposal_fairness import world  # noqa: E402

engine = create_engine('sqlite+pysqlite:///:memory:', connect_args={'check_same_thread': False}, poolclass=StaticPool)
Base.metadata.create_all(engine)
sessions = sessionmaker(engine)
fixture_lock = Lock()
with sessions() as db:
    if '--coverage-trap' in sys.argv:
        from tests.test_member_proposal_coverage import coverage_world
        slots, alpha, beta = coverage_world(db)
    else:
        slots, alpha, beta = world(db)
    if '--extra-postfill' in sys.argv:
        from tests.test_balance_duties import assign
        for slot in slots[:-1]:
            assign(db, slot, alpha)
    original_units = {str(s.id): str(s.unit_id) for s in slots}
    db.add(UserAccount(username='member-fixture-admin', display_name='Synthetic reviewer',
                       role='computer_admin', password_hash=hash_secret('SyntheticFixturePassword123!')))
    db.commit()


def fixture_db():
    with fixture_lock, sessions() as db:
        yield db


app = create_app()
app.dependency_overrides[get_db] = fixture_db

# The durable Balance worker must share this disposable database and lock.
# Its default SessionLocal engine belongs to the operator's application config.
from app.services import balance_preview_jobs as fixture_balance_jobs  # noqa: E402


def launch_fixture_balance(identity):
    def work():
        with fixture_lock:
            assert engine.url.database == ':memory:'
            fixture_balance_jobs.run(identity, engine=engine)
    fixture_balance_jobs.EXECUTOR.submit(work)
    return True


fixture_balance_jobs.launch = launch_fixture_balance


@app.get('/api/member-fixture/health')
def health(db=Depends(fixture_db)):
    from collections import Counter
    from app.services.extra_duty_verify import check_month
    assignments = list(db.scalars(select(DutyAssignment)))
    units = {str(s.id): str(s.unit_id) for s in db.scalars(select(DutySlot))}
    return {'database': 'in_memory_only', 'optimizer_revision': OPTIMIZER_OBJECTIVE_REVISION,
            'assignment_count': len(assignments), 'loads': sorted(Counter(a.person_id for a in assignments).values()),
            'units_restored': units == original_units, 'clinical': check_month(db, '2026-05')}


app.mount('/', StaticFiles(directory=str(APP_ROOT / 'frontend/dist'), html=True), name='frontend')
