"""Deleting with a preview, the blocked organization delete, restoring and purging (R16–R19)."""

from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import Table, delete, or_, select, update
from sqlalchemy.engine import Connection

from backend import db, who
from backend.auth import CurrentPerson
from backend.crm import activities as activity_rules
from backend.crm.schemas import DeletePreview, DeletionRow, RecordType
from backend.crm.tables import activities, contacts, deals, organizations
from backend.tables import deletions

router = APIRouter()

RETENTION_DAYS = 30
NAMES_SHOWN = 3
LABEL_LENGTH = 80

# Children first, so purging never leaves a row pointing at a removed one.
TABLES: dict[str, Table] = {
    "activity": activities,
    "deal": deals,
    "contact": contacts,
    "organization": organizations,
}
PLURALS = {"contact": "contacts", "deal": "deals", "activity": "activities"}
SINGULARS = {"contact": "contact", "deal": "deal", "activity": "activity"}


def _label(conn: Connection, record_type: str, record_id: int) -> str:
    """The record's name (an activity's description), or 404 if it isn't live."""
    table = TABLES[record_type]
    text_column = table.c.description if record_type == "activity" else table.c.name
    label = conn.execute(
        select(text_column).where(table.c.id == record_id, table.c.deleted_at.is_(None))
    ).scalar()
    if label is None:
        raise HTTPException(404, f"{record_type.capitalize()} not found")
    return label if len(label) <= LABEL_LENGTH else label[: LABEL_LENGTH - 1] + "…"


def collect(conn: Connection, record_type: str, record_id: int) -> dict[str, list[int]]:
    """Every live record a delete takes, by type, the main record included."""
    live_contacts, live_deals, live_activities = (
        db.live(contacts),
        db.live(deals),
        db.live(activities),
    )
    taken: dict[str, list[int]] = {kind: [] for kind in TABLES}
    taken[record_type] = [record_id]
    if record_type == "organization":
        taken["contact"] = list(
            conn.execute(
                select(live_contacts.c.id).where(live_contacts.c.organization_id == record_id)
            ).scalars()
        )
        taken["deal"] = list(
            conn.execute(
                select(live_deals.c.id).where(live_deals.c.organization_id == record_id)
            ).scalars()
        )
    elif record_type == "contact":
        taken["deal"] = list(
            conn.execute(
                select(live_deals.c.id).where(live_deals.c.contact_id == record_id)
            ).scalars()
        )
    if record_type != "activity":
        taken["activity"] = list(
            conn.execute(
                select(live_activities.c.id).where(
                    or_(
                        live_activities.c.contact_id.in_(taken["contact"]),
                        live_activities.c.deal_id.in_(taken["deal"]),
                    )
                )
            ).scalars()
        )
    return taken


def blocked_reason(conn: Connection, organization_id: int, contact_ids: list[int]) -> str | None:
    """Why an organization can't go: one of its contacts is the main contact on a deal elsewhere."""
    live_deals, live_contacts, live_orgs = db.live(deals), db.live(contacts), db.live(organizations)
    rows = conn.execute(
        select(live_contacts.c.name.label("contact"), live_orgs.c.name.label("organization"))
        .select_from(live_deals)
        .join(live_contacts, live_contacts.c.id == live_deals.c.contact_id)
        .join(live_orgs, live_orgs.c.id == live_deals.c.organization_id)
        .where(
            live_deals.c.contact_id.in_(contact_ids),
            live_deals.c.organization_id != organization_id,
        )
        .order_by(live_contacts.c.name, live_orgs.c.name)
    ).all()
    if not rows:
        return None
    contact = rows[0].contact
    theirs = [r for r in rows if r.contact == contact]
    organizations_named = " and ".join(dict.fromkeys(r.organization for r in theirs))
    count = len(theirs)
    deals_word, pronoun = ("deal", "it") if count == 1 else ("deals", "them")
    return (
        f"{contact} is the main contact on {count} {deals_word} at {organizations_named}. "
        f"Give {pronoun} a new main contact first."
    )


