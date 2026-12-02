"""Real database serialization of the admin switch and in-flight scheduling."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event

from fastapi import HTTPException
from sqlalchemy import select, text

from app.models import UserAccount
from app.services import ot_calendar_feature as feature
from app.api.v1.ot_calendar_settings import FeatureUpdate
from tests.test_import_concurrency import postgres_client as postgres_client  # noqa: F401
from tests.test_rota_compute_concurrency import simultaneous


def test_concurrent_same_revision_only_one_toggle_commits(postgres_client, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "ot_calendar_enabled", False)
    _, factory, _ = postgres_client
    def perform():
        with factory() as db:
            try:
                return feature.update(db, FeatureUpdate(enabled=True, base_revision="environment"),
                                      db.scalar(select(UserAccount)))["enabled"]
            except HTTPException as exc:
                assert exc.status_code == 409
                db.rollback()
                return "stale"
    results = simultaneous([perform, perform])
    assert results.count(True) == 1 and results.count("stale") == 1


def test_toggle_waits_for_inflight_scheduling_and_next_transaction_refreshes(postgres_client, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "ot_calendar_enabled", False)
    _, factory, _ = postgres_client
    started = Event()
    with factory() as reader:
        assert feature.is_enabled(reader) is False
        with ThreadPoolExecutor(max_workers=1) as executor:
            def change():
                with factory() as writer:
                    operator = writer.scalar(select(UserAccount))
                    started.set()
                    return feature.update(writer, FeatureUpdate(enabled=True, base_revision="environment"), operator)
            future = executor.submit(change)
            try:
                assert started.wait(5)
                # Observe an actually waiting database lock, rather than infer it
                # from a sleeping worker or a timing-based success assertion.
                with factory() as observer:
                    import time
                    deadline = time.monotonic() + 3
                    waiting = False
                    while time.monotonic() < deadline:
                        waiting = observer.scalar(text("SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted AND objid=hashtext(:key)::bigint & 4294967295)"), {"key": feature.LOCK})
                        if waiting:
                            break
                        time.sleep(0.02)
                    assert waiting and not future.done()
                assert feature.is_enabled(reader) is False
            finally:
                reader.rollback()
            assert future.result(timeout=10)["enabled"] is True
        # Same Session, a different transaction: no stale process/session cache.
        assert feature.is_enabled(reader) is True
