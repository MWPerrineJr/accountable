"""Organizations: list with counts and open pipeline, read, create and update."""

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.engine import Connection

from backend import db, who
from backend.auth import CurrentPerson
from backend.clock import BrowserClock
from backend.crm import contacts as contact_rules
from backend.crm import deals as deal_rules
from backend.crm import stages
from backend.crm.schemas import (
    OrganizationCreate,
    OrganizationDetail,
    OrganizationRow,
    OrganizationUpdate,
)
from backend.crm.tables import contacts, deals, organizations
from backend.edits import check_unchanged

router = APIRouter()


def list_organizations(conn: Connection) -> list[dict]:
    """Every live organization with its contact count, open deal count and open pipeline."""
    live_orgs, live_contacts, live_deals = (
        db.live(organizations),
        db.live(contacts),
        db.live(deals),
    )
    contact_counts = (
        select(live_contacts.c.organization_id, func.count().label("n"))
        .group_by(live_contacts.c.organization_id)
        .subquery()
    )
    open_deals = (
        select(
            live_deals.c.organization_id,
            func.count().label("n"),
            func.sum(live_deals.c.value_usd).label("value"),
        )
        .where(live_deals.c.stage.in_(stages.OPEN_STAGES))
        .group_by(live_deals.c.organization_id)
        .subquery()
    )
    query = (
        select(
            live_orgs.c.id,
            live_orgs.c.name,
            live_orgs.c.website,
            live_orgs.c.industry,
            live_orgs.c.notes,
            live_orgs.c.updated_at,
            func.coalesce(contact_counts.c.n, 0).label("contacts_count"),
            func.coalesce(open_deals.c.n, 0).label("open_deals_count"),
            func.coalesce(open_deals.c.value, 0).label("open_pipeline"),
        )
        .outerjoin(contact_counts, contact_counts.c.organization_id == live_orgs.c.id)
        .outerjoin(open_deals, open_deals.c.organization_id == live_orgs.c.id)
        .order_by(live_orgs.c.name, live_orgs.c.id)
    )
    return [dict(row._mapping) for row in conn.execute(query)]


def get_organization(conn: Connection, organization_id: int) -> dict:
    """One live organization's fields, or 404."""
    live_orgs = db.live(organizations)
    row = conn.execute(select(live_orgs).where(live_orgs.c.id == organization_id)).first()
    if row is None:
        raise HTTPException(404, "Organization not found")
    return dict(row._mapping)


def create_organization(conn: Connection, data: OrganizationCreate, person_id: int) -> int:
    """Add an organization and return its id."""
    return conn.execute(
        organizations.insert()
        .values(**data.model_dump(), **who.added(person_id))
        .returning(organizations.c.id)
    ).scalar_one()


def update_organization(
    conn: Connection, organization_id: int, data: OrganizationUpdate, person_id: int
) -> None:
    """Change an organization's fields."""
    current = get_organization(conn, organization_id)
    check_unchanged(data.seen_updated_at, current["updated_at"], "organization")
    changes = {k: v for k, v in data.changes().items() if v is not None}
    conn.execute(
        update(organizations)
        .where(organizations.c.id == organization_id)
        .values(**changes, **who.changed(person_id))
    )


@router.get("/organizations", response_model=list[OrganizationRow])
def list_route(conn: db.Conn) -> list[dict]:
    return list_organizations(conn)


@router.get("/organizations/{organization_id}", response_model=OrganizationDetail)
def read_route(organization_id: int, clock: BrowserClock, conn: db.Conn) -> dict:
    organization = get_organization(conn, organization_id)
    organization |= who.who_and_when(conn, organizations, organization_id)
    organization["contacts"] = contact_rules.list_contacts(conn, organization_id=organization_id)
    organization["deals"] = deal_rules.list_deals(
        conn, clock.today(), organization_id=organization_id
    )
    return organization


@router.post("/organizations", response_model=OrganizationRow, status_code=201)
def create_route(data: OrganizationCreate, person: CurrentPerson, conn: db.Conn) -> dict:
    organization_id = create_organization(conn, data, person.id)
    return next(o for o in list_organizations(conn) if o["id"] == organization_id)


@router.patch("/organizations/{organization_id}", response_model=OrganizationRow)
def update_route(
    organization_id: int, data: OrganizationUpdate, person: CurrentPerson, conn: db.Conn
) -> dict:
    update_organization(conn, organization_id, data, person.id)
    return next(o for o in list_organizations(conn) if o["id"] == organization_id)
