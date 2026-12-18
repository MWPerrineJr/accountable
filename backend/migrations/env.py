"""Alembic's environment: migrations run in the app's own transaction, or by hand from the
command line, in batch mode for SQLite."""

from alembic import context
from sqlalchemy.engine import Connection

# From the CRM, not `backend.tables`: an area's tables are only known once it's imported.
from backend.crm.tables import metadata
from backend.db import local_engine


def migrate(connection: Connection) -> None:
    # SQLite can't alter most columns in place, so batch mode copies the table instead.
    context.configure(connection=connection, target_metadata=metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


given = context.config.attributes.get("connection")
if given is not None:
    migrate(given)
else:
    # By hand it's always the local database. The shared one migrates when the app starts.
    with local_engine().begin() as connection:
        migrate(connection)
