"""Shared fixtures: a fresh database per test, a fixed today, record makers and a client.

The database is a SQLite file, unless TEST_POSTGRES_URL names a throwaway Postgres.
"""

import json
import math
import os
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from functools import cache
from itertools import count
from pathlib import Path

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm, RSAAlgorithm
from sqlalchemy import Engine, MetaData, Row, create_engine, make_url, select, update
from sqlalchemy.engine import Connection

from backend import auth, db, people, run, settings, sign_ins, tables, web
from backend.clock import Clock
from backend.crm import activities, contacts, deals, organizations
from backend.crm import tables as crm_tables
from backend.crm.schemas import ActivityCreate, ContactCreate, DealCreate, OrganizationCreate
from backend.main import app
from backend.sign_ins import SignInError

TODAY = date(2026, 12, 9)
POSTGRES_URL = os.environ.get("TEST_POSTGRES_URL")
_names = count(1)

SUPABASE_URL = "https://made-up.supabase.co"
DATABASE_URL = "postgresql://u:made-up-password@db.example/postgres"
MANAGER_EMAIL = "dana@example.com"
REFUSED = "Sign in to use Accountable."
RIGHT = "Made-up-pass-1"
WRONG = "Made-up-guess-2"
CHOSEN = "Made-up-choice-3"
UNREACHABLE = "Couldn't reach the sign-in service. Try again in a moment."

# In the order the fixture adds them.
MIA, SAM = 1, 2
MIA_TOKEN = {"sub": "mia", "email": "mia@example.com", "session_id": "mias-browser"}
SAM_TOKEN = {"sub": "sam", "email": "sam@example.com", "session_id": "sams-browser"}

KEY = ec.generate_private_key(ec.SECP256R1())
RSA_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)

sqlite_only = pytest.mark.skipif(bool(POSTGRES_URL), reason="About SQLite files")
postgres_only = pytest.mark.skipif(not POSTGRES_URL, reason="Needs TEST_POSTGRES_URL")


def use_local_mode(patch: pytest.MonkeyPatch) -> None:
    """Local mode, with nothing read from the environment or the real settings file."""
    patch.setenv(settings.LOCAL_VARIABLE, "1")
    for name in ("RENDER", run.PORT_VARIABLE, *settings.SHARED_NAMES):
        patch.delenv(name, raising=False)
    patch.setattr(settings, "ENV_FILE", Path("no-settings-file"))
    settings.shared.cache_clear()


@pytest.fixture(scope="session", autouse=True)
def never_supabase() -> Iterator[None]:
    """For fixtures that outlive one test, so that they can't reach Supabase either."""
    with pytest.MonkeyPatch.context() as patch:
        use_local_mode(patch)
        yield


@pytest.fixture(autouse=True)
def local_mode(never_supabase, monkeypatch) -> Iterator[None]:
    """Every test starts in local mode, whatever the one before it did."""
    use_local_mode(monkeypatch)
    yield
    settings.shared.cache_clear()


@cache
def postgres_engine() -> Engine:
    """The throwaway Postgres in TEST_POSTGRES_URL. Tests empty it, so it must be local."""
    url = make_url(POSTGRES_URL or "").set(drivername="postgresql+psycopg")
    if url.host not in ("localhost", "127.0.0.1"):
        raise RuntimeError("TEST_POSTGRES_URL must be on this computer: the tests empty it.")
    return create_engine(url)


def use_blank_database(tmp_path: Path, patch: pytest.MonkeyPatch) -> None:
    """Point the app at a database with nothing in it, not even tables."""
    patch.setenv("ACCOUNTABLE_DB_PATH", str(tmp_path / f"blank-{next(_names)}" / "test.db"))
    if POSTGRES_URL:
        engine = postgres_engine()
        left_over = MetaData()
        left_over.reflect(engine)
        left_over.drop_all(engine)
        patch.setattr(db, "get_engine", lambda: engine)


@pytest.fixture(autouse=True)
def fresh_database(local_mode, tmp_path, monkeypatch) -> None:
    use_blank_database(tmp_path, monkeypatch)
    with db.get_engine().begin() as conn:
        db.run_migrations(conn)


@pytest.fixture
def today() -> date:
    return TODAY


@pytest.fixture
def conn() -> Iterator[Connection]:
    with db.get_engine().connect() as connection:
        yield connection
        connection.commit()


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def public_jwk(algorithm, key, kid: str) -> dict:
    return json.loads(algorithm.to_jwk(key.public_key())) | {"kid": kid, "use": "sig"}


PUBLISHED = {
    "keys": [public_jwk(ECAlgorithm, KEY, "key-1"), public_jwk(RSAAlgorithm, RSA_KEY, "rsa-1")]
}


