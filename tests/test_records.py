"""Create, read, update and list each record type, the list figures, TCV and validation."""

from conftest import make_contact, make_deal, make_org

from backend.crm import deals


def test_organization_create_read_update_list(client) -> None:
    created = client.post(
        "/api/organizations",
        json={"name": "Northwind Ltd", "website": "northwind.example", "industry": "Logistics"},
    )
    assert created.status_code == 201
    organization_id = created.json()["id"]

    assert client.get(f"/api/organizations/{organization_id}").json()["name"] == "Northwind Ltd"
    updated = client.patch(f"/api/organizations/{organization_id}", json={"notes": "Key account"})
    assert updated.status_code == 200
    assert client.get(f"/api/organizations/{organization_id}").json()["notes"] == "Key account"
    names = [o["name"] for o in client.get("/api/organizations").json()]
    assert names == ["Northwind Ltd"]


def test_contact_create_read_update_list(client) -> None:
    organization_id = client.post("/api/organizations", json={"name": "Contoso"}).json()["id"]
    created = client.post(
        "/api/contacts", json={"name": "Jane Doe", "organization_id": organization_id}
    )
    assert created.status_code == 201
    contact = created.json()
    assert contact["status"] == "lead"
    assert contact["organization_name"] == "Contoso"

    client.patch(f"/api/contacts/{contact['id']}", json={"status": "customer"})
    read = client.get(f"/api/contacts/{contact['id']}").json()
    assert read["status"] == "customer"
    assert read["deals"] == [] and read["timeline"] == []
    assert [c["name"] for c in client.get("/api/contacts").json()] == ["Jane Doe"]


def test_deal_create_read_update_list(client) -> None:
    organization_id = client.post("/api/organizations", json={"name": "Contoso"}).json()["id"]
    contact_id = client.post(
        "/api/contacts", json={"name": "Jane Doe", "organization_id": organization_id}
    ).json()["id"]
    created = client.post(
        "/api/deals",
        json={
            "name": "Contoso rollout",
            "organization_id": organization_id,
            "contact_id": contact_id,
            "value_usd": 48_000,
            "term_months": 24,
        },
    )
    assert created.status_code == 201
    deal = created.json()
    assert deal["stage"] == "new" and deal["probability"] == 10 and deal["term_months"] == 24
    assert deal["organization_name"] == "Contoso" and deal["contact_name"] == "Jane Doe"

    client.patch(f"/api/deals/{deal['id']}", json={"value_usd": 60_000})
    read = client.get(f"/api/deals/{deal['id']}").json()
    assert read["value_usd"] == 60_000 and read["tcv"] == 120_000
    assert read["timeline"] == []
    assert [d["name"] for d in client.get("/api/deals").json()] == ["Contoso rollout"]


def test_missing_records_are_404(client) -> None:
    for path in ("organizations", "contacts", "deals"):
        assert client.get(f"/api/{path}/999").status_code == 404


def test_organization_list_counts_and_open_pipeline(conn, client) -> None:
    organization_id = make_org(conn, name="Acme")
    contact_id = make_contact(conn, organization_id)
    make_contact(conn, organization_id)
    make_deal(conn, organization_id, contact_id, value_usd=10_000, stage="new")
    make_deal(conn, organization_id, contact_id, value_usd=25_000, stage="negotiation")
    make_deal(conn, organization_id, contact_id, value_usd=99_000, stage="won")
    make_deal(conn, organization_id, contact_id, value_usd=99_000, stage="lost")
    make_org(conn, name="Empty Co")

    rows = {o["name"]: o for o in client.get("/api/organizations").json()}
    assert rows["Acme"]["contacts_count"] == 2
    assert rows["Acme"]["open_deals_count"] == 2
    assert rows["Acme"]["open_pipeline"] == 35_000
    assert rows["Empty Co"] | {"id": 0, "updated_at": ""} == {
        "id": 0,
        "updated_at": "",
        "name": "Empty Co",
        "website": "",
        "industry": "",
        "notes": "",
        "contacts_count": 0,
        "open_deals_count": 0,
        "open_pipeline": 0,
    }


