"""Sample data: `python -m backend.seed [--size sample|year] [--yes]`.

The book of one B2B SaaS salesperson (R22), or a year's worth of it (R23). Every date is
set relative to the day it's made, and the same seed gives the same data.
"""

import argparse
import logging
import random
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

from faker import Faker
from sqlalchemy import delete, func, select
from sqlalchemy.engine import Connection

from backend import db, stages
from backend.tables import activities, contacts, deals, deletions, organizations

logger = logging.getLogger(__name__)

SEED = 2026


@dataclass(frozen=True)
class Size:
    organizations: int
    contacts: int
    won: int
    lost: int
    open: int
    late: int
    activities: int
    overdue: int
    due_this_week: int


SIZES = {
    "sample": Size(
        60, 200, won=66, lost=40, open=44, late=8, activities=600, overdue=6, due_this_week=10
    ),
    "year": Size(
        300,
        1000,
        won=170,
        lost=110,
        open=120,
        late=16,
        activities=3000,
        overdue=12,
        due_this_week=20,
    ),
}

CLOSED_SPAN_DAYS = 330  # closed deals spread over the last 11 months or so
OPEN_SPAN_DAYS = 180  # open deals due in the next six months
RECENT_DAYS = 90  # deals closed before this keep only their last stage change

INDUSTRIES = {
    "Logistics": ["Logistics", "Freight", "Shipping"],
    "Healthcare": ["Health", "Clinics", "Dental"],
    "Financial services": ["Capital", "Fintech", "Insurance"],
    "Retail": ["Retail", "Foods", "Outfitters"],
    "Manufacturing": ["Manufacturing", "Industries", "Robotics"],
    "Education": ["Schools", "Learning", "Academy"],
    "Legal": ["Legal", "Law Group", "Partners"],
    "Energy": ["Energy", "Power", "Grid"],
    "Media": ["Media", "Studios", "Publishing"],
    "Hospitality": ["Hotels", "Hospitality", "Resorts"],
    "Software": ["Software", "Labs", "Systems"],
    "Aviation": ["Aviation", "Air", "Aerospace"],
}
NAME_WORDS = [
    "Northwind",
    "Halcyon",
    "Kestrel",
    "Vela",
    "Pinecrest",
    "Harbor",
    "Tidewater",
    "Sora",
    "Oakhurst",
    "Cobalt",
    "Fenwick",
    "Brightwave",
    "Aster",
    "Juniper",
    "Atlas",
    "Meridian",
    "Larkspur",
    "Corvid",
    "Bramble",
    "Quill",
    "Summit",
    "Granite",
    "Willow",
    "Beacon",
    "Cedar",
    "Driftwood",
    "Ember",
    "Falcon",
    "Glacier",
    "Hawthorn",
    "Ironwood",
    "Jasper",
    "Keystone",
    "Lumen",
    "Maple",
    "Nimbus",
    "Orchard",
    "Pioneer",
    "Quarry",
    "Redwood",
    "Sierra",
    "Thistle",
    "Umber",
    "Vantage",
    "Westbrook",
    "Yarrow",
    "Zephyr",
    "Alder",
    "Birch",
    "Cypress",
    "Delta",
    "Elm",
    "Fable",
    "Garnet",
    "Heron",
    "Indigo",
    "Juno",
    "Kite",
    "Linden",
    "Mosaic",
    "Nova",
    "Onyx",
    "Pebble",
    "Quartz",
    "Raven",
    "Saffron",
    "Tamarack",
    "Upland",
    "Verde",
    "Wren",
    "Bluebell",
    "Copper",
    "Dune",
]
JOB_TITLES = [
    "Head of Operations",
    "VP of Sales",
    "Chief Technology Officer",
    "IT Director",
    "Finance Director",
    "Procurement Manager",
    "Chief Operating Officer",
    "Head of IT",
    "Operations Manager",
    "Product Lead",
    "Chief Financial Officer",
    "Office Manager",
    "Head of People",
    "Engineering Manager",
    "Customer Success Lead",
    "Managing Director",
]
DEAL_KINDS = [
    "platform",
    "rollout",
    "renewal",
    "expansion",
    "pilot",
    "enterprise",
    "seats",
    "analytics",
    "team plan",
    "integration",
    "upgrade",
    "licences",
]
TERMS = [12, 12, 12, 24, 24, 36]
ACTIVITY_TEXT = {
    "call": [
        "Discovery call about their current tools",
        "Walked through SSO options with their IT lead",
        "Pricing call with finance",
        "Check-in call on the trial",
        "Call about contract terms",
        "Quarterly business review call",
    ],
    "email": [
        "Sent the order form",
        "Sent revised pricing",
        "Shared the security questionnaire answers",
        "Sent the case study",
        "Followed up on the proposal",
        "Sent the renewal quote",
    ],
    "note": [
        "Budget confirmed for next quarter",
        "They're comparing us with two other vendors",
        "Legal review under way",
        "Champion is moving teams, find a new sponsor",
        "Asked for a longer trial",
        "Procurement needs three quotes",
    ],
}
FOLLOW_UP_TEXT = [
    "Call back about the security review",
    "Send revised pricing",
    "Check in after the trial",
    "Chase the signed order form",
    "Prepare for the negotiation call",
    "Send the case study",
    "Book the quarterly business review",
    "Confirm seat numbers",
]