class KeysOnThisComputer(jwt.PyJWKClient):
    """PyJWT's own client, without the trip to Supabase."""

    def __init__(self, answer: object) -> None:
        super().__init__(f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json")
        self.answer = answer

    def fetch_data(self) -> object:
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


def use_keys(monkeypatch, answer: object) -> None:
    keys = KeysOnThisComputer(answer)
    monkeypatch.setattr(auth, "signing_keys", lambda _url: keys)


@pytest.fixture
def shared_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """The app in shared mode, with a made-up Supabase and the test's own database."""
    engine = db.get_engine()
    monkeypatch.setattr(db, "get_engine", lambda: engine)
    monkeypatch.delenv(settings.LOCAL_VARIABLE)
    monkeypatch.setenv("DATABASE_URL", DATABASE_URL)
    monkeypatch.setenv("SUPABASE_URL", SUPABASE_URL)
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_made-up")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_made-up")
    monkeypatch.setenv("MANAGER_EMAIL", MANAGER_EMAIL)
    # npm start leaves a real build behind, which would answer every page's address.
    monkeypatch.setattr(web, "DIST", tmp_path / "not-built")
    use_keys(monkeypatch, PUBLISHED)
    return TestClient(app)


def token(key=KEY, kid: str = "key-1", algorithm: str = "ES256", **changed) -> str:
    claims = {
        "sub": "user-1",
        "email": "ann@example.com",
        "aud": "authenticated",
        "iss": f"{SUPABASE_URL}/auth/v1",
        # From the clock the app uses, so a test that stops it stops its tokens too.
        "iat": int(db.utc_now().replace(tzinfo=UTC).timestamp()),
        "exp": int(time.time()) + 3600,
        "is_anonymous": False,
    } | changed
    claims = {name: value for name, value in claims.items() if value is not None}
    return jwt.encode(claims, key, algorithm=algorithm, headers={"kid": kid})


