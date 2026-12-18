"""Logging activities, timelines, marking done, and stage-change entries refusing edits."""

from datetime import datetime

from conftest import make_activity, make_contact, make_deal, make_org, someone

from backend.crm import activities, deals
from backend.crm.schemas import DealMove, DealUpdate


def timeline_of_contact(conn, contact_id: int) -> list[str]:
    return [a["description"] for a in activities.timeline(conn, contact_id=contact_id)]


def test_log_on_a_contact_or_a_deal(conn, client) -> None:
    deal_id = make_deal(conn)
    contact_id = make_contact(conn)
    on_contact = client.post(
        "/api/activities",
        json={"type": "call", "description": "Intro call", "contact_id": contact_id},
    )
    assert on_contact.status_code == 201
    assert on_contact.json()["contact_id"] == contact_id
    on_deal = client.post(
        "/api/activities",
        json={"type": "email", "description": "Sent pricing", "deal_id": deal_id},
    )
    assert on_deal.status_code == 201
    assert on_deal.json()["deal_id"] == deal_id
    assert on_deal.json()["done"] is False


def test_never_both_or_neither(conn, client) -> None:
    deal_id = make_deal(conn)
    contact_id = make_contact(conn)
    for body in ({}, {"contact_id": contact_id, "deal_id": deal_id}):
        response = client.post("/api/activities", json={"type": "note", "description": "x"} | body)
        assert response.status_code == 422
        assert response.json()["errors"] == {"record": "Log it on one contact or one deal."}


def test_description_is_required(conn, client) -> None:
    contact_id = make_contact(conn)
    response = client.post(
        "/api/activities", json={"type": "note", "description": " ", "contact_id": contact_id}
    )
    assert response.json()["errors"] == {"description": "Required."}


def test_a_deal_activity_shows_on_its_main_contact_and_follows_a_new_one(conn, today) -> None:
    organization_id = make_org(conn)
    first = make_contact(conn, organization_id)
    second = make_contact(conn, organization_id)
    deal_id = make_deal(conn, organization_id, first)
    make_activity(conn, deal_id=deal_id, description="Demo booked")
    assert timeline_of_contact(conn, first) == ["Demo booked"]
    assert timeline_of_contact(conn, second) == []

    deals.update_deal(conn, deal_id, DealUpdate(contact_id=second), today, someone(conn))
    assert timeline_of_contact(conn, first) == []
    assert timeline_of_contact(conn, second) == ["Demo booked"]


def test_newest_first(conn) -> None:
    contact_id = make_contact(conn)
    make_activity(
        conn, contact_id=contact_id, description="middle", occurred_at=datetime(2026, 12, 2)
    )
    make_activity(
        conn, contact_id=contact_id, description="newest", occurred_at=datetime(2026, 12, 8)
    )
    make_activity(
        conn, contact_id=contact_id, description="oldest", occurred_at=datetime(2026, 11, 1)
    )
    assert timeline_of_contact(conn, contact_id) == ["newest", "middle", "oldest"]


def test_deal_page_timeline_has_its_stage_changes(conn, client, today) -> None:
    deal_id = make_deal(conn, stage="proposal")
    deals.move_deal(conn, deal_id, DealMove(stage="negotiation", index=0), today, someone(conn))
    conn.commit()
    timeline = client.get(f"/api/deals/{deal_id}").json()["timeline"]
    assert [(a["type"], a["description"]) for a in timeline] == [
        ("stage_change", "Moved from Proposal to Negotiation")
    ]


def test_marking_done_and_editing(conn, client) -> None:
    contact_id = make_contact(conn)
    activity_id = make_activity(
        conn, contact_id=contact_id, follow_up_date="2026-12-12", description="Check in"
    )
    done = client.patch(f"/api/activities/{activity_id}", json={"done": True})
    assert done.status_code == 200 and done.json()["done"] is True
    edited = client.patch(
        f"/api/activities/{activity_id}", json={"description": "Check in again", "type": "call"}
    )
    assert edited.json()["description"] == "Check in again" and edited.json()["type"] == "call"


def test_stage_change_entries_refuse_edit_and_delete(conn, client, today) -> None:
    deal_id = make_deal(conn, stage="new")
    deals.move_deal(conn, deal_id, DealMove(stage="qualified", index=0), today, someone(conn))
    conn.commit()
    entry = client.get(f"/api/deals/{deal_id}").json()["timeline"][0]
    response = client.patch(f"/api/activities/{entry['id']}", json={"description": "Changed"})
    assert response.status_code == 409
    assert response.json()["detail"] == "Stage changes can't be edited or deleted."
    response = client.delete(f"/api/activities/{entry['id']}")
    assert response.status_code == 409
