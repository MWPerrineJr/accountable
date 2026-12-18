"""Which database each mode uses, and the limits Postgres sets that SQLite doesn't."""

import traceback

import pytest
from alembic.script import ScriptDirectory
from conftest import make_contact, make_deal, make_org, sqlite_only
from sqlalchemy import func, select

from backend import db, run, seed, settings
from backend.crm.tables import organizations
from backend.settings import SettingsError
from backend.tables import metadata

PASSWORD = "p%40ss"


@pytest.fixture
def shared_mode(monkeypatch) -> None:
    monkeypatch.delenv(settings.LOCAL_VARIABLE)
    monkeypatch.setenv("DATABASE_URL", f"postgresql://u:{PASSWORD}@db.example:5432/postgres")
    monkeypatch.setenv("SUPABASE_URL", "https://made-up.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_made-up")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_made-up")
    monkeypatch.setenv("MANAGER_EMAIL", "dana@example.com")


@pytest.mark.parametrize("scheme", ["postgres", "postgresql"])
def test_shared_mode_uses_postgres_over_ssl(monkeypatch, shared_mode, scheme) -> None:
    asked = {}
    monkeypatch.setattr(db, "create_engine", lambda url, **options: asked.update(options, url=url))
    address = f"{scheme}://u:{PASSWORD}@made-up-{scheme}.example/postgres?pgbouncer=true"
    monkeypatch.setenv("DATABASE_URL", address)
    db.shared_engine()
    assert asked["url"].drivername == "postgresql+psycopg"
    assert asked["url"].password == "p@ss"
    # Supabase's page for other tools adds options that psycopg would refuse.
    assert asked["url"].query == {}
    assert asked["connect_args"]["sslmode"] == "require"


@pytest.mark.parametrize(
    "address",
    [
        "postgresql://u:p@ss#1@db.example/postgres",
        "postgresql://u:p@ss#1@db.example:5432/postgres",
        "postgresql://u:p@ss/1@db.example/postgres",
        "postgresql://u:p@ss/1?x@db.example/postgres",
        "p@ss#1",
        "https://p@ss#1.supabase.co",
    ],
)
def test_an_unreadable_address_says_what_to_do_without_showing_it(
    monkeypatch, shared_mode, address
) -> None:
    monkeypatch.setenv("DATABASE_URL", address)
    with pytest.raises(SettingsError) as refused:
        db.shared_engine()
    assert "DATABASE_URL" in str(refused.value) and "percent-encode" in str(refused.value)
    printed = "".join(traceback.format_exception(refused.value))
    assert "ss#1" not in printed and "ss/1" not in printed


def test_an_unreadable_address_stops_the_start(monkeypatch, shared_mode, capsys) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@ss#1@db.example/postgres")
    monkeypatch.setattr(run.uvicorn, "run", lambda *_, **__: pytest.fail("It started"))
    with pytest.raises(SystemExit):
        run.main([])
    assert "percent-encode" in capsys.readouterr().err


@sqlite_only
def test_shared_mode_is_what_chooses_postgres(shared_mode) -> None:
    assert db.get_engine().dialect.name == "postgresql"


@sqlite_only
def test_local_mode_never_uses_the_shared_database(monkeypatch, shared_mode) -> None:
    monkeypatch.setenv(settings.LOCAL_VARIABLE, "1")
    assert db.get_engine().dialect.name == "sqlite"


def test_the_seed_command_never_uses_the_shared_database(shared_mode) -> None:
    seed.main(["--yes"])
    with db.local_engine().connect() as conn:
        assert conn.execute(select(func.count()).select_from(organizations)).scalar_one() == 60


@pytest.mark.parametrize(
    ("path", "field", "value", "message"),
    [
        ("contacts", "phone", "1" * 51, "String should have at most 50 characters"),
        ("organizations", "industry", "x" * 101, "String should have at most 100 characters"),
        ("deals", "value_usd", 2_000_000_001, "Value can be at most $2,000,000,000."),
        ("deals", "value_usd", -1, "Value can't be negative."),
    ],
)
def test_what_would_not_fit_is_refused(conn, client, path, field, value, message) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    record = {
        "organizations": {"name": "X", "id": organization_id},
        "contacts": {"name": "X", "organization_id": organization_id, "id": contact_id},
        "deals": {
            "name": "X",
            "organization_id": organization_id,
            "contact_id": contact_id,
            "value_usd": 1,
            "id": make_deal(conn, organization_id, contact_id),
        },
    }[path]
    record_id = record.pop("id")
    created = client.post(f"/api/{path}", json=record | {field: value})
    edited = client.patch(f"/api/{path}/{record_id}", json={field: value})
    for response in (created, edited):
        assert response.status_code == 422
        assert response.json()["errors"] == {field: message}


def test_the_largest_deal_counts_in_expected_revenue(conn, client) -> None:
    make_deal(conn, value_usd=2_000_000_000, stage="negotiation")
    make_deal(conn, value_usd=2_000_000_000, stage="negotiation")
    tiles = client.get("/api/dashboard").json()["tiles"]
    assert (tiles["open_pipeline"], tiles["expected_revenue"]) == (4_000_000_000, 3_000_000_000)


def test_row_level_security_covers_every_table() -> None:
    """A new table fails this until a migration lists it in SECURED_TABLES."""
    with db.local_engine().connect() as conn:
        scripts = ScriptDirectory.from_config(db.alembic_config(conn))
    secured = {
        table
        for revision in scripts.walk_revisions()
        for table in getattr(revision.module, "SECURED_TABLES", ())
    }
    assert secured == {*metadata.tables, "alembic_version"}
