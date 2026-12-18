"""Dashboard figures on small hand-built sets (R14)."""

from datetime import date, datetime, timedelta

from conftest import make_activity, make_contact, make_deal, make_org

from backend.crm import reports


def test_tiles(conn, today) -> None:
    make_deal(conn, stage="won", value_usd=20_000, close_date=date(2026, 12, 3))
    make_deal(conn, stage="won", value_usd=30_000, close_date=date(2026, 11, 15))
    make_deal(conn, stage="won", value_usd=5_000, close_date=date(2025, 12, 20))
    make_deal(conn, stage="won", value_usd=7_000, close_date=date(2026, 8, 1))
    make_deal(conn, stage="lost", value_usd=10_000, close_date=date(2026, 11, 1))
    make_deal(conn, stage="new", value_usd=10_000)
    make_deal(conn, stage="proposal", value_usd=40_000)
    contact_id = make_contact(conn)
    make_activity(conn, contact_id=contact_id, follow_up_date=date(2026, 12, 2))
    make_activity(conn, contact_id=contact_id, follow_up_date=date(2026, 12, 5))

    tiles = reports.dashboard(conn, today)["tiles"]
    assert tiles["won_this_month"] == 20_000
    assert tiles["won_last_12_months"] == 57_000
    assert tiles["deals_won_last_12_months"] == 3
    assert tiles["open_pipeline"] == 50_000
    assert tiles["open_deals"] == 2
    assert tiles["expected_revenue"] == 1_000 + 20_000
    # Closed in the last 90 days: two won and one lost. August is older than that.
    assert (tiles["win_rate"], tiles["won_last_90_days"], tiles["lost_last_90_days"]) == (67, 2, 1)
    assert tiles["overdue_follow_ups"] == 2
    assert tiles["oldest_overdue"] == date(2026, 12, 2)


def test_win_rate_with_nothing_closed_is_empty(conn, today) -> None:
    make_deal(conn, stage="new")
    assert reports.dashboard(conn, today)["tiles"]["win_rate"] is None


def test_revenue_and_deals_won_land_in_the_close_month(conn, today) -> None:
    make_deal(conn, stage="won", value_usd=1_000, close_date=date(2026, 1, 1))
    make_deal(conn, stage="won", value_usd=2_000, close_date=date(2026, 1, 31))
    make_deal(conn, stage="won", value_usd=4_000, close_date=date(2026, 7, 15))
    make_deal(conn, stage="lost", value_usd=8_000, close_date=date(2026, 7, 15))
    months = reports.dashboard(conn, today)["months"]
    assert [m["month"] for m in months] == [f"2026-{n:02d}" for n in range(1, 13)]
    by_month = {m["month"]: (m["revenue"], m["deals"]) for m in months}
    assert by_month["2026-01"] == (3_000, 2)
    assert by_month["2026-07"] == (4_000, 1)
    assert by_month["2026-06"] == (0, 0)
    assert [m["in_progress"] for m in months] == [False] * 11 + [True]


def test_month_start_steps_back_across_a_year_end() -> None:
    assert reports.month_start(date(2026, 3, 9), 4) == date(2025, 11, 1)
    assert reports.month_start(date(2026, 12, 9), 11) == date(2026, 1, 1)


def test_open_pipeline_and_expected_revenue_by_stage(conn, today) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    make_deal(conn, organization_id, contact_id, stage="qualified", value_usd=40_000)
    make_deal(conn, organization_id, contact_id, stage="qualified", value_usd=60_000)
    make_deal(
        conn, organization_id, contact_id, stage="negotiation", value_usd=10_000, probability=90
    )
    make_deal(conn, organization_id, contact_id, stage="won", value_usd=99_000)
    by_stage = reports.dashboard(conn, today)["pipeline_by_stage"]
    assert by_stage == [
        {"stage": "new", "value": 0, "expected": 0, "count": 0},
        {"stage": "qualified", "value": 100_000, "expected": 25_000, "count": 2},
        {"stage": "proposal", "value": 0, "expected": 0, "count": 0},
        {"stage": "negotiation", "value": 10_000, "expected": 9_000, "count": 1},
    ]


def test_follow_ups_split_on_today_and_14_days(conn, today) -> None:
    contact_id = make_contact(conn)
    deal_id = make_deal(conn)

    def follow_up(days: int, description: str, done: bool = False, **record) -> None:
        record = record or {"contact_id": contact_id}
        make_activity(
            conn,
            description=description,
            follow_up_date=today + timedelta(days=days),
            done=done,
            **record,
        )

    follow_up(-7, "week late")
    follow_up(-1, "yesterday", deal_id=deal_id)
    follow_up(-3, "done already", done=True)
    follow_up(0, "today")
    follow_up(14, "in 14 days")
    follow_up(15, "in 15 days")
    follow_up(3, "done early", done=True)
    make_activity(conn, contact_id=contact_id, description="no follow-up")

    board = reports.dashboard(conn, today)
    assert [a["description"] for a in board["overdue"]] == ["week late", "yesterday"]
    assert [a["description"] for a in board["upcoming"]] == ["today", "in 14 days"]
    assert board["overdue"][1]["deal_id"] == deal_id


def test_recent_activity_is_the_10_newest(conn, today) -> None:
    contact_id = make_contact(conn)
    for day in range(1, 16):
        make_activity(
            conn,
            contact_id=contact_id,
            description=f"day {day}",
            occurred_at=datetime(2026, 11, day),
        )
    recent = reports.dashboard(conn, today)["recent"]
    assert [a["description"] for a in recent] == [f"day {day}" for day in range(15, 5, -1)]


def test_dashboard_through_the_api(conn, client) -> None:
    make_deal(conn, stage="proposal", value_usd=12_000)
    body = client.get("/api/dashboard").json()
    assert body["tiles"]["open_pipeline"] == 12_000
    assert len(body["months"]) == 12
