"""Turn on row-level security for every table, on Postgres.

With no policies, that shuts out Supabase's public data API, which anyone holding the
publishable key can call. The app connects as the tables' owner, so it isn't affected.

A migration that adds a table must do the same and name it in its own SECURED_TABLES.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-15 10:00:00

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004"
down_revision: str | Sequence[str] | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SECURED_TABLES = (
    "organizations",
    "contacts",
    "deals",
    "activities",
    "deletions",
    "changes",
    "alembic_version",
)


def set_row_level_security(state: str) -> None:
    """ENABLE or DISABLE it. SQLAlchemy has no function for this, so it's plain SQL."""
    if op.get_bind().dialect.name != "postgresql":
        return  # SQLite has no such thing, and nothing but the app can reach it
    for table in SECURED_TABLES:
        op.execute(f"ALTER TABLE {table} {state} ROW LEVEL SECURITY")


def upgrade() -> None:
    """Upgrade schema."""
    set_row_level_security("ENABLE")


def downgrade() -> None:
    """Downgrade schema."""
    set_row_level_security("DISABLE")
