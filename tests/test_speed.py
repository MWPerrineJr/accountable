"""Every endpoint answers within 50 ms on a year's worth of data (R23)."""

import statistics
import time
from collections.abc import Callable, Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend import db, seed
from backend.crm.tables import activities, contacts, deals, organizations
from backend.main import app

LIMIT_MS = 50
RUNS = 5


@pytest.fixture(scope="module")
def year_database(tmp_path_factory) -> Iterator[str]:
    path = str(tmp_path_factory.mktemp("speed") / "year.db")
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("ACCOUNTABLE_DB_PATH", path)
        with db.get_engine().begin() as conn:
            db.run_migrations(conn)
            seed.fill(conn, "year", db.today())
    yield path


@pytest.fixture(autouse=True)
def fresh_database(year_database, monkeypatch) -> None:
    """Instead of a fresh database, every test here shares the year's worth."""
    monkeypatch.setenv("ACCOUNTABLE_DB_PATH", year_database)


@pytest.fixture(scope="module")
def client(year_database) -> Iterator[TestClient]:
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("ACCOUNTABLE_DB_PATH", year_database)
        with TestClient(app) as test_client:
            yield test_client


def busiest(table, column) -> int:
    """The id with the most rows pointing at it, for the heaviest record page."""
    with db.get_engine().connect() as conn:
        return conn.execute(
            select(column)
            .where(column.is_not(None))
            .group_by(column)
            .order_by(func.count().desc())
            .limit(1)
        ).scalar_one()


def median_ms(call: Callable[[], object]) -> float:
    call()  # the first call warms SQLite's cache, as a running app has
    times = []
    for _ in range(RUNS):
        start = time.perf_counter()
        call()
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times)


READS = [
    "/api/organizations",
    "/api/contacts",
    "/api/deals",
    "/api/dashboard",
    "/api/funnel?from=2026-10-01&to=2026-12-31",
    "/api/funnel?from=2025-12-10&to=2026-12-09",
    "/api/deletions",
]


@pytest.mark.parametrize("path", READS)
def test_reads(client, path) -> None:
    assert median_ms(lambda: client.get(path).raise_for_status()) < LIMIT_MS


def test_record_pages_and_preview(client) -> None:
    organization_id = busiest(contacts, contacts.c.organization_id)
    contact_id = busiest(deals, deals.c.contact_id)
    deal_id = busiest(activities, activities.c.deal_id)
    for path in (
        f"/api/organizations/{organization_id}",
        f"/api/contacts/{contact_id}",
        f"/api/deals/{deal_id}",
        f"/api/deletions/preview/organization/{organization_id}",
    ):
        assert median_ms(lambda p=path: client.get(p).raise_for_status()) < LIMIT_MS, path


def test_saves(client) -> None:
    organization_id = busiest(contacts, contacts.c.organization_id)
    with db.get_engine().connect() as conn:
        contact_id = conn.execute(
            select(contacts.c.id).where(contacts.c.organization_id == organization_id)
        ).scalar()
        deal_id = conn.execute(select(deals.c.id).where(deals.c.stage == "won")).scalar()
        org_count = conn.execute(select(func.count()).select_from(organizations)).scalar()
    deal = {
        "name": "Speed deal",
        "organization_id": organization_id,
        "contact_id": contact_id,
        "value_usd": 10_000,
    }
    checks = {
        "create organization": lambda: client.post("/api/organizations", json={"name": "Speedy"}),
        "create deal": lambda: client.post("/api/deals", json=deal),
        "edit deal": lambda: client.patch(f"/api/deals/{deal_id}", json={"value_usd": 12_000}),
        "move deal": lambda: client.post(
            f"/api/deals/{deal_id}/move", json={"stage": "won", "index": 3}
        ),
        "log activity": lambda: client.post(
            "/api/activities", json={"type": "note", "description": "x", "contact_id": contact_id}
        ),
    }
    for name, call in checks.items():
        assert median_ms(lambda c=call: c().raise_for_status()) < LIMIT_MS, name
    assert org_count == 300


def test_delete_and_undo(client) -> None:
    organization_id = busiest(contacts, contacts.c.organization_id)
    deleted, restored = [], []

    def delete_then_undo() -> None:
        start = time.perf_counter()
        deletion = client.delete(f"/api/organizations/{organization_id}")
        deletion.raise_for_status()
        deleted.append((time.perf_counter() - start) * 1000)
        start = time.perf_counter()
        client.post(f"/api/deletions/{deletion.json()['id']}/restore").raise_for_status()
        restored.append((time.perf_counter() - start) * 1000)

    for _ in range(RUNS):
        delete_then_undo()
    assert statistics.median(deleted) < LIMIT_MS
    assert statistics.median(restored) < LIMIT_MS
