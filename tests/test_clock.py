"""Today and stored times follow the browser's time zone, not the server's."""

import os
import sys
import time as system_time
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from alembic import command
from conftest import make_contact, make_deal, someone, use_blank_database
from sqlalchemy import select

from backend import db
from backend.clock import Clock, browser_clock
from backend.crm import deals
from backend.crm.schemas import DealMove
from backend.crm.tables import activities

NEW_YORK = {"X-Time-Zone": "America/New_York"}
TOKYO = {"X-Time-Zone": "Asia/Tokyo"}


@pytest.fixture
def late_evening(monkeypatch) -> None:
    """9 December in New York, already 10 December in UTC and Tokyo."""
    monkeypatch.setattr(db, "utc_now", lambda: datetime(2026, 12, 10, 2, 0))


@pytest.mark.parametrize(
    ("zone", "expected"),
    [
        ("America/New_York", date(2026, 12, 9)),
        ("UTC", date(2026, 12, 10)),
        ("Asia/Tokyo", date(2026, 12, 10)),
    ],
)
def test_today_is_the_browsers(late_evening, zone, expected) -> None:
    assert Clock(ZoneInfo(zone)).today() == expected


def test_to_utc() -> None:
    new_york = Clock(ZoneInfo("America/New_York"))
    assert new_york.to_utc(datetime(2026, 12, 9, 14)) == datetime(2026, 12, 9, 19)
    # In summer the same zone is an hour closer to UTC.
    assert new_york.to_utc(datetime(2026, 7, 9, 14)) == datetime(2026, 7, 9, 18)


def test_a_time_with_its_own_zone_keeps_it() -> None:
    new_york = Clock(ZoneInfo("America/New_York"))
    assert new_york.to_utc(datetime(2026, 12, 9, 14, tzinfo=UTC)) == datetime(2026, 12, 9, 14)


def test_midnight_utc() -> None:
    assert Clock(ZoneInfo("Asia/Tokyo")).midnight_utc(date(2026, 12, 9)) == datetime(
        2026, 12, 8, 15
    )


@pytest.mark.parametrize("header", [None, "", "Etc/Unknown", "../etc/passwd", "America", "x" * 999])
def test_an_unusable_header_means_the_servers_zone(header) -> None:
    assert browser_clock(header) == Clock(None)


def test_a_deal_is_late_by_the_browsers_date(conn, client, late_evening) -> None:
    deal_id = make_deal(conn, close_date=date(2026, 12, 9))
    for path in (f"/api/deals/{deal_id}", "/api/deals"):
        here = client.get(path, headers=NEW_YORK).json()
        there = client.get(path, headers=TOKYO).json()
        here, there = (d[0] if isinstance(d, list) else d for d in (here, there))
        assert (here["late"], there["late"]) == (False, True)


def test_the_dashboard_is_for_the_browsers_date(client, late_evening) -> None:
    assert client.get("/api/dashboard", headers=NEW_YORK).json()["today"] == "2026-12-09"
    assert client.get("/api/dashboard", headers=TOKYO).json()["today"] == "2026-12-10"


def test_the_funnels_days_are_the_browsers(conn, client) -> None:
    make_deal(conn, created_at=datetime(2026, 12, 10, 2, 0))
    day = {"from": "2026-12-09", "to": "2026-12-09"}
    here = client.get("/api/funnel", params=day, headers=NEW_YORK).json()
    there = client.get("/api/funnel", params=day, headers=TOKYO).json()
    assert (here["rows"][0]["count"], there["rows"][0]["count"]) == (1, 0)


def test_an_activity_time_is_the_browsers_and_stored_in_utc(conn, client) -> None:
    body = {"type": "call", "description": "Rang", "contact_id": make_contact(conn)}
    logged = client.post(
        "/api/activities", json=body | {"occurred_at": "2026-12-09T14:00"}, headers=NEW_YORK
    ).json()
    assert logged["occurred_at"] == "2026-12-09T19:00:00Z"
    edited = client.patch(
        f"/api/activities/{logged['id']}", json={"occurred_at": "2026-12-09T15:00"}, headers=TOKYO
    ).json()
    assert edited["occurred_at"] == "2026-12-09T06:00:00Z"


def test_a_time_sent_back_unchanged_stays_the_same(conn, client) -> None:
    body = {"type": "call", "description": "Rang", "contact_id": make_contact(conn)}
    logged = client.post("/api/activities", json=body, headers=NEW_YORK).json()
    edited = client.patch(
        f"/api/activities/{logged['id']}",
        json={"occurred_at": logged["occurred_at"]},
        headers=TOKYO,
    ).json()
    assert edited["occurred_at"] == logged["occurred_at"]


def test_a_time_too_far_away_to_store_is_refused(conn, client) -> None:
    body = {"type": "call", "description": "Rang", "contact_id": make_contact(conn)}
    response = client.post(
        "/api/activities", json=body | {"occurred_at": "0001-01-01T00:00"}, headers=TOKYO
    )
    assert response.status_code == 422
    assert response.json()["errors"] == {"occurred_at": "Check the date."}


def test_a_stage_change_is_stamped_in_utc(conn, client, late_evening) -> None:
    deal_id = make_deal(conn)
    deals.move_deal(
        conn, deal_id, DealMove(stage="qualified", index=0), date(2026, 12, 9), someone(conn)
    )
    conn.commit()
    entry = client.get(f"/api/deals/{deal_id}", headers=NEW_YORK).json()["timeline"][0]
    assert entry["occurred_at"] == "2026-12-10T02:00:00Z"


@pytest.fixture
def in_chicago(monkeypatch):
    monkeypatch.setenv("TZ", "America/Chicago")
    system_time.tzset()
    yield
    monkeypatch.undo()
    system_time.tzset()


@pytest.mark.skipif(sys.platform == "win32", reason="Windows can't change its zone for a test")
def test_the_migration_moves_stored_times_to_utc_and_back(tmp_path, monkeypatch, in_chicago):
    use_blank_database(tmp_path, monkeypatch)
    assert os.environ["TZ"] == "America/Chicago"
    now = datetime(2026, 12, 1)
    local = datetime(2026, 12, 1, 10, 30)
    with db.get_engine().begin() as conn:
        db.run_migrations(conn, "0001")
        conn.execute(
            activities.insert().values(
                type="note", description="Old", occurred_at=local, created_at=now, updated_at=now
            )
        )
        db.run_migrations(conn)
        assert conn.execute(select(activities.c.occurred_at)).scalar_one() == local + timedelta(
            hours=6
        )
        command.downgrade(db.alembic_config(conn), "0001")
        assert conn.execute(select(activities.c.occurred_at)).scalar_one() == local
