"""The dashboard (R14) and the sales funnel (R15), worked out in SQL."""

from datetime import UTC, date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Select, and_, case, func, select
from sqlalchemy.engine import Connection

from backend import activities as activity_rules
from backend import db, stages
from backend.schemas import Dashboard, Funnel
from backend.tables import deals

router = APIRouter()

MONTHS_SHOWN = 12
WIN_RATE_DAYS = 90
UPCOMING_DAYS = 14
RECENT_COUNT = 10


def percent(part: int, whole: int) -> int:
    """A whole-number percentage, halves rounded up (Python's round() sends 62.5 to 62)."""
    return (200 * part + whole) // (2 * whole)


def month_start(day: date, months_back: int = 0) -> date:
    """The first day of the month a number of months before the day's month."""
    index = day.year * 12 + day.month - 1 - months_back
    return date(index // 12, index % 12 + 1, 1)


def expected(value_column, probability_column):  # type: ignore[no-untyped-def]
    """ACV × probability, in whole dollars, summed by SQL."""
    return func.coalesce(func.sum(value_column * probability_column), 0) / 100.0


def won_by_month(conn: Connection, today: date) -> list[dict]:
    """Revenue and deals won in each of the last 12 months, the current month flagged."""
    live_deals = db.live(deals)
    first = month_start(today, MONTHS_SHOWN - 1)
    rows = conn.execute(
        select(live_deals.c.close_date, live_deals.c.value_usd).where(
            live_deals.c.stage == "won", live_deals.c.close_date >= first
        )
    ).all()
    months = [month_start(today, back) for back in range(MONTHS_SHOWN - 1, -1, -1)]
    totals = {m: {"revenue": 0, "deals": 0} for m in months}
    for row in rows:
        bucket = totals.get(month_start(row.close_date))
        if bucket is not None:
            bucket["revenue"] += row.value_usd
            bucket["deals"] += 1
    current = month_start(today)
    return [
        {"month": m.strftime("%Y-%m"), **totals[m], "in_progress": m == current} for m in months
    ]


def pipeline_by_stage(conn: Connection) -> list[dict]:
    """ACV, expected revenue and count for each open stage."""
    live_deals = db.live(deals)
    rows = conn.execute(
        select(
            live_deals.c.stage,
            func.coalesce(func.sum(live_deals.c.value_usd), 0).label("value"),
            expected(live_deals.c.value_usd, live_deals.c.probability).label("expected"),
            func.count().label("count"),
        )
        .where(live_deals.c.stage.in_(stages.OPEN_STAGES))
        .group_by(live_deals.c.stage)
    ).all()
    found = {row.stage: row for row in rows}
    return [
        {
            "stage": stage,
            "value": found[stage].value if stage in found else 0,
            "expected": round(found[stage].expected) if stage in found else 0,
            "count": found[stage].count if stage in found else 0,
        }
        for stage in stages.OPEN_STAGES
    ]


def win_rate(conn: Connection, today: date) -> tuple[int | None, int, int]:
    """Won ÷ (won + lost) for deals closed in the last 90 days, with the two counts."""
    live_deals = db.live(deals)
    row = conn.execute(
        select(
            func.count(case((live_deals.c.stage == "won", 1))).label("won"),
            func.count(case((live_deals.c.stage == "lost", 1))).label("lost"),
        ).where(
            live_deals.c.stage.in_(stages.CLOSED_STAGES),
            live_deals.c.close_date > today - timedelta(days=WIN_RATE_DAYS),
            live_deals.c.close_date <= today,
        )
    ).one()
    closed = row.won + row.lost
    return (percent(row.won, closed) if closed else None), row.won, row.lost


def follow_ups(conn: Connection, today: date) -> tuple[list[dict], list[dict]]:
    """Follow-ups not done yet: overdue (oldest first) and the next 14 days (soonest first)."""
    query = select_follow_ups()
    columns = query.selected_columns
    overdue = query.where(columns.follow_up_date < today)
    upcoming = query.where(
        columns.follow_up_date >= today,
        columns.follow_up_date <= today + timedelta(days=UPCOMING_DAYS),
    )
    order = (columns.follow_up_date, columns.occurred_at, columns.id)
    return (
        [dict(r._mapping) for r in conn.execute(overdue.order_by(*order))],
        [dict(r._mapping) for r in conn.execute(upcoming.order_by(*order))],
    )


def select_follow_ups() -> Select:
    query = activity_rules.select_activity_rows()
    columns = query.selected_columns
    return query.where(columns.follow_up_date.is_not(None), columns.done.is_(False))


def recent_activity(conn: Connection) -> list[dict]:
    """The 10 newest activities, stage changes included."""
    query = activity_rules.newest_first(activity_rules.select_activity_rows()).limit(RECENT_COUNT)
    return [dict(r._mapping) for r in conn.execute(query)]


def dashboard(conn: Connection, today: date) -> dict:
    """Everything the dashboard shows (R14)."""
    months = won_by_month(conn, today)
    by_stage = pipeline_by_stage(conn)
    rate, won_90, lost_90 = win_rate(conn, today)
    overdue, upcoming = follow_ups(conn, today)
    return {
        "today": today,
        "tiles": {
            "won_this_month": months[-1]["revenue"],
            "won_last_12_months": sum(m["revenue"] for m in months),
            "deals_won_last_12_months": sum(m["deals"] for m in months),
            "open_pipeline": sum(s["value"] for s in by_stage),
            "open_deals": sum(s["count"] for s in by_stage),
            "expected_revenue": sum(s["expected"] for s in by_stage),
            "win_rate": rate,
            "won_last_90_days": won_90,
            "lost_last_90_days": lost_90,
            "overdue_follow_ups": len(overdue),
            "oldest_overdue": overdue[0]["follow_up_date"] if overdue else None,
        },
        "months": months,
        "pipeline_by_stage": by_stage,
        "overdue": overdue,
        "upcoming": upcoming,
        "recent": recent_activity(conn),
    }


def local_midnight_in_utc(day: date) -> datetime:
    """The UTC time, without time zone info, of the local midnight that starts a day.

    Deals record when they were created in UTC, but periods are local calendar days.
    """
    return datetime.combine(day, time.min).astimezone().astimezone(UTC).replace(tzinfo=None)


def funnel(conn: Connection, start: date, end: date) -> dict:
    """For deals created in the range, how many reached each stage, lost deals included."""
    live_deals = db.live(deals)
    first = local_midnight_in_utc(start)
    after_last = local_midnight_in_utc(end + timedelta(days=1))
    created_in_range = and_(live_deals.c.created_at >= first, live_deals.c.created_at < after_last)
    rows = conn.execute(
        select(
            live_deals.c.furthest_stage,
            func.count().label("count"),
            func.sum(live_deals.c.value_usd).label("value"),
        )
        .where(created_in_range)
        .group_by(live_deals.c.furthest_stage)
    ).all()
    lost = conn.execute(
        select(func.count(), func.coalesce(func.sum(live_deals.c.value_usd), 0)).where(
            created_in_range, live_deals.c.stage == "lost"
        )
    ).one()
    reached = {row.furthest_stage: row for row in rows}
    counts: list[int] = []
    values: list[int] = []
    for index in range(len(stages.FUNNEL_STAGES)):
        at_or_beyond = [reached[s] for s in stages.FUNNEL_STAGES[index:] if s in reached]
        counts.append(sum(r.count for r in at_or_beyond))
        values.append(sum(r.value for r in at_or_beyond))
    next_counts = counts[1:] + [None]
    funnel_rows = [
        {
            "stage": stage,
            "count": count,
            "value": value,
            "share_to_next": (
                percent(next_count, count) if next_count is not None and count > 0 else None
            ),
        }
        for stage, count, value, next_count in zip(
            stages.FUNNEL_STAGES, counts, values, next_counts, strict=True
        )
    ]
    return {
        "start": start,
        "end": end,
        "rows": funnel_rows,
        "lost_count": lost[0],
        "lost_value": lost[1],
    }


@router.get("/dashboard", response_model=Dashboard)
def dashboard_route(conn: Connection = Depends(db.connection)) -> dict:
    return dashboard(conn, db.today())


@router.get("/funnel", response_model=Funnel)
def funnel_route(
    start: date = Query(alias="from"),
    end: date = Query(alias="to"),
    conn: Connection = Depends(db.connection),
) -> dict:
    if end < start:
        raise HTTPException(422, "The period ends before it starts.")
    return funnel(conn, start, end)
