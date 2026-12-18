"""Starting the app: data survives a restart, new databases are filled, old deletes go."""

from datetime import timedelta

import pytest
from conftest import make_deal, someone, sqlite_only, use_blank_database
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select

from backend import db, seed
from backend.crm import deletions, sample_data
from backend.crm.tables import organizations
from backend.main import app, start_up
from backend.tables import deletions as deletions_table


def count(table) -> int:
    with db.get_engine().connect() as conn:
        return conn.execute(select(func.count()).select_from(table)).scalar_one()


@sqlite_only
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
    use_blank_database(tmp_path, monkeypatch)
    start_up()
    assert count(organizations) == 60


def test_a_first_start_that_fails_leaves_nothing_behind(tmp_path, monkeypatch) -> None:
    use_blank_database(tmp_path, monkeypatch)
    with monkeypatch.context() as failing:
        failing.setattr(sample_data, "make_activities", lambda *_: 1 / 0)  # after tables are made
        with pytest.raises(ZeroDivisionError):
            start_up()
    with db.get_engine().connect() as conn:
        assert inspect(conn).get_table_names() == []
    start_up()
    assert count(organizations) == 60


def test_a_first_start_that_fails_while_filling_starts_again(tmp_path, monkeypatch) -> None:
    use_blank_database(tmp_path, monkeypatch)
    fill = seed.fill

    def dies_after_filling(*args) -> None:
        fill(*args)
        raise RuntimeError("The server stopped")

    with monkeypatch.context() as failing:
        failing.setattr(seed, "fill", dies_after_filling)
        with pytest.raises(RuntimeError):
            start_up()
    start_up()
    assert count(organizations) == 60


def test_the_app_still_uses_the_database_normally_after_starting(tmp_path, monkeypatch) -> None:
    use_blank_database(tmp_path, monkeypatch)
    with TestClient(app) as client:
        for name in ("First Co", "Second Co"):
            assert client.post("/api/organizations", json={"name": name}).status_code == 201
    assert count(organizations) == 62


def test_an_existing_database_is_left_as_it_is() -> None:
    start_up()
    assert count(organizations) == 0


def test_old_deletes_are_purged_at_startup(conn) -> None:
    now = db.utc_now()
    deletions.delete_record(conn, "deal", make_deal(conn), now - timedelta(days=31), someone(conn))
    deletions.delete_record(conn, "deal", make_deal(conn), now - timedelta(days=2), someone(conn))
    conn.commit()
    start_up()
    assert count(deletions_table) == 1
