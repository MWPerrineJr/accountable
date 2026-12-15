"""Refusing a save made over someone else's change (R31, Concern 12)."""

from datetime import datetime

from fastapi import HTTPException


def check_unchanged(seen: datetime | None, current: datetime, record: str) -> None:
    """Refuse the save if the record changed after the form that's saving was opened.

    Parameters
    ----------
    seen
        The record's `updated_at` when the form opened. `None`, such as from a ticked
        follow-up, skips the check.
    current
        Its `updated_at` now, read inside the saving transaction. Saves take turns (see
        `db.record_change`), so it can't change before this one lands.
    record
        What it is, for the message, such as "deal".
    """
    if seen is not None and seen != current:
        raise HTTPException(
            409,
            f"Someone else changed this {record} while you had it open. "
            "Copy anything you need, then close this and open it again.",
        )
