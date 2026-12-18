"""Delete previews, what each delete takes, the blocked delete, restore and purge (R16–R19)."""

from datetime import datetime, timedelta

import pytest
from conftest import make_activity, make_contact, make_deal, make_org, someone
from fastapi import HTTPException
from sqlalchemy import func, select

from backend.crm import deals, deletions, tables
from backend.crm.contacts import update_contact
from backend.crm.schemas import ContactUpdate, DealMove

NOW = datetime(2026, 12, 9, 12, 0)


@pytest.fixture
def book(conn, today) -> dict[str, int]:
    """Northwind with two contacts, two deals and activities; Contoso with one of each."""
    ids: dict[str, int] = {}
    ids["northwind"] = make_org(conn, name="Northwind Ltd")
    ids["ann"] = make_contact(conn, ids["northwind"], name="Ann Lee")
    ids["bob"] = make_contact(conn, ids["northwind"], name="Bob Ray")
    ids["d1"] = make_deal(conn, ids["northwind"], ids["ann"], name="Alpha", stage="proposal")
    ids["d2"] = make_deal(conn, ids["northwind"], ids["bob"], name="Beta", stage="proposal")
    ids["a_ann"] = make_activity(conn, contact_id=ids["ann"], description="Call Ann")
    ids["a_d1"] = make_activity(conn, deal_id=ids["d1"], description="Pricing for Alpha")
    ids["a_d2"] = make_activity(conn, deal_id=ids["d2"], description="Demo for Beta")
    ids["contoso"] = make_org(conn, name="Contoso")
    ids["cat"] = make_contact(conn, ids["contoso"], name="Cat Diaz")
    ids["d3"] = make_deal(conn, ids["contoso"], ids["cat"], name="Gamma", stage="proposal")
    ids["a_d3"] = make_activity(conn, deal_id=ids["d3"], description="Gamma kickoff")
    return ids


def live_ids(conn, kind: str) -> set[int]:
    table = deletions.TABLES[kind]
    return set(conn.execute(select(table.c.id).where(table.c.deleted_at.is_(None))).scalars())


def everything_live(conn) -> dict[str, set[int]]:
    return {kind: live_ids(conn, kind) for kind in deletions.TABLES}


def test_preview_of_an_organization(conn, book) -> None:
    preview = deletions.preview(conn, "organization", book["northwind"])
    assert preview["label"] == "Northwind Ltd"
    assert preview["counts"] == {"contact": 2, "deal": 2, "activity": 3}
    assert preview["names"] == {"contact": ["Ann Lee", "Bob Ray"], "deal": ["Alpha", "Beta"]}
    assert preview["blocked"] is None


def test_preview_of_a_contact_deal_and_activity(conn, book) -> None:
    contact = deletions.preview(conn, "contact", book["ann"])
    assert contact["counts"] == {"contact": 0, "deal": 1, "activity": 2}
    assert contact["names"]["deal"] == ["Alpha"]
    deal = deletions.preview(conn, "deal", book["d2"])
    assert deal["counts"] == {"contact": 0, "deal": 0, "activity": 1}
    activity = deletions.preview(conn, "activity", book["a_ann"])
    assert activity["label"] == "Call Ann"
    assert activity["counts"] == {"contact": 0, "deal": 0, "activity": 0}


def test_preview_names_only_the_first_few(conn) -> None:
    organization_id = make_org(conn)
    for name in ("Eve", "Dan", "Cy", "Abe", "Bea"):
        make_contact(conn, organization_id, name=name)
    preview = deletions.preview(conn, "organization", organization_id)
    assert preview["counts"]["contact"] == 5
    assert preview["names"]["contact"] == ["Abe", "Bea", "Cy"]


def test_organization_delete_takes_its_contacts_deals_and_activities(conn, book) -> None:
    before = everything_live(conn)
    deletions.delete_record(conn, "organization", book["northwind"], NOW, someone(conn))
    after = everything_live(conn)
    assert before["organization"] - after["organization"] == {book["northwind"]}
    assert before["contact"] - after["contact"] == {book["ann"], book["bob"]}
    assert before["deal"] - after["deal"] == {book["d1"], book["d2"]}
    assert before["activity"] - after["activity"] == {book["a_ann"], book["a_d1"], book["a_d2"]}


def test_contact_delete_takes_their_deals_and_activities(conn, book) -> None:
    before = everything_live(conn)
    deletions.delete_record(conn, "contact", book["ann"], NOW, someone(conn))
    after = everything_live(conn)
    assert before["organization"] == after["organization"]
    assert before["contact"] - after["contact"] == {book["ann"]}
    assert before["deal"] - after["deal"] == {book["d1"]}
    assert before["activity"] - after["activity"] == {book["a_ann"], book["a_d1"]}


def test_deal_delete_takes_its_activities(conn, book, today) -> None:
    deals.move_deal(conn, book["d2"], DealMove(stage="negotiation", index=0), today, someone(conn))
    before = everything_live(conn)
    deletions.delete_record(conn, "deal", book["d2"], NOW, someone(conn))
    after = everything_live(conn)
    assert before["deal"] - after["deal"] == {book["d2"]}
    taken = before["activity"] - after["activity"]
    assert book["a_d2"] in taken and len(taken) == 2  # the demo and the stage change
    assert before["contact"] == after["contact"]


