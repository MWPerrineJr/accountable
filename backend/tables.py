"""The tables and their indexes, in SQLAlchemy Core."""

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    Text,
)

metadata = MetaData()


def _bookkeeping_columns() -> list[Column]:
    """Columns every record table has: timestamps and the soft-delete stamp."""
    return [
        Column("created_at", DateTime, nullable=False),
        Column("updated_at", DateTime, nullable=False),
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
)

organizations = Table(
    "organizations",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(200), nullable=False),
    Column("website", String(200), nullable=False, default=""),
    Column("industry", String(100), nullable=False, default=""),
    Column("notes", Text, nullable=False, default=""),
    *_bookkeeping_columns(),
)

contacts = Table(
    "contacts",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("organization_id", Integer, ForeignKey("organizations.id"), nullable=False, index=True),
    Column("name", String(200), nullable=False),
    Column("email", String(200), nullable=False, default=""),
    Column("phone", String(50), nullable=False, default=""),
    Column("job_title", String(200), nullable=False, default=""),
    Column("status", String(20), nullable=False, default="lead"),
    *_bookkeeping_columns(),
)

deals = Table(
    "deals",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("organization_id", Integer, ForeignKey("organizations.id"), nullable=False, index=True),
    Column("contact_id", Integer, ForeignKey("contacts.id"), nullable=False, index=True),
    Column("name", String(200), nullable=False),
    Column("stage", String(20), nullable=False),
    Column("furthest_stage", String(20), nullable=False),
    Column("value_usd", Integer, nullable=False),
    Column("term_months", Integer, nullable=False, default=12),
    Column("probability", Integer, nullable=False),
    Column("close_date", Date, nullable=False, index=True),
    Column("position", Integer, nullable=False, default=0),
    *_bookkeeping_columns(),
    Index("ix_deals_stage_position", "stage", "position"),
    Index("ix_deals_created_at", "created_at"),
)

activities = Table(
    "activities",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("contact_id", Integer, ForeignKey("contacts.id"), index=True),
    Column("deal_id", Integer, ForeignKey("deals.id"), index=True),
    Column("type", String(20), nullable=False),
    Column("description", Text, nullable=False),
    Column("occurred_at", DateTime, nullable=False, index=True),
    Column("follow_up_date", Date),
    Column("done", Boolean, nullable=False, default=False),
    Column("from_stage", String(20)),
    Column("to_stage", String(20)),
    *_bookkeeping_columns(),
    Index("ix_activities_follow_up", "follow_up_date", "done"),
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