def summarize(taken: dict[str, list[int]], record_type: str) -> str:
    """What went with a record, in words, such as "4 contacts, 2 deals and 31 activities"."""
    parts = []
    for kind in ("contact", "deal", "activity"):
        n = len(taken[kind]) - (1 if kind == record_type else 0)
        if n:
            parts.append(f"{n:,} {SINGULARS[kind] if n == 1 else PLURALS[kind]}")
    if not parts:
        return "Nothing else"
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def _first_names(conn: Connection, table: Table, ids: list[int]) -> list[str]:
    return list(
        conn.execute(
            select(table.c.name)
            .where(table.c.id.in_(ids))
            .order_by(table.c.name)
            .limit(NAMES_SHOWN)
        ).scalars()
    )


def preview(conn: Connection, record_type: str, record_id: int) -> dict:
    """What deleting a record would take, for the confirm dialog, or why it's blocked."""
    if record_type == "activity":
        activity_rules.get_editable(conn, record_id)
    label = _label(conn, record_type, record_id)
    taken = collect(conn, record_type, record_id)
    others = {kind: [i for i in ids if kind != record_type] for kind, ids in taken.items()}
    return {
        "record_type": record_type,
        "record_id": record_id,
        "label": label,
        "counts": {kind: len(others[kind]) for kind in ("contact", "deal", "activity")},
        "names": {
            "contact": _first_names(conn, contacts, others["contact"]),
            "deal": _first_names(conn, deals, others["deal"]),
        },
        "blocked": (
            blocked_reason(conn, record_id, taken["contact"])
            if record_type == "organization"
            else None
        ),
    }


def delete_record(
    conn: Connection, record_type: str, record_id: int, now: datetime, person_id: int
) -> int:
    """Soft-delete a record and everything that goes with it, under one deletion. Returns its id."""
    if record_type == "activity":
        activity_rules.get_editable(conn, record_id)
    label = _label(conn, record_type, record_id)
    taken = collect(conn, record_type, record_id)
    if record_type == "organization":
        reason = blocked_reason(conn, record_id, taken["contact"])
        if reason:
            raise HTTPException(409, reason)
    deletion_id = conn.execute(
        deletions.insert()
        .values(
            record_type=record_type,
            record_id=record_id,
            label=label,
            summary=summarize(taken, record_type),
            deleted_at=now,
            deleted_by_id=person_id,
        )
        .returning(deletions.c.id)
    ).scalar_one()
    for kind, ids in taken.items():
        table = TABLES[kind]
        conn.execute(
            update(table)
            .where(table.c.id.in_(ids), table.c.deleted_at.is_(None))
            .values(deleted_at=now, deletion_id=deletion_id)
        )
    return deletion_id


def _records_of(conn: Connection, deletion_id: int) -> dict[str, Sequence[Any]]:
    """Every record a deletion took, by type."""
    return {
        kind: conn.execute(select(table).where(table.c.deletion_id == deletion_id)).all()
        for kind, table in TABLES.items()
    }


def _missing_parent(
    conn: Connection, table: Table, parent_id: int | None, restoring: set[int]
) -> str | None:
    """The parent's name if it's deleted and isn't coming back with this restore."""
    if parent_id is None or parent_id in restoring:
        return None
    text_column = table.c.description if table is activities else table.c.name
    row = conn.execute(
        select(text_column.label("name"), table.c.deleted_at).where(table.c.id == parent_id)
    ).one()
    return row.name if row.deleted_at is not None else None


def restore_blocked(conn: Connection, records: dict[str, Sequence[Any]]) -> str | None:
    """Why a restore is refused: a parent of what it brings back was deleted since (Concern 5)."""
    restoring = {kind: {r.id for r in rows} for kind, rows in records.items()}
    links = [
        ("contact", "organization_id", organizations, "organization"),
        ("deal", "organization_id", organizations, "organization"),
        ("deal", "contact_id", contacts, "contact"),
        ("activity", "contact_id", contacts, "contact"),
        ("activity", "deal_id", deals, "deal"),
    ]
    for kind, column, parent_table, parent_kind in links:
        for row in records[kind]:
            name = _missing_parent(conn, parent_table, getattr(row, column), restoring[parent_kind])
            if name:
                return f"Restore {name} first"
    return None


