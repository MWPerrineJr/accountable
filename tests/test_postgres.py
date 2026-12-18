"""What only a real Postgres can show. Runs with TEST_POSTGRES_URL (see docs/STATUS.md)."""

from concurrent.futures import ThreadPoolExecutor

from conftest import make_contact, make_deal, make_org, postgres_only, use_blank_database
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select, table, text

from backend import db
from backend.crm.tables import deals
from backend.main import app

pytestmark = postgres_only


def test_row_level_security_is_on_for_every_table() -> None:
    with db.get_engine().connect() as conn:
        names = set(inspect(conn).get_table_names())
        classes = table("pg_class", schema="pg_catalog")
        secured = select(text("relname")).select_from(classes).where(text("relrowsecurity"))
        assert names and names == set(conn.execute(secured).scalars())


def test_records_can_be_added_after_the_sample_data(tmp_path, monkeypatch) -> None:
    use_blank_database(tmp_path, monkeypatch)
    with TestClient(app) as client:
        organization = client.post("/api/organizations", json={"name": "New Co"}).json()
        contact = client.post(
            "/api/contacts", json={"name": "Ann", "organization_id": organization["id"]}
        ).json()
        deal = client.post(
            "/api/deals",
            json={
                "name": "New deal",
                "organization_id": organization["id"],
                "contact_id": contact["id"],
                "value_usd": 1,
            },
        ).json()
        activity = client.post(
            "/api/activities", json={"type": "note", "description": "x", "deal_id": deal["id"]}
        )
        assert activity.status_code == 201


def test_moves_at_the_same_moment_leave_a_column_in_order(conn) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    ids = [make_deal(conn, organization_id, contact_id) for _ in range(6)]

    def move(deal_id: int) -> int:
        body = {"stage": "qualified", "index": 0}
        return TestClient(app).post(f"/api/deals/{deal_id}/move", json=body).status_code

    with ThreadPoolExecutor(len(ids)) as pool:
        assert set(pool.map(move, ids)) == {200}
    with db.get_engine().connect() as check:
        positions = check.execute(select(deals.c.position).where(deals.c.stage == "qualified"))
        assert sorted(positions.scalars()) == list(range(6))