def test_activity_delete_goes_alone(conn, book) -> None:
    before = everything_live(conn)
    deletions.delete_record(conn, "activity", book["a_d1"], NOW, someone(conn))
    after = everything_live(conn)
    assert before["activity"] - after["activity"] == {book["a_d1"]}
    assert before["deal"] == after["deal"]


def test_summary_wording(conn, book) -> None:
    deletion_id = deletions.delete_record(
        conn, "organization", book["northwind"], NOW, someone(conn)
    )
    row = deletions.list_deletions(conn, NOW)[0]
    assert row["id"] == deletion_id
    assert row["summary"] == "2 contacts, 2 deals and 3 activities"
    assert row["days_left"] == 30
    deletions.delete_record(conn, "activity", book["a_d3"], NOW, someone(conn))
    assert deletions.list_deletions(conn, NOW)[0]["summary"] == "Nothing else"


def test_an_organization_delete_never_takes_another_organizations_deals(conn, book, today) -> None:
    # Cat moves to Northwind, but stays the main contact on Gamma at Contoso.
    update_contact(
        conn, book["cat"], ContactUpdate(organization_id=book["northwind"]), someone(conn)
    )
    preview = deletions.preview(conn, "organization", book["northwind"])
    assert preview["blocked"] == (
        "Cat Diaz is the main contact on 1 deal at Contoso. Give it a new main contact first."
    )
    before = everything_live(conn)
    with pytest.raises(HTTPException) as refused:
        deletions.delete_record(conn, "organization", book["northwind"], NOW, someone(conn))
    assert refused.value.status_code == 409
    assert "Cat Diaz" in refused.value.detail
    assert everything_live(conn) == before


def test_blocked_delete_through_the_api(conn, client, book) -> None:
    update_contact(
        conn, book["cat"], ContactUpdate(organization_id=book["northwind"]), someone(conn)
    )
    conn.commit()
    response = client.delete(f"/api/organizations/{book['northwind']}")
    assert response.status_code == 409
    assert response.json()["detail"].startswith("Cat Diaz is the main contact on 1 deal")
    assert client.get(f"/api/deals/{book['d3']}").status_code == 200


def test_restore_brings_back_everything_with_links_history_and_places(conn, book, today) -> None:
    # Give Alpha some stage history and a place below another proposal.
    deals.move_deal(conn, book["d1"], DealMove(stage="negotiation", index=0), today, someone(conn))
    deals.move_deal(conn, book["d1"], DealMove(stage="proposal", index=1), today, someone(conn))
    proposal_before = [d["id"] for d in deals.list_deals(conn, today, stage="proposal")]
    alpha_before = deals.get_deal(conn, book["d1"], today)
    before = everything_live(conn)

    deletion_id = deletions.delete_record(
        conn, "organization", book["northwind"], NOW, someone(conn)
    )
    # The board changes while it's deleted: Gamma moves to the top again.
    deals.move_deal(conn, book["d3"], DealMove(stage="proposal", index=0), today, someone(conn))
    deletions.restore(conn, deletion_id)

    assert everything_live(conn) == before
    assert [d["id"] for d in deals.list_deals(conn, today, stage="proposal")] == proposal_before
    alpha_after = deals.get_deal(conn, book["d1"], today)
    assert alpha_after["contact_id"] == alpha_before["contact_id"] == book["ann"]
    assert alpha_after["furthest_stage"] == "negotiation"
    history = [
        a["description"]
        for a in deals.activity_rules.timeline(conn, deal_ids=[book["d1"]])
        if a["type"] == "stage_change"
    ]
    assert history == ["Moved from Negotiation to Proposal", "Moved from Proposal to Negotiation"]
    assert deletions.list_deletions(conn, NOW) == []


def test_restore_after_a_parent_delete_is_refused(conn, book) -> None:
    contact_deletion = deletions.delete_record(conn, "contact", book["bob"], NOW, someone(conn))
    deletions.delete_record(
        conn, "organization", book["northwind"], NOW + timedelta(days=1), someone(conn)
    )
    with pytest.raises(HTTPException) as refused:
        deletions.restore(conn, contact_deletion)
    assert refused.value.status_code == 409
    assert refused.value.detail == "Restore Northwind Ltd first"
    listed = {d["id"]: d["blocked"] for d in deletions.list_deletions(conn, NOW)}
    assert listed[contact_deletion] == "Restore Northwind Ltd first"
    assert set(listed.values()) == {"Restore Northwind Ltd first", None}


def test_restore_of_a_deal_whose_contact_was_deleted_since(conn, client, book) -> None:
    deal_deletion = deletions.delete_record(conn, "deal", book["d1"], NOW, someone(conn))
    deletions.delete_record(conn, "contact", book["ann"], NOW, someone(conn))
    conn.commit()
    response = client.post(f"/api/deletions/{deal_deletion}/restore")
    assert response.status_code == 409
    assert response.json()["detail"] == "Restore Ann Lee first"


