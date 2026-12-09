"""Alembic's environment: migrations run against the app's engine, in batch mode for SQLite."""

from alembic import context

from backend.db import get_engine
from backend.tables import metadata

# SQLite can't alter most columns in place, so batch mode copies the table instead.
with get_engine().connect() as connection:
    context.configure(connection=connection, target_metadata=metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()
