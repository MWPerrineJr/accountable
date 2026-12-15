"""A save over someone else's change is refused, so nobody's work disappears unseen (R31)."""

import pytest
from conftest import make_activity, make_contact, make_deal, make_org

PATHS = {
    "organization": "/api/organizations",
    "contact": "/api/contacts",
    "deal": "/api/deals",
    "activity": "/api/activities",
}
# What a teammate saved while we had the record open, and what we then try to save.
THEIRS = {
    "organization": {"industry": "Energy"},
    "contact": {"job_title": "Head of IT"},
    "deal": {"value_usd": 75_000},
    "activity": {"description": "Their words"},
}
OURS = {
    "organization": {"industry": "Retail"},
    "contact": {"job_title": "IT Director"},
    "deal": {"value_usd": 50_000},
    "activity": {"description": "Our words"},
}
every_kind = pytest.mark.parametrize("kind", list(PATHS))


@pytest.fixture
def records(conn) -> dict[str, int]:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    deal_id = make_deal(conn, organization_id, contact_id)
    return {
        "organization": organization_id,
        "contact": contact_id,
        "deal": deal_id,
        "activity": make_activity(conn, deal_id=deal_id),
    }


def read(client, records, kind: str) -> dict:
    """A record as a page shows it. An activity is read from its deal's timeline."""
    if kind == "activity":
        return client.get(f"/api/deals/{records['deal']}").json()["timeline"][0]
    return client.get(f"{PATHS[kind]}/{records[kind]}").json()


def patch(client, records, kind: str, body: dict):
    return client.patch(f"{PATHS[kind]}/{records[kind]}", json=body)


@every_kind
def test_a_save_over_someone_elses_change_is_refused(client, records, kind) -> None:
    opened = read(client, records, kind)
    patch(client, records, kind, THEIRS[kind]).raise_for_status()
    mine = patch(client, records, kind, OURS[kind] | {"seen_updated_at": opened["updated_at"]})
    assert mine.status_code == 409
    assert mine.json()["detail"] == (
        f"Someone else changed this {kind} while you had it open. "
        "Copy anything you need, then close this and open it again."
    )
    assert THEIRS[kind].items() <= read(client, records, kind).items()


@every_kind
def test_a_save_over_what_is_still_there_works(client, records, kind) -> None:
    for body in (THEIRS[kind], OURS[kind]):
        seen = read(client, records, kind)["updated_at"]
        response = patch(client, records, kind, body | {"seen_updated_at": seen})
        assert response.status_code == 200
        assert body.items() <= response.json().items()


@every_kind
def test_a_save_that_does_not_say_what_it_saw_works(client, records, kind) -> None:
    patch(client, records, kind, THEIRS[kind]).raise_for_status()
    assert patch(client, records, kind, OURS[kind]).status_code == 200


@every_kind
def test_a_deleted_record_is_not_found(client, records, kind) -> None:
    seen = read(client, records, kind)["updated_at"]
    client.delete(f"{PATHS[kind]}/{records[kind]}").raise_for_status()
    response = patch(client, records, kind, OURS[kind] | {"seen_updated_at": seen})
    assert response.status_code == 404


@pytest.mark.parametrize(("stage", "expected"), [("proposal", 409), ("new", 200)])
def test_only_a_move_to_another_stage_is_a_change(conn, client, records, stage, expected) -> None:
    make_deal(conn)
    seen = read(client, records, "deal")["updated_at"]
    move = {"stage": stage, "index": 1}
    client.post(f"/api/deals/{records['deal']}/move", json=move).raise_for_status()
    response = patch(client, records, "deal", OURS["deal"] | {"seen_updated_at": seen})
    assert response.status_code == expected


@pytest.mark.parametrize("kind", ["organization", "contact", "deal"])
def test_lists_carry_the_same_time_as_the_record(client, records, kind) -> None:
    listed = next(r for r in client.get(PATHS[kind]).json() if r["id"] == records[kind])
    assert listed["updated_at"] == read(client, records, kind)["updated_at"]
