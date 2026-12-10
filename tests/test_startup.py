"""Starting the app: data survives a restart, new databases are filled, old deletes go."""

from datetime import timedelta

from conftest import make_deal
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend import db, deletions
from backend.main import app, start_up
from backend.tables import deletions as deletions_table
from backend.tables import organizations


def count(table) -> int:
    with db.get_engine().connect() as conn:
        return conn.execute(select(func.count()).select_from(table)).scalar_one()


def test_data_survives_a_restart() -> None:
    with TestClient(app) as client:
        organization_id = client.post("/api/organizations", json={"name": "Kept Co"}).json()["id"]
        client.patch(f"/api/organizations/{organization_id}", json={"industry": "Energy"})
    # Drop every open connection, as stopping the app does, then start again from the file.
    db.get_engine().dispose()
    db._engine_for.cache_clear()
    with TestClient(app) as client:
        kept = client.get(f"/api/organizations/{organization_id}").json()
    assert (kept["name"], kept["industry"]) == ("Kept Co", "Energy")


def test_a_new_database_is_migrated_and_filled(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("ACCOUNTABLE_DB_PATH", str(tmp_path / "brand-new" / "accountable.db"))
    start_up()
    assert count(organizations) == 60


def test_an_existing_database_is_left_as_it_is() -> None:
    start_up()
    assert count(organizations) == 0


def test_old_deletes_are_purged_at_startup(conn) -> None:
    now = db.utc_now()
    deletions.delete_record(conn, "deal", make_deal(conn), now - timedelta(days=31))
    deletions.delete_record(conn, "deal", make_deal(conn), now - timedelta(days=2))
    conn.commit()
    start_up()
    assert count(deletions_table) == 1
