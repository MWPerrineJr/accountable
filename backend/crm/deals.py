"""Deals: list, read, create, update and move, with R3's stage rules."""

from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import Select, select, update
from sqlalchemy.engine import Connection

from backend import db, who
from backend.auth import CurrentPerson
from backend.clock import BrowserClock
from backend.crm import activities as activity_rules
from backend.crm import stages
from backend.crm.schemas import DealCreate, DealDetail, DealMove, DealRow, DealUpdate
from backend.crm.tables import contacts, deals, organizations
from backend.edits import check_unchanged
from backend.schemas import FieldErrors

router = APIRouter()

BOARD_DAYS_CLOSED = 90
DEFAULT_CLOSE_DAYS = 30


def select_deal_rows() -> Select:
    """Live deals with their organization's and main contact's names."""
    live_deals, live_orgs, live_contacts = db.live(deals), db.live(organizations), db.live(contacts)
    return (
        select(
            live_deals,
            live_orgs.c.name.label("organization_name"),
            live_contacts.c.name.label("contact_name"),
        )
        .select_from(live_deals)
        .join(live_orgs, live_orgs.c.id == live_deals.c.organization_id)
        .join(live_contacts, live_contacts.c.id == live_deals.c.contact_id)
    )


def tcv(value_usd: int, term_months: int) -> int:
    """Total contract value: ACV × term ÷ 12, to the nearest dollar."""
    return round(value_usd * term_months / 12)


def is_late(stage: str, close_date: date, today: date) -> bool:
    """A deal is late when it's still open and its close date is before today."""
    return stages.is_open(stage) and close_date < today


def is_on_board(stage: str, close_date: date, today: date) -> bool:
    """Open deals are on the board; Won and Lost only when closed in the last 90 days."""
    return stages.is_open(stage) or close_date >= today - timedelta(days=BOARD_DAYS_CLOSED)


def to_deal_row(row: Any, today: date) -> dict:
    """Turn a row from select_deal_rows into a DealRow's fields."""
    return {
        **row._mapping,
        "tcv": tcv(row.value_usd, row.term_months),
        "late": is_late(row.stage, row.close_date, today),
        "on_board": is_on_board(row.stage, row.close_date, today),
    }


def list_deals(conn: Connection, today: date, **equal_to: Any) -> list[dict]:
    """Deal rows whose columns equal the given values, by stage then place in the column."""
    query = select_deal_rows()
    columns = query.selected_columns
    query = query.where(*(columns[name] == value for name, value in equal_to.items()))
    query = query.order_by(columns.stage, columns.position, columns.id)
    return [to_deal_row(row, today) for row in conn.execute(query)]


def get_deal(conn: Connection, deal_id: int, today: date) -> dict:
    """One live deal's row, or 404."""
    query = select_deal_rows()
    row = conn.execute(query.where(query.selected_columns.id == deal_id)).first()
    if row is None:
        raise HTTPException(404, "Deal not found")
    return to_deal_row(row, today)


def check_links(conn: Connection, organization_id: int, contact_id: int) -> None:
    """The organization and main contact must exist, and the contact must work there."""
    live_orgs = db.live(organizations)
    org_exists = conn.execute(
        select(live_orgs.c.id).where(live_orgs.c.id == organization_id)
    ).first()
    if org_exists is None:
        raise FieldErrors({"organization_id": "Choose an organization."})
    live_contacts = db.live(contacts)
    contact = conn.execute(
        select(live_contacts.c.organization_id).where(live_contacts.c.id == contact_id)
    ).first()
    if contact is None:
        raise FieldErrors({"contact_id": "Choose a main contact."})
    if contact.organization_id != organization_id:
        raise FieldErrors({"contact_id": "The main contact must work at the deal's organization."})


def place_in_column(conn: Connection, deal_id: int, stage: str, index: int, today: date) -> None:
    """Put a deal at an index in its column and renumber the column from 0.

    The index counts only the deals the board shows, so closed deals hidden from the
    board keep their order after the shown ones.
    """
    live_deals = db.live(deals)
    column = conn.execute(
        select(live_deals.c.id, live_deals.c.stage, live_deals.c.close_date, live_deals.c.position)
        .where(live_deals.c.stage == stage, live_deals.c.id != deal_id)
        .order_by(live_deals.c.position, live_deals.c.id)
    ).all()
    shown = [r.id for r in column if is_on_board(r.stage, r.close_date, today)]
    hidden = [r.id for r in column if not is_on_board(r.stage, r.close_date, today)]
    shown.insert(min(index, len(shown)), deal_id)
    old_positions = {r.id: r.position for r in column}
    for position, row_id in enumerate(shown + hidden):
        if old_positions.get(row_id) != position:
            conn.execute(update(deals).where(deals.c.id == row_id).values(position=position))


def renumber_column(conn: Connection, stage: str) -> None:
    """Close the gaps in a column's positions, keeping its order."""
    live_deals = db.live(deals)
    ids = conn.execute(
        select(live_deals.c.id)
        .where(live_deals.c.stage == stage)
        .order_by(live_deals.c.position, live_deals.c.id)
    ).scalars()
    for position, row_id in enumerate(ids):
        conn.execute(update(deals).where(deals.c.id == row_id).values(position=position))


