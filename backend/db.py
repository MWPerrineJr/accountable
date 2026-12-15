"""Database path, engine, connections, today's date and the live-rows filter."""

import os
from collections.abc import Iterator
from datetime import UTC, date, datetime
from functools import cache
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, Subquery, Table, create_engine, event, select
from sqlalchemy.engine import Connection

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


def connection() -> Iterator[Connection]:
    """FastAPI dependency: one connection and transaction per request."""
    with get_engine().begin() as conn:
        yield conn


def today() -> date:
    """This computer's date, for the sample data. Requests use the browser's (clock.py)."""
    return date.today()


def utc_now() -> datetime:
    """The current UTC time, without time zone info, as the database stores it."""
    return datetime.now(UTC).replace(tzinfo=None)


def live(table: Table) -> Subquery:
    """The table's rows that aren't soft-deleted, named like the table, to select from."""
    return select(table).where(table.c.deleted_at.is_(None)).subquery(table.name)
