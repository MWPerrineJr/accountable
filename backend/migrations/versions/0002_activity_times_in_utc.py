"""Store activity times in UTC, not this computer's local time.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-15 08:00:00

"""

from collections.abc import Callable, Sequence
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

activities = sa.table(
    "activities", sa.column("id", sa.Integer), sa.column("occurred_at", sa.DateTime)
)


def local_to_utc(moment: datetime) -> datetime:
    return moment.astimezone(UTC).replace(tzinfo=None)


def utc_to_local(moment: datetime) -> datetime:
    return moment.replace(tzinfo=UTC).astimezone().replace(tzinfo=None)


def convert(change: Callable[[datetime], datetime]) -> None:
    """Change every activity's time. In Python, as SQLite knows no time zones."""
    conn = op.get_bind()
    rows = conn.execute(sa.select(activities.c.id, activities.c.occurred_at)).all()
    if rows:
        conn.execute(
            sa.update(activities)
            .where(activities.c.id == sa.bindparam("row_id"))
            .values(occurred_at=sa.bindparam("moment")),
            [{"row_id": row.id, "moment": change(row.occurred_at)} for row in rows],
        )


def upgrade() -> None:
    """Upgrade schema."""
    convert(local_to_utc)


def downgrade() -> None:
    """Downgrade schema."""
    convert(utc_to_local)