def test_records_deleted_earlier_keep_their_own_delete(conn, book) -> None:
    activity_deletion = deletions.delete_record(conn, "activity", book["a_d1"], NOW, someone(conn))
    organization_deletion = deletions.delete_record(
        conn, "organization", book["northwind"], NOW, someone(conn)
    )
    deletions.restore(conn, organization_deletion)
    assert book["a_d1"] not in live_ids(conn, "activity")
    assert book["d1"] in live_ids(conn, "deal")
    deletions.restore(conn, activity_deletion)
    assert book["a_d1"] in live_ids(conn, "activity")


def test_purge_removes_only_deletes_older_than_30_days(conn, book) -> None:
    old = deletions.delete_record(
        conn, "contact", book["ann"], NOW - timedelta(days=31), someone(conn)
    )
    recent = deletions.delete_record(
        conn, "deal", book["d3"], NOW - timedelta(days=29), someone(conn)
    )
    deletions.purge(conn, NOW)
    assert [d["id"] for d in deletions.list_deletions(conn, NOW)] == [recent]
    assert [d["days_left"] for d in deletions.list_deletions(conn, NOW)] == [1]
    for table in (tables.contacts, tables.deals, tables.activities):
        stamped = conn.execute(
            select(func.count()).select_from(table).where(table.c.deletion_id == old)
        ).scalar()
        assert stamped == 0
    assert (
        conn.execute(
            select(tables.contacts.c.id).where(tables.contacts.c.id == book["ann"])
        ).first()
        is None
    )
    assert conn.execute(select(tables.deals.c.id).where(tables.deals.c.id == book["d3"])).first()


def test_undo_through_the_api(conn, client, book) -> None:
    deleted = client.delete(f"/api/contacts/{book['ann']}")
    assert deleted.status_code == 200
    assert deleted.json()["label"] == "Ann Lee"
    assert client.get(f"/api/contacts/{book['ann']}").status_code == 404
    assert [d["label"] for d in client.get("/api/deletions").json()] == ["Ann Lee"]
    assert client.post(f"/api/deletions/{deleted.json()['id']}/restore").status_code == 204
    assert client.get(f"/api/contacts/{book['ann']}").status_code == 200
    assert client.get("/api/deletions").json() == []


def test_preview_through_the_api(conn, client, book) -> None:
    response = client.get(f"/api/deletions/preview/organization/{book['northwind']}")
    assert response.json()["counts"] == {"contact": 2, "deal": 2, "activity": 3}
    assert client.get("/api/deletions/preview/deal/999").status_code == 404


def test_nothing_deleted_shows_anywhere(conn, client, book, today) -> None:
    """Delete one of each record, then check every endpoint for any trace of them."""
    period = {"from": "2020-01-01", "to": "2030-12-31"}
    dashboard_before = client.get("/api/dashboard").json()
    funnel_before = client.get("/api/funnel", params=period).json()

    extra_org = make_org(conn, name="Zed Corp")
    make_deal(conn, extra_org, name="Zed won", stage="won", value_usd=55_555)
    extra_contact = make_contact(conn, book["contoso"], name="Zoe Gone")
    make_deal(conn, book["contoso"], extra_contact, name="Zoe lost", stage="lost")
    extra_deal = make_deal(conn, book["contoso"], book["cat"], name="Zeta", value_usd=77_777)
    extra_activity = make_activity(
        conn, contact_id=book["cat"], description="Zap note", follow_up_date=today
    )
    for kind, record_id in (
        ("organization", extra_org),
        ("contact", extra_contact),
        ("deal", extra_deal),
        ("activity", extra_activity),
    ):
        deletions.delete_record(conn, kind, record_id, NOW, someone(conn))
    conn.commit()

    gone_names = {"Zed Corp", "Zed won", "Zoe Gone", "Zoe lost", "Zeta", "Zap note"}
    assert client.get("/api/dashboard").json() == dashboard_before
    assert client.get("/api/funnel", params=period).json() == funnel_before
    responses = [
        client.get("/api/dashboard"),
        client.get("/api/funnel", params=period),
        client.get("/api/organizations"),
        client.get("/api/contacts"),
        client.get("/api/deals"),
        client.get(f"/api/organizations/{book['contoso']}"),
        client.get(f"/api/contacts/{book['cat']}"),
        client.get(f"/api/deals/{book['d3']}"),
    ]
    for response in responses:
        assert response.status_code == 200
        assert not any(name in response.text for name in gone_names), response.url
    for path in (
        f"/api/organizations/{extra_org}",
        f"/api/contacts/{extra_contact}",
        f"/api/deals/{extra_deal}",
    ):
        assert client.get(path).status_code == 404
    contoso = next(o for o in client.get("/api/organizations").json() if o["name"] == "Contoso")
    assert contoso["contacts_count"] == 1
    assert contoso["open_deals_count"] == 1
    assert contoso["open_pipeline"] == 10_000