def put_deals_back(conn: Connection, restored_deals: Sequence[Any]) -> None:
    """Put restored deals back at their old places in their columns."""
    for stage in {d.stage for d in restored_deals}:
        coming_back = sorted(
            (d for d in restored_deals if d.stage == stage), key=lambda d: d.position
        )
        back_ids = {d.id for d in coming_back}
        live_deals = db.live(deals)
        order = [
            i
            for i in conn.execute(
                select(live_deals.c.id)
                .where(live_deals.c.stage == stage)
                .order_by(live_deals.c.position, live_deals.c.id)
            ).scalars()
            if i not in back_ids
        ]
        for deal in coming_back:
            order.insert(min(deal.position, len(order)), deal.id)
        for position, deal_id in enumerate(order):
            conn.execute(update(deals).where(deals.c.id == deal_id).values(position=position))


def restore(conn: Connection, deletion_id: int) -> None:
    """Bring back everything a deletion took, with its links and board places."""
    if conn.execute(select(deletions.c.id).where(deletions.c.id == deletion_id)).first() is None:
        raise HTTPException(404, "That delete is no longer available.")
    records = _records_of(conn, deletion_id)
    reason = restore_blocked(conn, records)
    if reason:
        raise HTTPException(409, reason)
    for table in TABLES.values():
        conn.execute(
            update(table)
            .where(table.c.deletion_id == deletion_id)
            .values(deleted_at=None, deletion_id=None)
        )
    put_deals_back(conn, records["deal"])
    conn.execute(delete(deletions).where(deletions.c.id == deletion_id))


def purge(conn: Connection, now: datetime) -> None:
    """Remove for good every delete older than 30 days."""
    expired = select(deletions.c.id).where(
        deletions.c.deleted_at < now - timedelta(days=RETENTION_DAYS)
    )
    expired_ids = list(conn.execute(expired).scalars())
    if not expired_ids:
        return
    for table in TABLES.values():
        conn.execute(delete(table).where(table.c.deletion_id.in_(expired_ids)))
    conn.execute(delete(deletions).where(deletions.c.id.in_(expired_ids)))


def list_deletions(conn: Connection, now: datetime) -> list[dict]:
    """Deletes from the last 30 days, newest first, with the days each has left.

    Each also says whether its restore would be refused, so the page can say so up front.
    """
    rows = conn.execute(
        select(deletions, who.name_of(deletions.c.deleted_by_id).label("deleted_by")).order_by(
            deletions.c.deleted_at.desc(), deletions.c.id.desc()
        )
    )
    return [
        {
            **row._mapping,
            "days_left": max(0, RETENTION_DAYS - (now - row.deleted_at).days),
            "blocked": restore_blocked(conn, _records_of(conn, row.id)),
        }
        for row in rows
    ]


def _deletion_row(conn: Connection, deletion_id: int, now: datetime) -> dict:
    return next(d for d in list_deletions(conn, now) if d["id"] == deletion_id)


@router.get("/deletions/preview/{record_type}/{record_id}", response_model=DeletePreview)
def preview_route(record_type: RecordType, record_id: int, conn: db.Conn) -> dict:
    return preview(conn, record_type, record_id)


@router.get("/deletions", response_model=list[DeletionRow])
def list_route(conn: db.Conn) -> list[dict]:
    now = db.utc_now()
    purge(conn, now)
    return list_deletions(conn, now)


@router.post("/deletions/{deletion_id}/restore", status_code=204)
def restore_route(deletion_id: int, conn: db.Conn) -> None:
    restore(conn, deletion_id)


def _delete_route(record_type: str):  # type: ignore[no-untyped-def]
    def route(record_id: int, person: CurrentPerson, conn: db.Conn) -> dict:
        now = db.utc_now()
        return _deletion_row(conn, delete_record(conn, record_type, record_id, now, person.id), now)

    return route


for _type, _path in (
    ("organization", "organizations"),
    ("contact", "contacts"),
    ("deal", "deals"),
    ("activity", "activities"),
):
    router.add_api_route(
        f"/{_path}/{{record_id}}",
        _delete_route(_type),
        methods=["DELETE"],
        response_model=DeletionRow,
    )
