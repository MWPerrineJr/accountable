"""R3's stage rules, late deals, stage-change entries and places on the board."""

from datetime import date, timedelta

import pytest
from conftest import make_contact, make_deal, make_org, someone
from sqlalchemy import select

from backend.crm import deals, stages
from backend.crm.schemas import DealMove, DealUpdate, Stage
from backend.crm.tables import activities

DEFAULTS = {"new": 10, "qualified": 25, "proposal": 50, "negotiation": 75, "won": 100, "lost": 0}


def read(conn, deal_id: int, today: date) -> dict:
    return deals.get_deal(conn, deal_id, today)


def move(conn, deal_id: int, stage: Stage, today: date, index: int = 0) -> dict:
    deals.move_deal(conn, deal_id, DealMove(stage=stage, index=index), today, someone(conn))
    return read(conn, deal_id, today)


def column(conn, stage: str, today: date) -> list[tuple[int, int]]:
    """(id, position) of a column's deals, in board order."""
    return [(d["id"], d["position"]) for d in deals.list_deals(conn, today, stage=stage)]


def stage_entries(conn, deal_id: int) -> list[tuple[str, str]]:
    rows = conn.execute(
        select(activities.c.from_stage, activities.c.to_stage, activities.c.description)
        .where(activities.c.deal_id == deal_id, activities.c.type == "stage_change")
        .order_by(activities.c.id)
    ).all()
    return [(r.from_stage, r.to_stage) for r in rows]


@pytest.mark.parametrize("stage", stages.STAGES)
def test_a_new_deal_takes_its_stage_default_probability(conn, today, stage) -> None:
    assert read(conn, make_deal(conn, stage=stage), today)["probability"] == DEFAULTS[stage]


def test_stage_defaults() -> None:
    assert stages.DEFAULT_PROBABILITY == DEFAULTS


def test_a_new_deal_closes_in_30_days_by_default(conn, today) -> None:
    assert read(conn, make_deal(conn), today)["close_date"] == today + timedelta(days=30)


def test_a_stage_change_resets_a_hand_set_probability(conn, today) -> None:
    deal_id = make_deal(conn, stage="proposal", probability=40)
    assert read(conn, deal_id, today)["probability"] == 40
    assert move(conn, deal_id, "negotiation", today)["probability"] == 75


def test_a_hand_set_probability_is_kept_within_its_stage(conn, today) -> None:
    deal_id = make_deal(conn, stage="proposal")
    deals.update_deal(conn, deal_id, DealUpdate(probability=65), today, someone(conn))
    assert read(conn, deal_id, today)["probability"] == 65
    assert move(conn, deal_id, "proposal", today, index=0)["probability"] == 65


def test_an_edit_changing_stage_resets_probability(conn, today) -> None:
    deal_id = make_deal(conn, stage="new", probability=30)
    deals.update_deal(
        conn, deal_id, DealUpdate(stage="qualified", probability=30), today, someone(conn)
    )
    assert read(conn, deal_id, today)["probability"] == 25


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_closing_with_a_future_date_closes_today(conn, today, stage) -> None:
    deal_id = make_deal(conn, stage="negotiation", close_date=today + timedelta(days=20))
    assert move(conn, deal_id, stage, today)["close_date"] == today


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_closing_with_a_past_date_keeps_it(conn, today, stage) -> None:
    past = today - timedelta(days=5)
    deal_id = make_deal(conn, stage="negotiation", close_date=past)
    assert move(conn, deal_id, stage, today)["close_date"] == past


def test_creating_a_closed_deal_with_a_future_date_closes_today(conn, today) -> None:
    deal_id = make_deal(conn, stage="won", close_date=today + timedelta(days=9))
    assert read(conn, deal_id, today)["close_date"] == today


def test_furthest_stage_goes_up_and_never_down(conn, today) -> None:
    deal_id = make_deal(conn, stage="new")
    assert move(conn, deal_id, "proposal", today)["furthest_stage"] == "proposal"
    assert move(conn, deal_id, "qualified", today)["furthest_stage"] == "proposal"
    assert move(conn, deal_id, "lost", today)["furthest_stage"] == "proposal"
    assert move(conn, deal_id, "negotiation", today)["furthest_stage"] == "negotiation"
    assert move(conn, deal_id, "won", today)["furthest_stage"] == "won"
    assert move(conn, deal_id, "new", today)["furthest_stage"] == "won"