def stage_change_values(
    current: Any, new_stage: str, today: date, probability: int | None = None
) -> dict:
    """R3's rules for a stage change: what the deal's fields become.

    The probability goes back to the new stage's default, unless the same edit set a new
    probability by hand. Won or Lost with a future close date closes today, and the
    furthest stage only goes up.
    """
    hand_set = probability is not None and probability != current.probability
    values = {
        "stage": new_stage,
        "probability": probability if hand_set else stages.default_probability(new_stage),
        "furthest_stage": stages.furthest_stage_after(current.furthest_stage, new_stage),
    }
    if new_stage in stages.CLOSED_STAGES and current.close_date > today:
        values["close_date"] = today
    return values


def change_stage(
    conn: Connection,
    deal_id: int,
    new_stage: str,
    today: date,
    person_id: int,
    probability: int | None = None,
) -> None:
    """Apply a stage change to a deal and add its stage-change entry."""
    current = conn.execute(select(deals).where(deals.c.id == deal_id)).one()
    values = stage_change_values(current, new_stage, today, probability)
    conn.execute(
        update(deals).where(deals.c.id == deal_id).values(**values, **who.changed(person_id))
    )
    activity_rules.add_stage_change(conn, deal_id, current.stage, new_stage, person_id)


def create_deal(conn: Connection, data: DealCreate, today: date, person_id: int) -> int:
    """Add a deal at the top of its column and return its id."""
    check_links(conn, data.organization_id, data.contact_id)
    close_date = data.close_date or today + timedelta(days=DEFAULT_CLOSE_DAYS)
    if data.stage in stages.CLOSED_STAGES and close_date > today:
        close_date = today
    deal_id = conn.execute(
        deals.insert()
        .values(
            **data.model_dump(exclude={"probability", "close_date"}),
            probability=(
                stages.default_probability(data.stage)
                if data.probability is None
                else data.probability
            ),
            close_date=close_date,
            furthest_stage=stages.initial_furthest_stage(data.stage),
            position=0,
            **who.added(person_id),
        )
        .returning(deals.c.id)
    ).scalar_one()
    place_in_column(conn, deal_id, data.stage, 0, today)
    return deal_id


def update_deal(
    conn: Connection, deal_id: int, data: DealUpdate, today: date, person_id: int
) -> None:
    """Change a deal's fields. A stage change follows R3 and puts the deal at the top."""
    current = conn.execute(
        select(deals).where(deals.c.id == deal_id, deals.c.deleted_at.is_(None))
    ).first()
    if current is None:
        raise HTTPException(404, "Deal not found")
    check_unchanged(data.seen_updated_at, current.updated_at, "deal")
    changes = data.changes()
    for field in ("name", "organization_id", "contact_id", "stage", "value_usd", "term_months"):
        if field in changes and changes[field] is None:
            raise FieldErrors({field: "Required."})
    organization_id = changes.get("organization_id", current.organization_id)
    contact_id = changes.get("contact_id", current.contact_id)
    if "organization_id" in changes or "contact_id" in changes:
        check_links(conn, organization_id, contact_id)
    new_stage = changes.pop("stage", current.stage)
    probability = changes.pop("probability", None)
    if probability is not None and new_stage == current.stage:
        changes["probability"] = probability
    conn.execute(
        update(deals).where(deals.c.id == deal_id).values(**changes, **who.changed(person_id))
    )
    if new_stage != current.stage:
        change_stage(conn, deal_id, new_stage, today, person_id, probability)
        place_in_column(conn, deal_id, new_stage, 0, today)
        renumber_column(conn, current.stage)


def move_deal(conn: Connection, deal_id: int, move: DealMove, today: date, person_id: int) -> None:
    """Move a deal to a place in a column, changing its stage if the column is new."""
    current = conn.execute(
        select(deals).where(deals.c.id == deal_id, deals.c.deleted_at.is_(None))
    ).first()
    if current is None:
        raise HTTPException(404, "Deal not found")
    if move.stage != current.stage:
        change_stage(conn, deal_id, move.stage, today, person_id)
    place_in_column(conn, deal_id, move.stage, move.index, today)
    if move.stage != current.stage:
        renumber_column(conn, current.stage)


@router.get("/deals", response_model=list[DealRow])
def list_route(clock: BrowserClock, conn: db.Conn) -> list[dict]:
    return list_deals(conn, clock.today())


@router.get("/deals/{deal_id}", response_model=DealDetail)
def read_route(deal_id: int, clock: BrowserClock, conn: db.Conn) -> dict:
    deal = get_deal(conn, deal_id, clock.today()) | who.who_and_when(conn, deals, deal_id)
    deal["timeline"] = activity_rules.timeline(conn, deal_ids=[deal_id])
    return deal


@router.post("/deals", response_model=DealRow, status_code=201)
def create_route(
    data: DealCreate, clock: BrowserClock, person: CurrentPerson, conn: db.Conn
) -> dict:
    today = clock.today()
    return get_deal(conn, create_deal(conn, data, today, person.id), today)


@router.patch("/deals/{deal_id}", response_model=DealRow)
def update_route(
    deal_id: int, data: DealUpdate, clock: BrowserClock, person: CurrentPerson, conn: db.Conn
) -> dict:
    today = clock.today()
    update_deal(conn, deal_id, data, today, person.id)
    return get_deal(conn, deal_id, today)


@router.post("/deals/{deal_id}/move", response_model=DealRow)
def move_route(
    deal_id: int, move: DealMove, clock: BrowserClock, person: CurrentPerson, conn: db.Conn
) -> dict:
    today = clock.today()
    move_deal(conn, deal_id, move, today, person.id)
    return get_deal(conn, deal_id, today)
