"""Contacts: list, read with deals and timeline, create and update."""

from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import Select, select, update
from sqlalchemy.engine import Connection

from backend import db, who
from backend.auth import CurrentPerson
from backend.clock import BrowserClock
from backend.crm import activities as activity_rules
from backend.crm import deals as deal_rules
from backend.crm.schemas import ContactCreate, ContactDetail, ContactRow, ContactUpdate
from backend.crm.tables import contacts, organizations
from backend.edits import check_unchanged
from backend.schemas import FieldErrors

router = APIRouter()


def select_contact_rows() -> Select:
    """Live contacts with their organization's name."""
    live_contacts, live_orgs = db.live(contacts), db.live(organizations)
    return (
        select(
            live_contacts.c.id,
            live_contacts.c.name,
            live_contacts.c.email,
            live_contacts.c.phone,
            live_contacts.c.job_title,
            live_contacts.c.status,
            live_contacts.c.updated_at,
            live_contacts.c.organization_id,
            live_orgs.c.name.label("organization_name"),
        )
        .select_from(live_contacts)
        .join(live_orgs, live_orgs.c.id == live_contacts.c.organization_id)
    )


def list_contacts(conn: Connection, **equal_to: Any) -> list[dict]:
    """Contact rows whose columns equal the given values, by name."""
    query = select_contact_rows()
    columns = query.selected_columns
    query = query.where(*(columns[name] == value for name, value in equal_to.items()))
    query = query.order_by(columns.name, columns.id)
    return [dict(row._mapping) for row in conn.execute(query)]


def get_contact(conn: Connection, contact_id: int) -> dict:
    """One live contact's row, or 404."""
    rows = list_contacts(conn, id=contact_id)
    if not rows:
        raise HTTPException(404, "Contact not found")
    return rows[0]


def check_organization(conn: Connection, organization_id: int | None) -> None:
    """Every contact works at an organization that exists."""
    live_orgs = db.live(organizations)
    exists = (
        organization_id is not None
        and conn.execute(select(live_orgs.c.id).where(live_orgs.c.id == organization_id)).first()
    )
    if not exists:
        raise FieldErrors({"organization_id": "Choose an organization."})


def create_contact(conn: Connection, data: ContactCreate, person_id: int) -> int:
    """Add a contact and return its id."""
    check_organization(conn, data.organization_id)
    return conn.execute(
        contacts.insert()
        .values(**data.model_dump(), **who.added(person_id))
        .returning(contacts.c.id)
    ).scalar_one()


def update_contact(conn: Connection, contact_id: int, data: ContactUpdate, person_id: int) -> None:
    """Change a contact's fields. Their existing deals keep them if they change organization."""
    current = get_contact(conn, contact_id)
    check_unchanged(data.seen_updated_at, current["updated_at"], "contact")
    changes = data.changes()
    if "organization_id" in changes:
        check_organization(conn, changes["organization_id"])
    if "name" in changes and changes["name"] is None:
        raise FieldErrors({"name": "Required."})
    changes = {k: v for k, v in changes.items() if v is not None}
    conn.execute(
        update(contacts)
        .where(contacts.c.id == contact_id)
        .values(**changes, **who.changed(person_id))
    )


@router.get("/contacts", response_model=list[ContactRow])
def list_route(conn: db.Conn) -> list[dict]:
    return list_contacts(conn)


@router.get("/contacts/{contact_id}", response_model=ContactDetail)
def read_route(contact_id: int, clock: BrowserClock, conn: db.Conn) -> dict:
    contact = get_contact(conn, contact_id) | who.who_and_when(conn, contacts, contact_id)
    contact["deals"] = deal_rules.list_deals(conn, clock.today(), contact_id=contact_id)
    contact["timeline"] = activity_rules.timeline(conn, contact_id=contact_id)
    return contact


@router.post("/contacts", response_model=ContactRow, status_code=201)
def create_route(data: ContactCreate, person: CurrentPerson, conn: db.Conn) -> dict:
    return get_contact(conn, create_contact(conn, data, person.id))


@router.patch("/contacts/{contact_id}", response_model=ContactRow)
def update_route(
    contact_id: int, data: ContactUpdate, person: CurrentPerson, conn: db.Conn
) -> dict:
    update_contact(conn, contact_id, data, person.id)
    return get_contact(conn, contact_id)