def acv(rng: random.Random) -> int:
    """An annual contract value from $6,000 to $250,000, most of them small."""
    value = 6_000 * (250_000 / 6_000) ** (rng.random() ** 1.6)
    return int(round(value / 1_000) * 1_000)


def at_time(day: date, rng: random.Random, today: date | None = None) -> datetime:
    """A local working-hours time on a day. Today's are early, so they're never in the future."""
    hour = rng.randint(8, 17)
    if today is not None and day >= today:
        day, hour = today, 7
    return datetime.combine(day, time(hour, rng.choice([0, 15, 30, 45])))


def to_utc(moment: datetime) -> datetime:
    """A local time as the UTC time, without time zone info, that the database stores."""
    return moment.astimezone().astimezone(UTC).replace(tzinfo=None)


def empty(conn: Connection) -> None:
    """Remove every record, Recently deleted included."""
    for table in (activities, deals, contacts, organizations, deletions):
        conn.execute(delete(table))


def make_organizations(size: Size, rng: random.Random, now: datetime) -> list[dict]:
    names: set[str] = set()
    rows = []
    while len(rows) < size.organizations:
        industry = rng.choice(list(INDUSTRIES))
        name = f"{rng.choice(NAME_WORDS)} {rng.choice(INDUSTRIES[industry])}"
        if name in names:
            continue
        names.add(name)
        rows.append(
            {
                "id": len(rows) + 1,
                "name": name,
                "industry": industry,
                "website": name.lower().replace(" ", "") + ".example",
                "notes": "",
                "created_at": now,
                "updated_at": now,
            }
        )
    return rows


def make_contacts(
    size: Size, orgs: list[dict], rng: random.Random, fake: Faker, now: datetime
) -> list[dict]:
    rows = []
    for index in range(size.contacts):
        # Every organization gets one contact first, then they're shared out at random.
        org = orgs[index] if index < len(orgs) else rng.choice(orgs)
        first, last = fake.first_name(), fake.last_name()
        rows.append(
            {
                "id": index + 1,
                "organization_id": org["id"],
                "name": f"{first} {last}",
                "email": f"{first}.{last}@{org['website']}".lower().replace("'", ""),
                "phone": fake.numerify("+1 (###) ###-####"),
                "job_title": rng.choice(JOB_TITLES),
                "status": rng.choices(["lead", "qualified", "customer"], weights=[45, 30, 25])[0],
                "created_at": now,
                "updated_at": now,
            }
        )
    return rows


