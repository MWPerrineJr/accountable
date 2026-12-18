"""The sales funnel on a hand-built set (R15)."""

from datetime import date, datetime, timedelta

from conftest import make_contact, make_deal, make_org, someone

from backend.clock import Clock
from backend.crm import deals, reports
from backend.crm.schemas import DealMove

HERE = Clock(None)
START, END = date(2026, 10, 1), date(2026, 12, 31)


def created_on(day: date) -> datetime:
    """Local noon on a day, as the UTC time the database stores."""
    return HERE.midnight_utc(day) + timedelta(hours=12)


def build(conn, today) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)

    def deal(stage: str, value: int, day: date) -> int:
        return make_deal(
            conn,
            organization_id,
            contact_id,
            stage=stage,
            value_usd=value,
            created_at=created_on(day),
        )

    deal("new", 10_000, date(2026, 10, 1))
    deal("qualified", 20_000, date(2026, 11, 5))
    deal("negotiation", 30_000, date(2026, 12, 1))
    deal("won", 40_000, date(2026, 12, 31))
    lost = deal("proposal", 50_000, date(2026, 10, 20))
    deals.move_deal(conn, lost, DealMove(stage="lost", index=0), today, someone(conn))
    deal("won", 99_000, date(2026, 9, 30))  # outside the range
    deal("new", 99_000, date(2027, 1, 1))  # outside the range


def test_counts_value_and_shares(conn, today) -> None:
    build(conn, today)
    result = reports.funnel(conn, START, END, HERE)
    assert [(r["stage"], r["count"], r["value"], r["share_to_next"]) for r in result["rows"]] == [
        ("new", 5, 150_000, 80),
        ("qualified", 4, 140_000, 75),
        ("proposal", 3, 120_000, 67),
        ("negotiation", 2, 70_000, 50),
        ("won", 1, 40_000, None),
    ]


def test_lost_deals_count_up_to_their_furthest_stage_and_in_the_lost_line(conn, today) -> None:
    build(conn, today)
    result = reports.funnel(conn, START, END, HERE)
    assert (result["lost_count"], result["lost_value"]) == (1, 50_000)
    negotiation = next(r for r in result["rows"] if r["stage"] == "negotiation")
    assert negotiation["count"] == 2  # the lost deal only reached Proposal


def test_only_deals_created_in_the_range(conn, today) -> None:
    build(conn, today)
    one_day = reports.funnel(conn, date(2026, 12, 31), date(2026, 12, 31), HERE)
    assert [r["count"] for r in one_day["rows"]] == [1, 1, 1, 1, 1]
    september = reports.funnel(conn, date(2026, 9, 1), date(2026, 9, 30), HERE)
    assert september["rows"][0]["value"] == 99_000


def test_an_empty_range_gives_zeros(conn) -> None:
    result = reports.funnel(conn, date(2020, 1, 1), date(2020, 3, 31), HERE)
    assert [(r["count"], r["value"], r["share_to_next"]) for r in result["rows"]] == [
        (0, 0, None)
    ] * 5
    assert (result["lost_count"], result["lost_value"]) == (0, 0)


def test_funnel_through_the_api(conn, client, today) -> None:
    build(conn, today)
    body = client.get("/api/funnel", params={"from": "2026-10-01", "to": "2026-12-31"}).json()
    assert body["rows"][0]["count"] == 5
    assert (
        client.get("/api/funnel", params={"from": "2026-12-31", "to": "2026-10-01"}).status_code
        == 422
    )


def test_a_half_share_rounds_up():
    assert reports.percent(5, 8) == 63
    assert reports.percent(1, 3) == 33
    assert reports.percent(2, 3) == 67
    assert reports.percent(0, 4) == 0
    assert reports.percent(4, 4) == 100
