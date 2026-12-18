"""The tables every area shares, and the columns each record table has, in SQLAlchemy Core."""

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Table,
)

metadata = MetaData()


def bookkeeping_columns() -> list[Column]:
    """Columns every record table has: when and by whom (who.py), and the soft-delete stamp."""
    return [
        Column("created_at", DateTime, nullable=False),
        Column("updated_at", DateTime, nullable=False),
        # Empty when it isn't known who it was: a record from before this was kept.
        Column("created_by_id", Integer, ForeignKey("people.id")),
        Column("updated_by_id", Integer, ForeignKey("people.id")),
        Column("deleted_at", DateTime, index=True),
        Column("deletion_id", Integer, ForeignKey("deletions.id"), index=True),
    ]


deletions = Table(
    "deletions",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("record_type", String(20), nullable=False),
    Column("record_id", Integer, nullable=False),
    Column("label", String(200), nullable=False),
    Column("summary", String(200), nullable=False),
    Column("deleted_at", DateTime, nullable=False, index=True),
    Column("deleted_by_id", Integer, ForeignKey("people.id")),
)

# One row, whose number goes up with every save, so open pages know when to reload.
changes = Table(
    "changes",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("version", Integer, nullable=False),
)

# Everyone who has signed in or been added. A removed person keeps their row, so a token they
# still hold finds it and is refused.
people = Table(
    "people",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("auth_id", String(64), nullable=False, unique=True),  # Supabase's id for the sign-in
    Column("name", String(200), nullable=False, default=""),
    Column("email", String(320), nullable=False),  # the longest an email can be
    Column("role", String(20), nullable=False),
    Column("must_change_password", Boolean, nullable=False),
    Column("wrong_passwords", Integer, nullable=False, default=0),  # in a row
    Column("signed_out_at", DateTime),  # a token from before this is refused
    Column("kept_session", String(64)),  # but not one from this session
    Column("removed_at", DateTime),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)
