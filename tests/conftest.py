"""Shared fixtures: a fresh database per test, a fixed today, record makers and a client.

The database is a SQLite file, unless TEST_POSTGRES_URL names a throwaway Postgres.
"""

import os
from collections.abc import Iterator
from datetime import date, datetime
from functools import cache
from itertools import count
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, MetaData, create_engine, make_url
from sqlalchemy.engine import Connection

from backend import activities, contacts, db, deals, organizations, settings, tables
from backend.clock import Clock
from backend.main import app
from backend.schemas import ActivityCreate, ContactCreate, DealCreate, OrganizationCreate

TODAY = date(2026, 12, 9)
POSTGRES_URL = os.environ.get("TEST_POSTGRES_URL")
_names = count(1)

sqlite_only = pytest.mark.skipif(bool(POSTGRES_URL), reason="About SQLite files")
postgres_only = pytest.mark.skipif(not POSTGRES_URL, reason="Needs TEST_POSTGRES_URL")


def use_local_mode(patch: pytest.MonkeyPatch) -> None:
    """Local mode, with nothing read from the environment or the real settings file."""
    patch.setenv(settings.LOCAL_VARIABLE, "1")
    for name in ("RENDER", *settings.SHARED_NAMES):
        patch.delenv(name, raising=False)
    patch.setattr(settings, "ENV_FILE", Path("no-settings-file"))
    settings.shared.cache_clear()


@pytest.fixture(scope="session", autouse=True)
def never_supabase() -> Iterator[None]:
    """For fixtures that outlive one test, so that they can't reach Supabase either."""
    with pytest.MonkeyPatch.context() as patch:
        use_local_mode(patch)
        yield


@pytest.fixture(autouse=True)
def local_mode(never_supabase, monkeypatch) -> Iterator[None]:
    """Every test starts in local mode, whatever the one before it did."""
    use_local_mode(monkeypatch)
    yield
    settings.shared.cache_clear()


@cache
def postgres_engine() -> Engine:
    """The throwaway Postgres in TEST_POSTGRES_URL. Tests empty it, so it must be local."""
    url = make_url(POSTGRES_URL or "").set(drivername="postgresql+psycopg")
    if url.host not in ("localhost", "127.0.0.1"):
        raise RuntimeError("TEST_POSTGRES_URL must be on this computer: the tests empty it.")
    return create_engine(url)


def use_blank_database(tmp_path: Path, patch: pytest.MonkeyPatch) -> None:
    """Point the app at a database with nothing in it, not even tables."""
    patch.setenv("ACCOUNTABLE_DB_PATH", str(tmp_path / f"blank-{next(_names)}" / "test.db"))
    if POSTGRES_URL:
        engine = postgres_engine()
        left_over = MetaData()
        left_over.reflect(engine)
        left_over.drop_all(engine)
        patch.setattr(db, "get_engine", lambda: engine)


@pytest.fixture(autouse=True)
def fresh_database(local_mode, tmp_path, monkeypatch) -> None:
    use_blank_database(tmp_path, monkeypatch)
    with db.get_engine().begin() as conn:
        db.run_migrations(conn)


@pytest.fixture
def today() -> date:
    return TODAY


@pytest.fixture
def conn() -> Iterator[Connection]:
    with db.get_engine().connect() as connection:
        yield connection
        connection.commit()


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def make_org(conn: Connection, **fields) -> int:
    fields.setdefault("name", f"Org {next(_names)}")
    organization_id = organizations.create_organization(conn, OrganizationCreate(**fields))
    conn.commit()
    return organization_id


def make_contact(conn: Connection, organization_id: int | None = None, **fields) -> int:
    fields.setdefault("name", f"Contact {next(_names)}")
    organization_id = organization_id or make_org(conn)
    contact_id = contacts.create_contact(
        conn, ContactCreate(organization_id=organization_id, **fields)
    )
    conn.commit()
    return contact_id


def make_deal(
    conn: Connection,
    organization_id: int | None = None,
    contact_id: int | None = None,
    today: date = TODAY,
    created_at: datetime | None = None,
    **fields,
) -> int:
    """Add a deal, making its organization and main contact when they're not given."""
    if organization_id is None:
        organization_id = make_org(conn)
    if contact_id is None:
        contact_id = make_contact(conn, organization_id)
    fields.setdefault("name", f"Deal {next(_names)}")
    fields.setdefault("value_usd", 10_000)
    deal_id = deals.create_deal(
        conn,
        DealCreate(organization_id=organization_id, contact_id=contact_id, **fields),
        today,
    )
    if created_at is not None:
        conn.execute(
            tables.deals.update().where(tables.deals.c.id == deal_id).values(created_at=created_at)
        )
    conn.commit()
    return deal_id


def make_activity(conn: Connection, **fields) -> int:
    fields.setdefault("type", "note")
    fields.setdefault("description", f"Activity {next(_names)}")
    activity_id = activities.create_activity(conn, ActivityCreate(**fields), Clock(None))
    conn.commit()
    return activity_id
