"""Who added, last changed and deleted each record (R37)."""

from collections.abc import Callable
from datetime import date, datetime
from typing import Any

import pytest
from alembic import command
from conftest import (
    MIA,
    MIA_TOKEN,
    POSTGRES_URL,
    SAM,
    SAM_TOKEN,
    bearer,
    change,
    token,
    use_blank_database,
)
from sqlalchemy import Row, select, text, update
from sqlalchemy.engine import Connection

from backend import db
from backend.crm.tables import activities, contacts, deals, organizations
from backend.tables import deletions, metadata

BEFORE = "0005"
LONG_AGO = datetime(2026, 11, 2, 9, 30)
STAMPS = {"created_at": LONG_AGO, "updated_at": LONG_AGO}
WHO_COLUMNS = {"created_by_id", "updated_by_id", "deleted_by_id"}
TABLES = (organizations, contacts, deals, activities, deletions)


def every_row(conn: Connection) -> dict[str, list[dict]]:
    """Each table's rows as the database has them, whatever columns the code knows about."""
    return {
        table.name: [
            dict(row._mapping)
            for row in conn.execute(text(f"SELECT * FROM {table.name} ORDER BY id"))
        ]
        for table in TABLES
    }


def without_who(rows: dict[str, list[dict]]) -> dict[str, list[dict]]:
    return {
        name: [{k: v for k, v in row.items() if k not in WHO_COLUMNS} for row in table_rows]
        for name, table_rows in rows.items()
    }


def add_old_records(conn: Connection) -> None:
    """One linked record of each kind, and one that's been deleted."""
    conn.execute(
        deletions.insert().values(
            id=1,
            record_type="activity",
            record_id=2,
            label="Old call",
            summary="Nothing else",
            deleted_at=LONG_AGO,
        )
    )
    conn.execute(organizations.insert().values(id=1, name="Northwind", **STAMPS))
    conn.execute(contacts.insert().values(id=1, organization_id=1, name="Jane", **STAMPS))
    conn.execute(
        deals.insert().values(
            id=1,
            organization_id=1,
            contact_id=1,
            name="Renewal",
            stage="new",
            furthest_stage="new",
            value_usd=10_000,
            probability=10,
            close_date=date(2027, 1, 15),
            **STAMPS,
        )
    )
    activity = {"type": "call", "description": "Rang", "occurred_at": LONG_AGO} | STAMPS
    conn.execute(activities.insert().values(id=1, deal_id=1, **activity))
    conn.execute(
        activities.insert().values(
            id=2, contact_id=1, deleted_at=LONG_AGO, deletion_id=1, **activity
        )
    )


def test_upgrading_keeps_every_record_and_link(tmp_path, monkeypatch) -> None:
    use_blank_database(tmp_path, monkeypatch)
    with db.get_engine().begin() as conn:
        db.run_migrations(conn, BEFORE)
        add_old_records(conn)
        before = every_row(conn)

        db.run_migrations(conn)
        after = every_row(conn)
        assert without_who(after) == before
        for table in TABLES:
            # Selecting every column fails if the migration and the code disagree.
            for row in conn.execute(select(table)):
                who = {k: v for k, v in row._mapping.items() if k in WHO_COLUMNS}
                assert who and set(who.values()) == {None}
        if not POSTGRES_URL:
            assert conn.execute(text("PRAGMA foreign_key_check")).all() == []

        command.downgrade(db.alembic_config(conn), BEFORE)
        assert every_row(conn) == before


# Saving who


MIA_NAME, SAM_NAME = "Mia Cole", "Sam Ortiz"
NEW = {
    "organizations": {"name": "Northwind"},
    "contacts": {"name": "Jane", "organization_id": 1},
    "deals": {"name": "Renewal", "organization_id": 1, "contact_id": 1, "value_usd": 10_000},
    "activities": {"type": "call", "description": "Rang", "deal_id": 1},
}
EDITS = {
    "organizations": {"name": "Northwind Ltd"},
    "contacts": {"name": "Jane Doe"},
    "deals": {"name": "Renewal 2027"},
    "activities": {"done": True},
}
KINDS = list(NEW)
PAGES = ["organizations", "contacts", "deals"]


@pytest.fixture
def send(shared_client, team) -> Callable:
    """Send a request as Mia or Sam, and give back the answer once it's worked."""

    def send_as(who: dict, method: str, path: str, body: dict | None = None) -> Any:
        response = shared_client.request(
            method, f"/api/{path}", json=body, headers=bearer(token(**who))
        )
        assert response.is_success, response.text
        return response.json() if response.content else None

    return send_as


@pytest.fixture
def records(send, clock) -> None:
    """One linked record of each kind, each with id 1, added by Mia a minute ago."""
    clock.move_on(-60)  # back first, because a token from the future is refused
    for path, body in NEW.items():
        send(MIA_TOKEN, "POST", path, body)
    clock.move_on(60)


def stored(path: str, record_id: int = 1) -> Row:
    table = metadata.tables[path]
    with db.get_engine().connect() as conn:
        return conn.execute(select(table).where(table.c.id == record_id)).one()


def who_stored(path: str, record_id: int = 1) -> tuple[int | None, int | None]:
    row = stored(path, record_id)
    return row.created_by_id, row.updated_by_id


def timeline(send) -> list[dict]:
    return send(MIA_TOKEN, "GET", "deals/1")["timeline"]


@pytest.mark.parametrize("path", KINDS)
def test_adding_names_the_person(records, path) -> None:
    row = stored(path)
    assert (row.created_by_id, row.updated_by_id) == (MIA, MIA)
    assert row.created_at == row.updated_at


