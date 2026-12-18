"""Activities: log, edit and mark done, timelines, and stage-change entries."""

from datetime import datetime
from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import Select, func, or_, select, update
from sqlalchemy.engine import Connection

from backend import db, who
from backend.auth import CurrentPerson
from backend.clock import BrowserClock, Clock
from backend.crm import stages
from backend.crm.schemas import ActivityCreate, ActivityRow, ActivityUpdate
from backend.crm.tables import activities, contacts, deals, organizations
from backend.edits import check_unchanged
from backend.schemas import FieldErrors

router = APIRouter()


def occurred_at_utc(moment: datetime, clock: Clock) -> datetime:
    """When an activity happened, as the database stores it."""
    try:
        return clock.to_utc(moment)
    except OverflowError:  # the first or last day a date can hold, in a zone that leaves it
        raise FieldErrors({"occurred_at": "Check the date."}) from None


def select_activity_rows() -> Select:
    """Live activities with the names of their contact, deal and organization."""
    live_activities = db.live(activities)
    live_contacts, live_deals, live_orgs = db.live(contacts), db.live(deals), db.live(organizations)
    return (
        select(
            live_activities.c.id,
            live_activities.c.type,
            live_activities.c.description,
            live_activities.c.occurred_at,
            live_activities.c.follow_up_date,
            live_activities.c.done,
            live_activities.c.contact_id,
            live_contacts.c.name.label("contact_name"),
            live_activities.c.deal_id,
            live_deals.c.name.label("deal_name"),
            live_orgs.c.name.label("organization_name"),
            live_activities.c.from_stage,
            live_activities.c.to_stage,
            live_activities.c.updated_at,
            who.name_of(live_activities.c.created_by_id).label("created_by"),
        )
        .select_from(live_activities)
        .outerjoin(live_contacts, live_contacts.c.id == live_activities.c.contact_id)
        .outerjoin(live_deals, live_deals.c.id == live_activities.c.deal_id)
        .outerjoin(
            live_orgs,
            live_orgs.c.id
            == func.coalesce(live_deals.c.organization_id, live_contacts.c.organization_id),
        )
    )


def newest_first(query: Select) -> Select:
    """Order activity rows newest first."""
    columns = query.selected_columns
    return query.order_by(columns.occurred_at.desc(), columns.id.desc())


def timeline(
    conn: Connection, contact_id: int | None = None, deal_ids: list[int] | None = None
) -> list[dict]:
    """A contact's or deals' activities, newest first.

    A contact's timeline also has the activities on deals where they're the main contact.
    """
    query = select_activity_rows()
    columns = query.selected_columns
    if contact_id is not None:
        live_deals = db.live(deals)
        their_deals = select(live_deals.c.id).where(live_deals.c.contact_id == contact_id)
        query = query.where(
            or_(
                columns.contact_id == contact_id, columns.deal_id.in_(their_deals.scalar_subquery())
            )
        )
    else:
        query = query.where(columns.deal_id.in_(deal_ids or []))
    return [dict(row._mapping) for row in conn.execute(newest_first(query))]


def get_activity(conn: Connection, activity_id: int) -> dict:
    """One live activity's row, or 404."""
    query = select_activity_rows()
    row = conn.execute(query.where(query.selected_columns.id == activity_id)).first()
    if row is None:
        raise HTTPException(404, "Activity not found")
    return dict(row._mapping)


def add_stage_change(
    conn: Connection, deal_id: int, from_stage: str, to_stage: str, person_id: int
) -> None:
    """Add the entry a stage change leaves on its deal's timeline."""
    stamps = who.added(person_id)
    conn.execute(
        activities.insert().values(
            deal_id=deal_id,
            type="stage_change",
            description=f"Moved from {stages.LABELS[from_stage]} to {stages.LABELS[to_stage]}",
            occurred_at=stamps["created_at"],
            done=False,
            from_stage=from_stage,
            to_stage=to_stage,
            **stamps,
        )
    )


def _check_record(conn: Connection, table: Any, record_id: int, field: str) -> None:
    live_table = db.live(table)
    if conn.execute(select(live_table.c.id).where(live_table.c.id == record_id)).first() is None:
        raise FieldErrors({field: "That record doesn't exist."})


def create_activity(conn: Connection, data: ActivityCreate, clock: Clock, person_id: int) -> int:
    """Log an activity on a contact or a deal and return its id."""
    if data.contact_id is not None:
        _check_record(conn, contacts, data.contact_id, "contact_id")
    if data.deal_id is not None:
        _check_record(conn, deals, data.deal_id, "deal_id")
    stamps = who.added(person_id)
    values = data.model_dump()
    values["occurred_at"] = (
        occurred_at_utc(data.occurred_at, clock) if data.occurred_at else stamps["created_at"]
    )
    return conn.execute(
        activities.insert().values(**values, **stamps).returning(activities.c.id)
    ).scalar_one()


def get_editable(conn: Connection, activity_id: int) -> Any:
    """An activity that can be changed by hand: its type and when it was last updated.

    Stage-change entries are a record of what happened, so they're refused.
    """
    row = conn.execute(
        select(activities.c.type, activities.c.updated_at).where(
            activities.c.id == activity_id, activities.c.deleted_at.is_(None)
        )
    ).first()
    if row is None:
        raise HTTPException(404, "Activity not found")
    if row.type == "stage_change":
        raise HTTPException(409, "Stage changes can't be edited or deleted.")
    return row


def update_activity(
    conn: Connection, activity_id: int, data: ActivityUpdate, clock: Clock, person_id: int
) -> None:
    """Edit an activity or mark its follow-up done."""
    current = get_editable(conn, activity_id)
    check_unchanged(data.seen_updated_at, current.updated_at, "activity")
    changes = data.changes()
    for field in ("type", "description", "occurred_at", "done"):
        if field in changes and changes[field] is None:
            raise FieldErrors({field: "Required."})
    if "occurred_at" in changes:
        changes["occurred_at"] = occurred_at_utc(changes["occurred_at"], clock)
    conn.execute(
        update(activities)
        .where(activities.c.id == activity_id)
        .values(**changes, **who.changed(person_id))
    )


@router.post("/activities", response_model=ActivityRow, status_code=201)
def create_route(
    data: ActivityCreate, clock: BrowserClock, person: CurrentPerson, conn: db.Conn
) -> dict:
    return get_activity(conn, create_activity(conn, data, clock, person.id))


@router.patch("/activities/{activity_id}", response_model=ActivityRow)
def update_route(
    activity_id: int,
    data: ActivityUpdate,
    clock: BrowserClock,
    person: CurrentPerson,
    conn: db.Conn,
) -> dict:
    update_activity(conn, activity_id, data, clock, person.id)
    return get_activity(conn, activity_id)