def bearer(value: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {value}"}


def api_routes() -> list[tuple[str, str]]:
    """Every route under /api, with 1 for each id."""
    return [
        (method.upper(), path.replace("{record_type}", "deal").replace("{", "").replace("}", ""))
        for path, operations in app.openapi()["paths"].items()
        if path.startswith("/api")
        for method in operations
    ]


def add_person(**fields) -> None:
    """Add a row for the person in token(), unless the fields say otherwise."""
    now = db.utc_now()
    person = {
        "auth_id": "user-1",
        "email": "ann@example.com",
        "role": "rep",
        "must_change_password": False,
        "created_at": now,
        "updated_at": now,
    }
    with db.get_engine().begin() as conn:
        conn.execute(tables.people.insert().values(person | fields))


def all_people() -> list[Row]:
    with db.get_engine().connect() as conn:
        return list(conn.execute(select(tables.people).order_by(tables.people.c.id)))


def someone(conn: Connection) -> int:
    """Who the tests below save as: local mode's made-up user, added if they're not there yet."""
    made_up = select(tables.people.c.id).where(tables.people.c.auth_id == auth.LOCAL_AUTH_ID)
    found = conn.execute(made_up).scalar()
    if found is not None:
        return found
    now = db.utc_now()
    row = {
        "auth_id": auth.LOCAL_AUTH_ID,
        "email": auth.LOCAL_EMAIL,
        "role": "manager",
        "must_change_password": False,
        "created_at": now,
        "updated_at": now,
    }
    return conn.execute(
        tables.people.insert().values(row).returning(tables.people.c.id)
    ).scalar_one()


def make_org(conn: Connection, **fields) -> int:
    fields.setdefault("name", f"Org {next(_names)}")
    organization_id = organizations.create_organization(
        conn, OrganizationCreate(**fields), someone(conn)
    )
    conn.commit()
    return organization_id


def make_contact(conn: Connection, organization_id: int | None = None, **fields) -> int:
    fields.setdefault("name", f"Contact {next(_names)}")
    organization_id = organization_id or make_org(conn)
    contact_id = contacts.create_contact(
        conn, ContactCreate(organization_id=organization_id, **fields), someone(conn)
    )
    conn.commit()
    return contact_id


def make_deal(
    conn: Connection,
    organization_id: int | None = None,
    contact_id: int | None = None,
    today: date = TODAY,
    created_at: datetime | None = None,
    **fields,
) -> int:
    """Add a deal, making its organization and main contact when they're not given."""
    if organization_id is None:
        organization_id = make_org(conn)
    if contact_id is None:
        contact_id = make_contact(conn, organization_id)
    fields.setdefault("name", f"Deal {next(_names)}")
    fields.setdefault("value_usd", 10_000)
    deal_id = deals.create_deal(
        conn,
        DealCreate(organization_id=organization_id, contact_id=contact_id, **fields),
        today,
        someone(conn),
    )
    if created_at is not None:
        conn.execute(
            crm_tables.deals.update()
            .where(crm_tables.deals.c.id == deal_id)
            .values(created_at=created_at)
        )
    conn.commit()
    return deal_id


def make_activity(conn: Connection, **fields) -> int:
    fields.setdefault("type", "note")
    fields.setdefault("description", f"Activity {next(_names)}")
    activity_id = activities.create_activity(
        conn, ActivityCreate(**fields), Clock(None), someone(conn)
    )
    conn.commit()
    return activity_id


# A team, for the tests that change people and passwords


@dataclass
class FakeSignIns:
    """Records each call, and can fail or do something while it's being called."""

    calls: list[tuple[str, tuple[str, ...]]] = field(default_factory=list)
    failing: set[str] = field(default_factory=set)
    during: dict[str, Callable[[], object]] = field(default_factory=dict)

    def _called(self, name: str, *given: str) -> None:
        self.calls.append((name, given))
        if name in self.during:
            self.during[name]()
        if name in self.failing:
            raise SignInError()

    def named(self, name: str) -> list[tuple[str, ...]]:
        """What each call of this name was given."""
        return [given for called, given in self.calls if called == name]

    def create(self, email: str, password: str) -> str:
        self._called("create", email, password)
        return f"made-for-{email}"[:36]  # as long as a real one, and Postgres checks

    def set_password(self, auth_id: str, password: str) -> None:
        self._called("set_password", auth_id, password)

    def delete(self, auth_id: str) -> None:
        self._called("delete", auth_id)

    def check_password(self, auth_id: str, email: str, password: str) -> bool:
        self._called("check_password", auth_id, email, password)
        return password == RIGHT

    def choose_password(self, token: str, current: str, password: str) -> None:
        self._called("choose_password", token, current, password)

    def sign_out_everywhere(self, token: str) -> None:
        self._called("sign_out_everywhere", token)


@dataclass
class StoppedClock:
    """The server's clock, stopped until a test moves it on."""

    moment: datetime

    def utc_now(self) -> datetime:
        return self.moment

    def move_on(self, seconds: int) -> None:
        self.moment += timedelta(seconds=seconds)

    def token_time(self) -> int:
        """Now as a token has it: in whole seconds."""
        return int(self.moment.replace(tzinfo=UTC).timestamp())


@pytest.fixture
def fake(monkeypatch) -> FakeSignIns:
    service = FakeSignIns()
    monkeypatch.setattr(sign_ins, "client", lambda: service)
    return service


@pytest.fixture
def clock(monkeypatch) -> StoppedClock:
    """Stops the server's clock. A file whose tests sign people out uses it for all of them.

    With a running one, a token made just after a sign-out would be newer than it whenever a
    second ticked over in between.
    """
    # Half past a second, so a token's time is always rounded down.
    start = datetime.fromtimestamp(math.floor(time.time()) + 0.5, UTC).replace(tzinfo=None)
    stopped = StoppedClock(start)
    monkeypatch.setattr(db, "utc_now", stopped.utc_now)
    return stopped


@pytest.fixture
def team(shared_client, fake) -> Iterator[None]:
    """Mia, a manager, and Sam, a rep."""
    add_person(auth_id="mia", email="mia@example.com", name="Mia Cole", role="manager")
    add_person(auth_id="sam", email="sam@example.com", name="Sam Ortiz")
    yield


@pytest.fixture
def ask(shared_client, team) -> Callable:
    """Send a request as Mia with her right password, unless told otherwise."""

    def send(method: str, path: str, body: dict | None = None, *, who=MIA_TOKEN, password=RIGHT):
        sent = {"your_password": password} | (body or {})
        return shared_client.request(method, path, json=sent, headers=bearer(token(**who)))

    return send


@pytest.fixture
def choose(shared_client, team) -> Callable:
    """Send Sam's new password with his right one, unless told otherwise."""

    def send(*, who=SAM_TOKEN, current=RIGHT, password=CHOSEN):
        body = {"current_password": current, "password": password}
        return shared_client.post("/api/me/password", json=body, headers=bearer(token(**who)))

    return send


@pytest.fixture
def after_the_check(monkeypatch) -> Callable:
    """Do something once a password has been found right, before that request saves anything."""
    check = people.confirm_password

    def arrange(happens: Callable[[], object]) -> None:
        def check_then_wait(*given) -> None:
            check(*given)
            happens()

        monkeypatch.setattr(people, "confirm_password", check_then_wait)

    return arrange


def person(person_id: int) -> Row:
    return next(row for row in all_people() if row.id == person_id)


def change(person_id: int, **values) -> None:
    with db.get_engine().begin() as conn:
        conn.execute(update(tables.people).where(tables.people.c.id == person_id).values(**values))


def version() -> int:
    with db.get_engine().connect() as conn:
        return conn.execute(select(tables.changes.c.version)).scalar_one()


def apart_from_the_count() -> list[dict]:
    """Every row, without the count of wrong passwords."""
    return [
        {name: value for name, value in row._mapping.items() if name != "wrong_passwords"}
        for row in all_people()
    ]


def is_let_in(client, who: dict, **changed) -> bool:
    response = client.get("/api/deals", headers=bearer(token(**(who | changed))))
    assert response.status_code in (200, 401)
    return response.status_code == 200


def assert_refused(response, field_name: str, message: str) -> None:
    assert response.status_code == 422
    assert response.json() == {
        "detail": "Check the fields marked.",
        "errors": {field_name: message},
    }
