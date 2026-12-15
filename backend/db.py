"""Each mode's database, connections, today's date and the live-rows filter."""

import os
import re
import sqlite3
from collections.abc import Generator, Iterator
from contextlib import contextmanager
from datetime import UTC, date, datetime
from functools import cache
from pathlib import Path
from typing import Annotated, Any

from alembic import command
from alembic.config import Config
from fastapi import Depends, Request
from sqlalchemy import Engine, Subquery, Table, create_engine, event, make_url, select, update
from sqlalchemy.engine import URL, Connection
from sqlalchemy.exc import ArgumentError

from backend import settings
from backend.tables import changes

DEFAULT_DB_PATH = Path("data/accountable.db")
ALEMBIC_INI = Path(__file__).parent / "alembic.ini"
CONNECT_SECONDS = 10
POOL_SIZE = 5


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


def local_engine() -> Engine:
    """The SQLite engine for the current database path, creating its folder if needed."""
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    return _engine_for(str(path))


def postgres_url(address: str) -> URL:
    """DATABASE_URL as SQLAlchemy wants it. The address itself is never shown: it has a password."""
    unreadable = settings.SettingsError(
        "DATABASE_URL isn't an address the app can read. Copy Supabase's session pooler address "
        "again, and percent-encode any symbols in the password: @ is %40, # is %23 and / is %2F."
    )
    try:
        url = make_url(address)
    except (ArgumentError, ValueError):
        raise unreadable from None
    # A bare @ or / in the password leaves part of it in the host or the database's name.
    readable = (
        address.count("@") == 1
        and url.drivername in ("postgres", "postgresql")
        and re.fullmatch(r"[\w.-]+", url.host or "")
        and re.fullmatch(r"[\w-]+", url.database or "")
    )
    if not readable:
        raise unreadable
    # Options meant for other tools, such as ?pgbouncer=true, would stop psycopg connecting.
    return url.set(drivername="postgresql+psycopg", query={})


@cache
def _shared_engine_for(address: str) -> Engine:
    return create_engine(
        postgres_url(address),
        pool_pre_ping=True,  # Supabase closes idle connections, so check before using one
        pool_size=POOL_SIZE,
        max_overflow=POOL_SIZE,
        connect_args={
            "sslmode": "require",
            "connect_timeout": CONNECT_SECONDS,
            # Prepared statements fail on Supabase's transaction pooler, if that's the address.
            "prepare_threshold": None,
        },
    )


def shared_engine() -> Engine:
    """The engine for the team's Postgres on Supabase."""
    return _shared_engine_for(settings.shared().database_url)


def get_engine() -> Engine:
    """The engine for the mode the app is in."""
    return local_engine() if settings.is_local() else shared_engine()


@contextmanager
def setting_up(engine: Engine) -> Generator[Connection]:
    """A transaction that undoes new tables too, if setting up the database fails partway.

    Postgres does that by itself. Python's sqlite3 saves each new table at once unless
    autocommit is turned off, which is too strict for everyday use: every read would then
    hold up every save.
    """
    with engine.connect() as conn:
        raw: Any = conn.connection.dbapi_connection
        is_sqlite = engine.dialect.name == "sqlite"
        if is_sqlite:
            raw.autocommit = False
        try:
            with conn.begin():
                yield conn
        finally:
            if is_sqlite:
                raw.autocommit = sqlite3.LEGACY_TRANSACTION_CONTROL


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