def test_furthest_stage_when_created(conn, today) -> None:
    assert read(conn, make_deal(conn, stage="lost"), today)["furthest_stage"] == "new"
    assert read(conn, make_deal(conn, stage="won"), today)["furthest_stage"] == "won"
    assert read(conn, make_deal(conn, stage="proposal"), today)["furthest_stage"] == "proposal"


def test_late_is_open_with_a_close_date_before_today(today) -> None:
    yesterday = today - timedelta(days=1)
    assert deals.is_late("proposal", yesterday, today)
    assert not deals.is_late("proposal", today, today)
    assert not deals.is_late("won", yesterday, today)
    assert not deals.is_late("lost", yesterday, today)


def test_one_stage_change_entry_per_change(conn, today) -> None:
    deal_id = make_deal(conn, stage="new")
    move(conn, deal_id, "qualified", today)
    move(conn, deal_id, "qualified", today, index=0)  # a move within the column isn't a change
    move(conn, deal_id, "won", today)
    move(conn, deal_id, "lost", today)
    assert stage_entries(conn, deal_id) == [
        ("new", "qualified"),
        ("qualified", "won"),
        ("won", "lost"),
    ]
    description = (
        conn.execute(select(activities.c.description).where(activities.c.deal_id == deal_id))
        .scalars()
        .first()
    )
    assert description == "Moved from New to Qualified"


def test_an_edit_changing_stage_adds_an_entry_and_goes_to_the_top(conn, today) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    first = make_deal(conn, organization_id, contact_id, stage="proposal")
    moved = make_deal(conn, organization_id, contact_id, stage="new")
    deals.update_deal(conn, moved, DealUpdate(stage="proposal"), today, someone(conn))
    assert stage_entries(conn, moved) == [("new", "proposal")]
    assert column(conn, "proposal", today) == [(moved, 0), (first, 1)]


def test_new_deals_go_to_the_top_of_their_column(conn, today) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    ids = [make_deal(conn, organization_id, contact_id, stage="new") for _ in range(3)]
    assert column(conn, "new", today) == [(ids[2], 0), (ids[1], 1), (ids[0], 2)]


def test_moving_within_a_column(conn, today) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    a, b, c, d = reversed([make_deal(conn, organization_id, contact_id) for _ in range(4)])
    assert [i for i, _ in column(conn, "new", today)] == [a, b, c, d]
    move(conn, a, "new", today, index=2)
    assert column(conn, "new", today) == [(b, 0), (c, 1), (a, 2), (d, 3)]
    move(conn, d, "new", today, index=0)
    assert column(conn, "new", today) == [(d, 0), (b, 1), (c, 2), (a, 3)]
    move(conn, b, "new", today, index=99)
    assert column(conn, "new", today) == [(d, 0), (c, 1), (a, 2), (b, 3)]


def test_moving_between_columns_renumbers_both(conn, today) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    n1, n2, n3 = reversed([make_deal(conn, organization_id, contact_id) for _ in range(3)])
    q1, q2 = reversed(
        [make_deal(conn, organization_id, contact_id, stage="qualified") for _ in range(2)]
    )
    move(conn, n2, "qualified", today, index=1)
    assert column(conn, "new", today) == [(n1, 0), (n3, 1)]
    assert column(conn, "qualified", today) == [(q1, 0), (n2, 1), (q2, 2)]


def test_the_index_counts_only_closed_deals_shown_on_the_board(conn, today) -> None:
    organization_id = make_org(conn)
    contact_id = make_contact(conn, organization_id)
    old = today - timedelta(days=200)
    hidden = make_deal(conn, organization_id, contact_id, stage="won", close_date=old)
    shown_2 = make_deal(conn, organization_id, contact_id, stage="won", close_date=today)
    shown_1 = make_deal(conn, organization_id, contact_id, stage="won", close_date=today)
    # On the board, Won shows shown_1 then shown_2. The hidden deal is first in the table.
    assert [i for i, _ in column(conn, "won", today)] == [shown_1, shown_2, hidden]
    deals.renumber_column(conn, "won")
    conn.execute(deals.deals.update().where(deals.deals.c.id == hidden).values(position=-1))

    moving = make_deal(conn, organization_id, contact_id, stage="negotiation")
    move(conn, moving, "won", today, index=2)
    assert column(conn, "won", today) == [(shown_1, 0), (shown_2, 1), (moving, 2), (hidden, 3)]
    on_board = [d["id"] for d in deals.list_deals(conn, today, stage="won") if d["on_board"]]
    assert on_board == [shown_1, shown_2, moving]
