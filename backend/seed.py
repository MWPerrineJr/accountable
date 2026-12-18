"""Reset the database to the sample data: `python -m backend.seed [--size sample|year] [--yes]`."""

import argparse
import logging
from datetime import date

from sqlalchemy.engine import Connection

from backend import db
from backend.crm import sample_data

logger = logging.getLogger(__name__)


def fill(conn: Connection, size_name: str, today: date) -> None:
    """Empty the database and fill it with each area's sample data of the given size."""
    db.record_change(conn)
    sample_data.fill(conn, size_name, today)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Reset the database to the sample data.")
    parser.add_argument("--size", choices=sorted(sample_data.SIZES), default="sample")
    parser.add_argument("--yes", action="store_true", help="Don't ask first.")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("alembic").setLevel(logging.WARNING)

    path = db.database_path()
    if not args.yes:
        answer = input(
            f"This replaces everything in {path} with the sample data. Type yes to go on: "
        )
        if answer.strip().lower() != "yes":
            logger.info("Nothing changed.")
            return

    # Always the local database, even when the shared one's settings are there (Concern 14).
    with db.setting_up(db.local_engine()) as conn:
        db.run_migrations(conn)
        fill(conn, args.size, db.today())
    logger.info("Filled %s with the %s data.", path, args.size)


if __name__ == "__main__":
    main()