def test_organization_page_has_its_contacts_and_deals(conn, client) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id, name="Ann")
    make_deal(conn, organization_id, contact_id, name="Big deal")
    page = client.get(f"/api/organizations/{organization_id}").json()
    assert [c["name"] for c in page["contacts"]] == ["Ann"]
    assert [d["name"] for d in page["deals"]] == ["Big deal"]


def test_tcv_is_acv_times_term_over_twelve() -> None:
    assert deals.tcv(48_000, 12) == 48_000
    assert deals.tcv(48_000, 36) == 144_000
    assert deals.tcv(12_000, 18) == 18_000
    assert deals.tcv(10_000, 1) == 833


def test_contact_needs_an_organization(client) -> None:
    response = client.post("/api/contacts", json={"name": "No Org"})
    assert response.status_code == 422
    assert response.json()["errors"] == {"organization_id": "Required."}
    response = client.post("/api/contacts", json={"name": "Ghost", "organization_id": 999})
    assert response.json()["errors"] == {"organization_id": "Choose an organization."}


def test_names_are_required(client) -> None:
    response = client.post("/api/organizations", json={"name": "   "})
    assert response.status_code == 422
    assert response.json()["errors"] == {"name": "Required."}


def test_deal_needs_an_organization_and_main_contact(client) -> None:
    response = client.post("/api/deals", json={"name": "Orphan", "value_usd": 1})
    assert response.status_code == 422
    assert response.json()["errors"] == {
        "organization_id": "Required.",
        "contact_id": "Required.",
    }
    response = client.post(
        "/api/deals",
        json={"name": "Orphan", "value_usd": 1, "organization_id": None, "contact_id": None},
    )
    assert set(response.json()["errors"]) == {"organization_id", "contact_id"}


def test_main_contact_must_work_at_the_deal_organization(conn, client) -> None:
    organization_id = make_org(conn)
    elsewhere = make_contact(conn, make_org(conn))
    response = client.post(
        "/api/deals",
        json={
            "name": "Mismatch",
            "organization_id": organization_id,
            "contact_id": elsewhere,
            "value_usd": 1,
        },
    )
    assert response.status_code == 422
    assert response.json()["errors"] == {
        "contact_id": "The main contact must work at the deal's organization."
    }


def test_deal_number_ranges(conn, client) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    base = {"name": "D", "organization_id": organization_id, "contact_id": contact_id}
    cases = [
        ({"value_usd": 1, "term_months": 0}, "term_months", "Term must be 1 to 120 months."),
        ({"value_usd": 1, "term_months": 121}, "term_months", "Term must be 1 to 120 months."),
        ({"value_usd": 1, "probability": -1}, "probability", "Probability must be 0 to 100."),
        ({"value_usd": 1, "probability": 101}, "probability", "Probability must be 0 to 100."),
        ({"value_usd": -1}, "value_usd", "Value can't be negative."),
    ]
    for fields, field, message in cases:
        response = client.post("/api/deals", json=base | fields)
        assert response.status_code == 422, fields
        assert response.json()["errors"] == {field: message}
    ok = client.post("/api/deals", json=base | {"value_usd": 0, "term_months": 120})
    assert ok.status_code == 201


def test_editing_a_deal_checks_the_same_rules(conn, client) -> None:
    deal_id = make_deal(conn)
    elsewhere = make_contact(conn, make_org(conn))
    response = client.patch(f"/api/deals/{deal_id}", json={"contact_id": elsewhere})
    assert response.status_code == 422
    response = client.patch(f"/api/deals/{deal_id}", json={"term_months": 200})
    assert response.json()["errors"] == {"term_months": "Term must be 1 to 120 months."}
