"""Today and stored times in the time zone of the person looking (Concern 11)."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, tzinfo
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import Depends, Header

from backend import db


@dataclass(frozen=True)
class Clock:
    """Dates and times in one time zone. `None` is this computer's own."""

    zone: tzinfo | None

    def today(self) -> date:
        """The date it is now in the zone."""
        return db.utc_now().replace(tzinfo=UTC).astimezone(self.zone).date()

    def to_utc(self, moment: datetime) -> datetime:
        """A time as the UTC time, without time zone info, that the database stores.

        A time without time zone info is in the clock's zone.
        """
        if moment.tzinfo is None and self.zone is not None:
            moment = moment.replace(tzinfo=self.zone)
        return moment.astimezone(UTC).replace(tzinfo=None)

    def midnight_utc(self, day: date) -> datetime:
        """The stored UTC time of the midnight that starts a day in the zone."""
        return self.to_utc(datetime.combine(day, time.min))


def browser_clock(x_time_zone: Annotated[str | None, Header()] = None) -> Clock:
    """FastAPI dependency: the browser's clock, or the server's if its zone can't be used."""
    if not x_time_zone:
        return Clock(None)
    try:
        return Clock(ZoneInfo(x_time_zone))
    except (KeyError, ValueError, OSError):  # unknown, not a safe name, or not a zone's file
        return Clock(None)


BrowserClock = Annotated[Clock, Depends(browser_clock)]