def deal_plan(size: Size, rng: random.Random, today: date) -> list[tuple[str, str, date, date]]:
    """(stage, furthest stage, close date, created date) for each deal."""
    plan = []
    for i in range(size.won):
        close = today - timedelta(days=round(i * CLOSED_SPAN_DAYS / size.won))
        plan.append(("won", "won", close, close - timedelta(days=rng.randint(20, 120))))
    for i in range(size.lost):
        close = today - timedelta(days=round(i * CLOSED_SPAN_DAYS / size.lost) + 1)
        furthest = rng.choice(
            ["new", "qualified", "qualified", "proposal", "proposal", "negotiation"]
        )
        plan.append(("lost", furthest, close, close - timedelta(days=rng.randint(15, 90))))
    for i in range(size.open):
        stage = rng.choices(stages.OPEN_STAGES, weights=[35, 28, 22, 15])[0]
        if i < size.late:
            close = today - timedelta(days=rng.randint(1, 20))
        else:
            close = today + timedelta(days=rng.randint(3, OPEN_SPAN_DAYS))
        created = today - timedelta(days=rng.randint(1, 100))
        plan.append((stage, stage, close, min(created, close - timedelta(days=5))))
    return plan


def make_deals(
    size: Size, orgs: list[dict], people: list[dict], rng: random.Random, today: date
) -> list[dict]:
    by_org: dict[int, list[dict]] = {}
    for person in people:
        by_org.setdefault(person["organization_id"], []).append(person)
    rows = []
    positions = {stage: 0 for stage in stages.STAGES}
    plan = deal_plan(size, rng, today)
    # Won and Lost are planned newest close date first, so those are at the top.
    for index, (stage, furthest, close, created) in enumerate(plan):
        org = rng.choice(orgs)
        probability = stages.default_probability(stage)
        if stage in ("proposal", "negotiation") and rng.random() < 0.15:
            probability = min(95, probability + rng.choice([-10, 5, 10, 15]))
        created_at = to_utc(at_time(created, rng))
        rows.append(
            {
                "id": index + 1,
                "organization_id": org["id"],
                "contact_id": rng.choice(by_org[org["id"]])["id"],
                "name": f"{org['name'].split()[0]} {rng.choice(DEAL_KINDS)}",
                "stage": stage,
                "furthest_stage": furthest,
                "value_usd": acv(rng),
                "term_months": rng.choice(TERMS),
                "probability": probability,
                "close_date": close,
                "position": positions[stage],
                "created_at": created_at,
                "updated_at": created_at,
            }
        )
        positions[stage] += 1
    return rows


def stage_history(deal: dict, rng: random.Random, today: date) -> list[dict]:
    """The stage-change entries that took a deal from New to where it is now."""
    path = stages.FUNNEL_STAGES[: stages.FUNNEL_STAGES.index(deal["furthest_stage"]) + 1]
    if deal["stage"] == "lost":
        path = [*path, "lost"]
    start = deal["created_at"].date()
    end = min(deal["close_date"], today) if deal["stage"] in stages.CLOSED_STAGES else today
    span = max((end - start).days, len(path))
    entries = []
    for step, (before, after) in enumerate(zip(path, path[1:], strict=False), start=1):
        day = start + timedelta(days=round(step * span / (len(path) - 1 or 1)))
        entries.append(
            {
                "deal_id": deal["id"],
                "type": "stage_change",
                "description": f"Moved from {stages.LABELS[before]} to {stages.LABELS[after]}",
                "occurred_at": at_time(min(day, today), rng, today),
                "from_stage": before,
                "to_stage": after,
            }
        )
    closed_long_ago = deal["stage"] in stages.CLOSED_STAGES and (today - end).days > RECENT_DAYS
    return entries[-1:] if closed_long_ago else entries


