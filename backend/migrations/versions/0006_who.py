"""Add who added, last changed and deleted each record.

It's plain SQL, the same for both databases, because Alembic's own ways fail on SQLite:
`add_column` can't add a link to another table, and batch mode rebuilds the table, which the
records linked to it refuse.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-18 10:00:00

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006"
down_revision: str | Sequence[str] | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

RECORD_TABLES = ("organizations", "contacts", "deals", "activities")
NEW_COLUMNS = (
    *((table, column) for table in RECORD_TABLES for column in ("created_by_id", "updated_by_id")),
    ("deletions", "deleted_by_id"),
)


def upgrade() -> None:
    """Upgrade schema."""
    for table, column in NEW_COLUMNS:
        op.execute(f"ALTER TABLE {table} ADD COLUMN {column} INTEGER REFERENCES people (id)")


def downgrade() -> None:
    """Downgrade schema."""
    for table, column in NEW_COLUMNS:
        op.execute(f"ALTER TABLE {table} DROP COLUMN {column}")
