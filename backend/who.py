"""Who added and last changed a record (R37): the stamps each save makes, and their names."""

from typing import Any

from sqlalchemy import ColumnElement, ScalarSelect, Table, func, select
from sqlalchemy.engine import Connection

from backend import db
from backend.tables import people


def added(person_id: int) -> dict[str, Any]:
    """The `bookkeeping_columns` of a new record: it was added and last changed at one moment."""
    now = db.utc_now()
    return {
        "created_at": now,
        "updated_at": now,
        "created_by_id": person_id,
        "updated_by_id": person_id,
    }


def changed(person_id: int) -> dict[str, Any]:
    """The `bookkeeping_columns` a change sets."""
    return {"updated_at": db.utc_now(), "updated_by_id": person_id}


def name_of(person_id: ColumnElement[int | None]) -> ScalarSelect[str | None]:
    """The name of the person a column points at, or their email until they have one.

    Removed people keep their row, so they still have a name here.
    """
    name = func.coalesce(func.nullif(people.c.name, ""), people.c.email)
    return select(name).where(people.c.id == person_id).scalar_subquery()


def who_and_when(conn: Connection, table: Table, record_id: int) -> dict[str, Any]:
    """Who added and last changed a record, and when, for its page (`schemas.WhoAndWhen`)."""
    query = select(
        table.c.created_at,
        name_of(table.c.created_by_id).label("created_by"),
        table.c.updated_at,
        name_of(table.c.updated_by_id).label("updated_by"),
    )
    return dict(conn.execute(query.where(table.c.id == record_id)).one()._mapping)