@pytest.mark.parametrize("path", KINDS)
def test_changing_names_the_second_person(send, records, path) -> None:
    send(SAM_TOKEN, "PATCH", f"{path}/1", EDITS[path])
    row = stored(path)
    assert (row.created_by_id, row.updated_by_id) == (MIA, SAM)
    assert row.updated_at > row.created_at


@pytest.mark.parametrize("path", PAGES)
def test_a_page_says_who_and_when(send, records, path) -> None:
    send(SAM_TOKEN, "PATCH", f"{path}/1", EDITS[path])
    page = send(SAM_TOKEN, "GET", f"{path}/1")
    assert (page["created_by"], page["updated_by"]) == (MIA_NAME, SAM_NAME)
    assert datetime.fromisoformat(page["created_at"]) == stored(path).created_at
    assert datetime.fromisoformat(page["updated_at"]) == stored(path).updated_at


def test_a_timeline_says_who_logged_each_entry(send, records) -> None:
    send(SAM_TOKEN, "POST", "activities", NEW["activities"])
    send(SAM_TOKEN, "PATCH", "activities/1", {"done": True})
    assert {entry["id"]: entry["created_by"] for entry in timeline(send)} == {
        1: MIA_NAME,
        2: SAM_NAME,
    }


@pytest.mark.parametrize("path", KINDS)
@pytest.mark.parametrize("claim", [{"created_by_id": MIA}, {"updated_by_id": MIA}])
def test_a_save_cannot_claim_to_be_someone_else(shared_client, records, path, claim) -> None:
    as_sam = {"headers": bearer(token(**SAM_TOKEN))}
    before = stored(path)
    edited = shared_client.patch(f"/api/{path}/1", json=EDITS[path] | claim, **as_sam)
    added = shared_client.post(f"/api/{path}", json=NEW[path] | claim, **as_sam)
    assert (edited.status_code, added.status_code) == (422, 422)
    assert stored(path) == before


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", "deals/1/move", {"stage": "proposal", "index": 0}),
        ("PATCH", "deals/1", {"stage": "proposal"}),
    ],
    ids=["on the board", "in the form"],
)
def test_moving_stage_names_the_mover(send, records, method, path, body) -> None:
    send(SAM_TOKEN, method, path, body)
    assert who_stored("deals") == (MIA, SAM)
    entry = timeline(send)[0]
    assert (entry["type"], entry["created_by"]) == ("stage_change", SAM_NAME)
    assert who_stored("activities", entry["id"]) == (SAM, SAM)


def test_moving_within_a_column_changes_nobody(send, records) -> None:
    send(MIA_TOKEN, "POST", "deals", NEW["deals"])
    before = [(who_stored("deals", i), stored("deals", i).updated_at) for i in (1, 2)]
    positions = [stored("deals", i).position for i in (1, 2)]
    send(SAM_TOKEN, "POST", "deals/1/move", {"stage": "new", "index": 0})
    assert [stored("deals", i).position for i in (1, 2)] == positions[::-1]
    assert [(who_stored("deals", i), stored("deals", i).updated_at) for i in (1, 2)] == before


def test_a_dropped_card_does_not_change_the_deals_below_it(send, records) -> None:
    send(MIA_TOKEN, "POST", "deals", NEW["deals"] | {"stage": "proposal"})
    send(SAM_TOKEN, "POST", "deals/1/move", {"stage": "proposal", "index": 0})
    assert stored("deals", 2).position == 1
    assert who_stored("deals", 2) == (MIA, MIA)


@pytest.mark.parametrize("path", KINDS)
def test_a_delete_names_the_person(send, records, path) -> None:
    answer = send(SAM_TOKEN, "DELETE", f"{path}/1")
    assert answer["deleted_by"] == SAM_NAME
    assert [row["deleted_by"] for row in send(MIA_TOKEN, "GET", "deletions")] == [SAM_NAME]


@pytest.mark.parametrize("path", KINDS)
def test_undo_leaves_who_changed_it_alone(send, records, path) -> None:
    before = stored(path)
    deletion = send(SAM_TOKEN, "DELETE", f"{path}/1")
    send(SAM_TOKEN, "POST", f"deletions/{deletion['id']}/restore")
    assert stored(path) == before


def test_a_removed_person_keeps_their_name(send, records) -> None:
    send(SAM_TOKEN, "PATCH", "deals/1", EDITS["deals"])
    change(SAM, removed_at=db.utc_now())
    assert send(MIA_TOKEN, "GET", "deals/1")["updated_by"] == SAM_NAME


def test_no_name_shows_the_email(send, records) -> None:
    change(MIA, name="")
    assert send(SAM_TOKEN, "GET", "deals/1")["created_by"] == "mia@example.com"


def test_an_old_record_has_no_names(send, records) -> None:
    send(MIA_TOKEN, "DELETE", "activities/1")
    send(MIA_TOKEN, "POST", "activities", NEW["activities"])
    nobody = {"created_by_id": None, "updated_by_id": None}
    with db.get_engine().begin() as conn:
        for path in KINDS:
            conn.execute(update(metadata.tables[path]).values(**nobody))
        conn.execute(update(deletions).values(deleted_by_id=None))
    for path in PAGES:
        page = send(SAM_TOKEN, "GET", f"{path}/1")
        assert (page["created_by"], page["updated_by"]) == (None, None)
    assert [entry["created_by"] for entry in timeline(send)] == [None]
    assert [row["deleted_by"] for row in send(SAM_TOKEN, "GET", "deletions")] == [None]


def test_local_mode_names_the_made_up_user(client) -> None:
    for path, body in NEW.items():
        client.post(f"/api/{path}", json=body)
    assert client.get("/api/deals/1").json()["created_by"] == "you@localhost"
