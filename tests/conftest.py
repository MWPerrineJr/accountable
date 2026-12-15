"""Shared fixtures: a fresh database file per test, a fixed today, record makers and a client."""

from collections.abc import Iterator
from datetime import date, datetime
from itertools import count

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import Connection

from backend import activities, contacts, db, deals, organizations, settings, tables
from backend.clock import Clock
from backend.main import app
from backend.schemas import ActivityCreate, ContactCreate, DealCreate, OrganizationCreate

TODAY = date(2026, 12, 9)
_names = count(1)


@pytest.fixture(autouse=True)
def local_mode(tmp_path, monkeypatch) -> Iterator[None]:
    """Keep every test on this computer: local mode, and never the real settings file."""
    monkeypatch.setenv(settings.LOCAL_VARIABLE, "1")
    for name in ("RENDER", *settings.SHARED_NAMES):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(settings, "ENV_FILE", tmp_path / "no-settings-file")
    settings.shared.cache_clear()
    yield
    settings.shared.cache_clear()


@pytest.fixture(autouse=True)
def fresh_database(local_mode, tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("ACCOUNTABLE_DB_PATH", str(tmp_path / "test.db"))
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
