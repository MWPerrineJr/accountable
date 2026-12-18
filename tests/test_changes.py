"""The number that goes up with every save, and saves finishing before the answer."""

from datetime import date

import pytest
from conftest import make_activity, make_contact, make_deal, make_org
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend import db, seed
from backend.crm.tables import organizations
from backend.main import app
from backend.tables import changes


def version() -> int:
    with db.get_engine().connect() as conn:
        return conn.execute(select(changes.c.version)).scalar_one()


def test_every_kind_of_save_counts_once(conn, client) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    deal_id = make_deal(conn, organization_id, contact_id)
    activity_id = make_activity(conn, deal_id=deal_id)
    saves = [
        ("POST", "/api/organizations", {"name": "New Co"}),
        ("PATCH", f"/api/contacts/{contact_id}", {"status": "customer"}),
        ("POST", f"/api/deals/{deal_id}/move", {"stage": "won", "index": 0}),
        ("PATCH", f"/api/activities/{activity_id}", {"done": True}),
        ("DELETE", f"/api/deals/{deal_id}", None),
    ]
    assert version() == 0
    for expected, (method, path, body) in enumerate(saves, start=1):
        assert client.request(method, path, json=body).is_success, path
        assert version() == expected, path
    deletion_id = client.get("/api/deletions").json()[0]["id"]
    assert client.post(f"/api/deletions/{deletion_id}/restore").is_success
    assert version() == len(saves) + 1


@pytest.mark.parametrize(
    "path", ["/api/deals", "/api/organizations", "/api/deletions", "/api/dashboard", "/api/changes"]
)
def test_reading_does_not_count(client, path) -> None:
    assert client.get(path).is_success
    assert version() == 0


@pytest.mark.parametrize(
    ("path", "body", "status"),
    [
        ("/api/organizations", {"name": ""}, 422),  # refused by the request's own rules
        ("/api/contacts", {"name": "Ann", "organization_id": 99}, 422),  # refused by the app's
        ("/api/deals/99/move", {"stage": "won", "index": 0}, 404),
    ],
)
def test_a_refused_save_does_not_count(client, path, body, status) -> None:
    assert client.post(path, json=body).status_code == status
    assert version() == 0


def test_the_number_is_there_to_ask_for(client) -> None:
    assert client.get("/api/changes").json() == {"version": 0}
    client.post("/api/organizations", json={"name": "New Co"})
    assert client.get("/api/changes").json() == {"version": 1}


def test_filling_with_sample_data_counts(conn) -> None:
    seed.fill(conn, "sample", date(2026, 12, 9))
    conn.commit()
    assert version() == 1


def test_a_save_is_committed_before_the_answer() -> None:
    seen = []

    async def spy(scope, receive, send):
        async def watched(message):
            if message["type"] == "http.response.start":
                with db.get_engine().connect() as conn:
                    seen.append(
                        conn.execute(select(func.count()).select_from(organizations)).scalar_one()
                    )
            await send(message)

        await app(scope, receive, watched)

    TestClient(spy).post("/api/organizations", json={"name": "Seen Co"})
    assert seen == [1]
