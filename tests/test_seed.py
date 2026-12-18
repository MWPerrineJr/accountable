"""The sample data (R22), its year-size version, and the reset command (R21)."""

from collections import Counter
from datetime import date, datetime, timedelta

import pytest
from conftest import make_deal, someone, sqlite_only
from sqlalchemy import select

from backend import db, seed
from backend.crm import deletions, reports, stages
from backend.crm.tables import activities, contacts, deals, organizations

NOW = datetime(2026, 12, 9, 12)


def rows(conn, table) -> list:
    return conn.execute(select(table).order_by(table.c.id)).all()


@pytest.fixture
def sample(conn, today):
    seed.fill(conn, "sample", today)
    return conn


def test_sample_sizes(sample) -> None:
    assert len(rows(sample, organizations)) == 60
    assert len(rows(sample, contacts)) == 200
    assert len(rows(sample, deals)) == 150
    assert 550 <= len(rows(sample, activities)) <= 650


def test_every_stage_status_and_eight_industries(sample) -> None:
    assert {d.stage for d in rows(sample, deals)} == set(stages.STAGES)
    assert {c.status for c in rows(sample, contacts)} == {"lead", "qualified", "customer"}
    assert len({o.industry for o in rows(sample, organizations)}) >= 8


def test_values_terms_and_links(sample) -> None:
    deal_rows = rows(sample, deals)
    assert all(6_000 <= d.value_usd <= 250_000 for d in deal_rows)
    assert {d.term_months for d in deal_rows} == {12, 24, 36}
    contact_org = {c.id: c.organization_id for c in rows(sample, contacts)}
    assert all(contact_org[d.contact_id] == d.organization_id for d in deal_rows)
    assert all(
        stages.FUNNEL_STAGES.index(d.furthest_stage) >= stages.FUNNEL_STAGES.index(d.stage)
        for d in deal_rows
        if d.stage != "lost"
    )


def test_won_and_lost_every_month_open_due_ahead_and_late(sample, today) -> None:
    deal_rows = rows(sample, deals)
    months = {reports.month_start(today, back) for back in range(12)}
    for stage in ("won", "lost"):
        closed_months = {reports.month_start(d.close_date) for d in deal_rows if d.stage == stage}
        assert months <= closed_months, stage
    open_deals = [d for d in deal_rows if stages.is_open(d.stage)]
    late = [d for d in open_deals if d.close_date < today]
    assert 6 <= len(late) <= 10
    assert all(d.close_date <= today + timedelta(days=183) for d in open_deals)


def test_follow_ups(sample, today) -> None:
    board = reports.dashboard(sample, today)
    assert 5 <= len(board["overdue"]) <= 8
    next_week = [a for a in board["upcoming"] if a["follow_up_date"] < today + timedelta(days=7)]
    assert 8 <= len(next_week) <= 12


def test_the_same_seed_gives_the_same_data(conn, today) -> None:
    seed.fill(conn, "sample", today)
    first = [rows(conn, t) for t in (organizations, contacts, deals, activities)]
    seed.fill(conn, "sample", today)
    second = [rows(conn, t) for t in (organizations, contacts, deals, activities)]
    assert first == second


def late_and_overdue(conn, day: date) -> tuple[set[int], set[int]]:
    seed.fill(conn, "sample", day)
    board = reports.dashboard(conn, day)
    late = {d.id for d in rows(conn, deals) if stages.is_open(d.stage) and d.close_date < day}
    return late, {a["id"] for a in board["overdue"]}


def test_dates_are_relative_to_the_day_it_is_made(conn, today) -> None:
    assert late_and_overdue(conn, today) == late_and_overdue(conn, today + timedelta(days=45))


def test_reseeding_empties_recently_deleted(conn, today) -> None:
    deletions.delete_record(conn, "deal", make_deal(conn), NOW, someone(conn))
    seed.fill(conn, "sample", today)
    assert deletions.list_deletions(conn, NOW) == []


def test_year_size(conn, today) -> None:
    seed.fill(conn, "year", today)
    counts = Counter()
    for name, table in (("organizations", organizations), ("contacts", contacts), ("deals", deals)):
        counts[name] = len(rows(conn, table))
    assert counts == {"organizations": 300, "contacts": 1000, "deals": 400}
    assert 2_800 <= len(rows(conn, activities)) <= 3_200


@sqlite_only
def test_command_asks_for_yes(conn, monkeypatch) -> None:
    make_deal(conn)
    monkeypatch.setattr("builtins.input", lambda _prompt: "no")
    seed.main([])
    assert len(rows(conn, deals)) == 1
    monkeypatch.setattr("builtins.input", lambda _prompt: "yes")
    seed.main([])
    assert len(rows(conn, deals)) == 150


@sqlite_only
def test_command_with_yes_does_not_ask(conn, monkeypatch) -> None:
    def refuse(_prompt: str) -> str:
        raise AssertionError("asked")

    monkeypatch.setattr("builtins.input", refuse)
    seed.main(["--yes"])
    with db.get_engine().connect() as fresh:
        assert len(rows(fresh, organizations)) == 60