def make_activities(
    size: Size, people: list[dict], deal_rows: list[dict], rng: random.Random, today: date
) -> list[dict]:
    rows: list[dict] = []
    for deal in deal_rows:
        rows.extend(stage_history(deal, rng, today))
    open_deals = [d for d in deal_rows if stages.is_open(d["stage"])]
    remaining = max(size.activities - len(rows), size.overdue + size.due_this_week)
    for index in range(remaining):
        kind = rng.choice(["call", "email", "note", "call", "email"])
        # Follow-ups go on open deals or contacts; other activities on any deal or contact.
        deal = rng.choice(open_deals if index < 40 else deal_rows) if rng.random() < 0.6 else None
        if index < size.overdue:
            days_ago = index + 8
        elif index < size.overdue + size.due_this_week:
            days_ago = rng.randint(1, 6)
        else:
            days_ago = min(int(rng.expovariate(1 / 60)), 364)
        day = today - timedelta(days=days_ago)
        if deal is not None:
            # An activity on a deal happens while the deal is open.
            last_day = (
                min(deal["close_date"], today) if not stages.is_open(deal["stage"]) else today
            )
            day = max(min(day, last_day), deal["created_at"].date())
        row = {
            **({"deal_id": deal["id"]} if deal else {"contact_id": rng.choice(people)["id"]}),
            "type": kind,
            "description": rng.choice(ACTIVITY_TEXT[kind]),
            "occurred_at": at_time(day, rng, today),
        }
        days_ago = (today - day).days
        if index < size.overdue:
            row["description"] = rng.choice(FOLLOW_UP_TEXT)
            row["follow_up_date"] = today - timedelta(days=index + 1)
        elif index < size.overdue + size.due_this_week:
            row["description"] = rng.choice(FOLLOW_UP_TEXT)
            row["follow_up_date"] = today + timedelta(days=(index - size.overdue) % 7)
        elif rng.random() < 0.25 and days_ago > 2:
            row["follow_up_date"] = today - timedelta(days=days_ago - 2)
            row["done"] = True
        rows.append(row)
    return rows


def count_past_sample_ids(conn: Connection) -> None:
    """Move Postgres's id counters past the sample data, which brings its own ids.

    Otherwise the first new record would be given id 1, which is taken. SQLite needs nothing.
    """
    if conn.dialect.name != "postgresql":
        return
    for table in (organizations, contacts, deals, activities):
        counter = func.pg_get_serial_sequence(table.name, table.c.id.name)
        conn.execute(select(func.setval(counter, func.max(table.c.id))))


def fill(conn: Connection, size_name: str, today: date) -> None:
    """Empty the database and fill it with sample data of the given size."""
    size = SIZES[size_name]
    rng = random.Random(SEED)
    fake = Faker("en_US")
    fake.seed_instance(SEED)
    now = to_utc(datetime.combine(today, time(8, 0)))
    db.record_change(conn)
    empty(conn)
    orgs = make_organizations(size, rng, now)
    people = make_contacts(size, orgs, rng, fake, now)
    deal_rows = make_deals(size, orgs, people, rng, today)
    activity_rows = make_activities(size, people, deal_rows, rng, today)
    conn.execute(organizations.insert(), orgs)
    conn.execute(contacts.insert(), people)
    conn.execute(deals.insert(), deal_rows)
    defaults = {
        "contact_id": None,
        "deal_id": None,
        "follow_up_date": None,
        "done": False,
        "from_stage": None,
        "to_stage": None,
        "created_at": now,
        "updated_at": now,
    }
    conn.execute(
        activities.insert(),
        [
            defaults | row | {"id": index, "occurred_at": to_utc(row["occurred_at"])}
            for index, row in enumerate(activity_rows, start=1)
        ],
    )
    count_past_sample_ids(conn)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Reset the database to the sample data.")
    parser.add_argument("--size", choices=sorted(SIZES), default="sample")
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
