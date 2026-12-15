"""Database path, engine, connections, today's date and the live-rows filter."""

import os
from collections.abc import Iterator
from datetime import UTC, date, datetime
from functools import cache
from pathlib import Path
from typing import Annotated

from alembic import command
from alembic.config import Config
from fastapi import Depends, Request
from sqlalchemy import Engine, Subquery, Table, create_engine, event, select, update
from sqlalchemy.engine import Connection

from backend.tables import changes

DEFAULT_DB_PATH = Path("data/accountable.db")
ALEMBIC_INI = Path(__file__).parent / "alembic.ini"


def database_path() -> Path:
    """Return the SQLite file path from ACCOUNTABLE_DB_PATH, or the default."""
    return Path(os.environ.get("ACCOUNTABLE_DB_PATH", DEFAULT_DB_PATH))


@cache
def _engine_for(path: str) -> Engine:
    engine = create_engine(f"sqlite:///{path}")

    # SQLite leaves foreign keys off unless each connection asks for them.
    @event.listens_for(engine, "connect")
    def _foreign_keys_on(dbapi_connection, _record) -> None:  # type: ignore[no-untyped-def]
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    return engine


def get_engine() -> Engine:
    """Return the engine for the current database path, creating its folder if needed."""
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    return _engine_for(str(path))


def alembic_config(conn: Connection) -> Config:
    """Alembic's settings, with the connection its migrations run on."""
    config = Config(str(ALEMBIC_INI))
    config.attributes["connection"] = conn
    return config


def run_migrations(conn: Connection, revision: str = "head") -> None:
    """Bring the database's structure up to date, inside the connection's transaction."""
    command.upgrade(alembic_config(conn), revision)


def record_change(conn: Connection) -> None:
    """Add one to the number open pages watch, and make other saves wait for this one.

    The update locks the row until the save ends, so saves take turns: two people dragging
    at once can't scramble a column, and nothing changes between a check and its save.
    """
    conn.execute(update(changes).values(version=changes.c.version + 1))


def connection(request: Request) -> Iterator[Connection]:
    """FastAPI dependency: one connection and transaction per request."""
    with get_engine().begin() as conn:
        if request.method != "GET":
            record_change(conn)
        yield conn


# scope="function" commits before the answer is sent. FastAPI's default commits after it, so the
# refresh that follows a save could still read the old data.
Conn = Annotated[Connection, Depends(connection, scope="function")]


def today() -> date:
    """This computer's date, for the sample data. Requests use the browser's (clock.py)."""
    return date.today()


def utc_now() -> datetime:
    """The current UTC time, without time zone info, as the database stores it."""
    return datetime.now(UTC).replace(tzinfo=None)


def live(table: Table) -> Subquery:
    """The table's rows that aren't soft-deleted, named like the table, to select from."""
    return select(table).where(table.c.deleted_at.is_(None)).subquery(table.name)
