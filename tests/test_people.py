"""Managers changing people, and everyone choosing their own password (R34 to R36)."""

import logging
import math
import re
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from threading import Barrier

import pytest
from conftest import REFUSED, add_person, all_people, bearer, token
from fastapi import HTTPException
from sqlalchemy import Row, inspect, select, update

from backend import auth, db, people, sign_ins
from backend.schemas import PasswordChoice, PersonUpdate
from backend.sign_ins import SignInError
from backend.tables import changes
from backend.tables import people as people_table

RIGHT = "Made-up-pass-1"
WRONG = "Made-up-guess-2"
CHOSEN = "Made-up-choice-3"
PASSWORD_PATTERN = r"\w{4}-\w{4}-\w{4}"
UNREACHABLE = "Couldn't reach the sign-in service. Try again in a moment."
EMAIL_IN_USE = (
    "Someone with this email already has a sign-in. If they're not listed here, "
    "they will be once they sign in."
)
NOT_YOURSELF = "You can't remove yourself or change your own role. Another manager can."
LAST_MANAGER = "Accountable needs at least one manager."
TOO_SHORT = "Use at least 8 characters."

# In the order the fixture adds them.
MIA, SAM = 1, 2
MIA_TOKEN = {"sub": "mia", "email": "mia@example.com", "session_id": "mias-browser"}
SAM_TOKEN = {"sub": "sam", "email": "sam@example.com", "session_id": "sams-browser"}

NEW_PERSON = {"name": "Lee Park", "email": "lee@example.com", "role": "rep"}
CHANGES = [
    pytest.param("POST", "/api/people", NEW_PERSON, id="add"),
    pytest.param("PATCH", f"/api/people/{SAM}", {"name": "Samuel", "role": "manager"}, id="edit"),
    pytest.param("POST", f"/api/people/{SAM}/reset", {}, id="reset"),
    pytest.param("POST", f"/api/people/{SAM}/remove", {}, id="remove"),
]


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
class Clock:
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


# For every test here: with a running clock, a token made just after a sign-out would be newer
# than it whenever a second ticked over in between.
@pytest.fixture(autouse=True)
def clock(monkeypatch) -> Clock:
    # Half past a second, so a token's time is always rounded down.
    start = datetime.fromtimestamp(math.floor(time.time()) + 0.5, UTC).replace(tzinfo=None)
    stopped = Clock(start)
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
        conn.execute(update(people_table).where(people_table.c.id == person_id).values(**values))


def version() -> int:
    with db.get_engine().connect() as conn:
        return conn.execute(select(changes.c.version)).scalar_one()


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


# Who may


@pytest.mark.parametrize(
    ("method", "path", "body"), [pytest.param("GET", "/api/people", {}, id="list"), *CHANGES]
)
def test_a_rep_is_refused_even_with_the_right_password(ask, fake, method, path, body) -> None:
    response = ask(method, path, body, who=SAM_TOKEN)
    assert response.status_code == 403
    assert response.json() == {"detail": "Only a manager can do this."}
    assert fake.calls == []


def test_a_manager_who_must_choose_a_password_is_refused(shared_client, team) -> None:
    change(MIA, must_change_password=True)
    response = shared_client.get("/api/people", headers=bearer(token(**MIA_TOKEN)))
    assert response.status_code == 403
    assert response.json() == {"detail": "Choose your own password first."}


# The manager's own password


@pytest.mark.parametrize(("method", "path", "body"), CHANGES)
@pytest.mark.parametrize("password", ["", "   ", None, 12345678, ["x"], {"x": "y"}, True])
def test_a_blank_password_is_not_a_guess(ask, fake, method, path, body, password) -> None:
    before = all_people()
    assert_refused(ask(method, path, body, password=password), "your_password", "Required.")
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


@pytest.mark.parametrize(("method", "path", "body"), CHANGES)
@pytest.mark.parametrize("left_out", ["the password", "the body", "the object"])
def test_a_missing_password_is_not_a_guess(
    shared_client, team, fake, method, path, body, left_out
) -> None:
    sent = {"the password": body, "the body": None, "the object": [RIGHT]}[left_out]
    before = all_people()
    response = shared_client.request(method, path, json=sent, headers=bearer(token(**MIA_TOKEN)))
    assert_refused(response, "your_password", "Required.")
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


def test_a_body_that_is_not_json_is_refused(shared_client, team, fake) -> None:
    headers = bearer(token(**MIA_TOKEN)) | {"Content-Type": "application/json"}
    response = shared_client.post(f"/api/people/{SAM}/remove", content=b"\xff{", headers=headers)
    assert_refused(response, "your_password", "Required.")
    assert fake.calls == []


@pytest.mark.parametrize("action", ["reset", "remove"])
@pytest.mark.parametrize("opening", [b"[", b'{"your_password":'])
def test_a_deeply_nested_body_is_refused(shared_client, team, fake, action, opening) -> None:
    headers = bearer(token(**MIA_TOKEN)) | {"Content-Type": "application/json"}
    path = f"/api/people/{SAM}/{action}"
    response = shared_client.post(path, content=opening * 100_000, headers=headers)
    assert_refused(response, "your_password", "Required.")
    assert fake.calls == []


@pytest.mark.parametrize(("method", "path", "body"), CHANGES)
def test_a_wrong_password_changes_nothing(ask, fake, method, path, body) -> None:
    before = apart_from_the_count()
    response = ask(method, path, body, password=WRONG)
    assert_refused(response, "your_password", "Wrong password.")
    assert apart_from_the_count() == before
    assert person(MIA).wrong_passwords == 1
    assert version() == 0
    assert fake.calls == [("check_password", ("mia", "mia@example.com", WRONG))]


def test_a_right_password_sets_the_count_back(ask) -> None:
    for _ in range(people.MAX_WRONG_PASSWORDS - 1):
        assert ask("POST", f"/api/people/{SAM}/reset", password=WRONG).status_code == 422
    assert person(MIA).wrong_passwords == 4
    assert ask("PATCH", f"/api/people/{SAM}", {"name": "Samuel"}).status_code == 200
    assert person(MIA).wrong_passwords == 0
    assert ask("GET", "/api/people").status_code == 200


@pytest.mark.parametrize("supabase_answers", [True, False])
def test_five_wrong_passwords_sign_out_everywhere(
    ask, shared_client, fake, supabase_answers
) -> None:
    if not supabase_answers:
        fake.failing = {"sign_out_everywhere"}
    change(MIA, kept_session=MIA_TOKEN["session_id"], signed_out_at=datetime(2026, 1, 1))
    for method, path, body in [param.values for param in CHANGES]:  # the count is across routes
        assert ask(method, path, body, password=WRONG).status_code == 422
    last = ask("POST", f"/api/people/{SAM}/reset", password=WRONG)
    assert (last.status_code, last.json()) == (401, {"detail": REFUSED})
    assert not is_let_in(shared_client, MIA_TOKEN)
    assert len(fake.named("sign_out_everywhere")) == 1
    mia = person(MIA)
    assert (mia.wrong_passwords, mia.kept_session) == (0, None)
    assert mia.signed_out_at > datetime(2026, 1, 1)
    assert version() == 0
    # The right password doesn't help a page that's been signed out.
    assert ask("POST", f"/api/people/{SAM}/reset").status_code == 401
    assert fake.named("set_password") == []


def test_signing_out_uses_the_persons_own_token(shared_client, team, fake) -> None:
    value = token(**MIA_TOKEN)
    for _ in range(people.MAX_WRONG_PASSWORDS):
        shared_client.post(
            f"/api/people/{SAM}/reset", json={"your_password": WRONG}, headers=bearer(value)
        )
    assert fake.named("sign_out_everywhere") == [(value,)]


def test_guesses_sent_together_are_all_counted(ask, fake) -> None:
    guesses = 10
    fake.during["check_password"] = Barrier(guesses, timeout=5).wait
    with ThreadPoolExecutor(guesses) as pool:
        answers = pool.map(
            lambda _: ask("POST", f"/api/people/{SAM}/reset", password=WRONG).status_code,
            range(guesses),
        )
        assert sorted(answers) == [401] * 6 + [422] * 4
    # The ones after the fifth aren't held against the person when they sign in again.
    assert person(MIA).wrong_passwords == 0
    assert len(fake.named("sign_out_everywhere")) == 1


@pytest.mark.parametrize("password", [RIGHT, WRONG])
@pytest.mark.parametrize("column", ["signed_out_at", "removed_at"])
def test_someone_signed_out_during_the_check_is_refused(ask, fake, column, password) -> None:
    fake.during["check_password"] = lambda: change(MIA, **{column: db.utc_now()})
    response = ask("POST", f"/api/people/{SAM}/reset", password=password)
    assert (response.status_code, response.json()) == (401, {"detail": REFUSED})
    assert fake.named("set_password") == []
    assert person(MIA).wrong_passwords == 0


def test_a_check_that_fails_is_not_a_wrong_password(ask, fake) -> None:
    fake.failing = {"check_password"}
    before = all_people()
    response = ask("POST", f"/api/people/{SAM}/reset", password=WRONG)
    assert (response.status_code, response.json()) == (503, {"detail": UNREACHABLE})
    assert all_people() == before


@pytest.mark.parametrize("route", ["people", "own password"])
def test_a_slow_check_does_not_hold_up_other_saves(ask, choose, fake, route) -> None:
    def save() -> None:
        with db.get_engine().begin() as conn:
            db.record_change(conn)

    fake.during["check_password"] = save
    if route == "people":
        assert ask("PATCH", f"/api/people/{SAM}", {"name": "Samuel"}).status_code == 200
    else:
        assert choose().status_code == 204
    assert version() == 2


def test_guessing_stops_before_supabase_is_asked_to_sign_out(ask, shared_client, fake) -> None:
    let_in = []
    fake.during["sign_out_everywhere"] = lambda: let_in.append(is_let_in(shared_client, MIA_TOKEN))
    for _ in range(people.MAX_WRONG_PASSWORDS):
        ask("POST", f"/api/people/{SAM}/reset", password=WRONG)
    assert let_in == [False]


def test_a_sign_in_renewed_while_being_signed_out_is_refused(
    ask, shared_client, fake, clock
) -> None:
    renewed = []

    def renew() -> None:
        clock.move_on(2)
        renewed.append(clock.token_time())

    fake.during["sign_out_everywhere"] = renew
    for _ in range(people.MAX_WRONG_PASSWORDS):
        ask("POST", f"/api/people/{SAM}/reset", password=WRONG)
    assert not is_let_in(shared_client, MIA_TOKEN, iat=renewed[0])
    assert is_let_in(shared_client, MIA_TOKEN, iat=renewed[0] + 1)


# Listing


def test_people_are_listed_by_name_then_email(ask) -> None:
    add_person(auth_id="b", email="b@example.com", name="Ann Lee", must_change_password=True)
    add_person(auth_id="a", email="a@example.com", name="Ann Lee")
    add_person(auth_id="gone", email="gone@example.com", name="Al Gone", removed_at=db.utc_now())
    listed = ask("GET", "/api/people").json()
    assert [row["email"] for row in listed] == [
        "a@example.com",
        "b@example.com",
        "mia@example.com",
        "sam@example.com",
    ]
    assert listed[1] == {
        "id": 3,
        "name": "Ann Lee",
        "email": "b@example.com",
        "role": "rep",
        "must_change_password": True,
    }


def test_listing_needs_no_password_and_is_not_a_save(shared_client, team, fake) -> None:
    response = shared_client.get("/api/people", headers=bearer(token(**MIA_TOKEN)))
    assert response.status_code == 200
    assert version() == 0
    assert fake.calls == []


# Adding


def test_adding_someone(ask, fake) -> None:
    response = ask("POST", "/api/people", NEW_PERSON | {"name": " Lee Park "})
    assert response.status_code == 201
    assert response.headers["Cache-Control"] == "no-store"
    answer = response.json()
    lee = all_people()[-1]
    assert answer["person"] == NEW_PERSON | {"id": lee.id, "must_change_password": True}
    assert re.fullmatch(PASSWORD_PATTERN, answer["temporary_password"])
    assert fake.named("create") == [("lee@example.com", answer["temporary_password"])]
    assert (lee.auth_id, lee.name) == ("made-for-lee@example.com", "Lee Park")
    assert (lee.must_change_password, lee.wrong_passwords, lee.signed_out_at) == (True, 0, None)
    assert answer["person"] in ask("GET", "/api/people").json()
    assert version() == 1


def test_an_email_is_tidied(ask, fake) -> None:
    body = NEW_PERSON | {"email": " Lee@Example.com "}
    assert ask("POST", "/api/people", body).json()["person"]["email"] == "lee@example.com"
    assert all_people()[-1].email == "lee@example.com"
    assert fake.named("create")[0][0] == "lee@example.com"


@pytest.mark.parametrize(
    "email",
    [
        "sam",
        "sam@",
        "@example.com",
        "sam@example",
        "sam@example..com",
        "sam@@example.com",
        "sam o@example.com",
        "sam@exam\u0000ple.com",
        "Sam <sam@example.com>",
        "s" * 309 + "@example.com",  # 321 characters, one more than fits
    ],
)
def test_an_email_that_is_not_one_is_refused(ask, fake, email) -> None:
    response = ask("POST", "/api/people", NEW_PERSON | {"email": email})
    assert_refused(response, "email", "Enter an email address.")
    assert fake.named("create") == []
    assert version() == 0


def test_the_longest_email_fits(ask) -> None:
    email = "s" * 308 + "@example.com"
    assert ask("POST", "/api/people", NEW_PERSON | {"email": email}).status_code == 201
    with db.get_engine().connect() as conn:
        columns = {column["name"]: column["type"] for column in inspect(conn).get_columns("people")}
    # SQLite doesn't hold an email to the column's length, but Postgres does.
    assert str(columns["email"]) == f"VARCHAR({len(email)})"


@pytest.mark.parametrize("email", ["sam@example.com", "SAM@example.com"])
@pytest.mark.parametrize("stored", ["sam@example.com", "Sam@Example.com"])
def test_an_email_already_listed_is_refused(ask, fake, email, stored) -> None:
    change(SAM, email=stored)
    response = ask("POST", "/api/people", NEW_PERSON | {"email": email})
    assert_refused(response, "email", EMAIL_IN_USE)
    assert fake.named("create") == []
    assert len(all_people()) == 2


def test_an_email_supabase_already_has_is_refused(ask, fake) -> None:
    def refuse() -> None:
        raise SignInError(EMAIL_IN_USE, "email")

    fake.during["create"] = refuse
    assert_refused(ask("POST", "/api/people", NEW_PERSON), "email", EMAIL_IN_USE)
    assert len(all_people()) == 2
    assert version() == 0


def test_a_removed_persons_email_can_be_used_again(ask) -> None:
    assert ask("POST", f"/api/people/{SAM}/remove").status_code == 204
    again = ask("POST", "/api/people", NEW_PERSON | {"email": "sam@example.com"})
    assert again.status_code == 201
    assert again.json()["person"]["id"] != SAM


@pytest.mark.parametrize(
    ("field_name", "value", "message"),
    [
        ("name", "", "Required."),
        ("name", "  ", "Required."),
        ("name", None, "Required."),
        ("name", "x" * 201, "String should have at most 200 characters"),
        ("email", "", "Required."),
        ("email", "  ", "Required."),
        ("email", None, "Required."),
        ("role", None, "Required."),
        ("role", "owner", "Input should be 'manager' or 'rep'"),
    ],
)
def test_a_field_that_breaks_a_rule_is_refused(ask, fake, field_name, value, message) -> None:
    response = ask("POST", "/api/people", NEW_PERSON | {field_name: value})
    assert_refused(response, field_name, message)
    assert fake.named("create") == []


@pytest.mark.parametrize("field_name", ["name", "email", "role"])
def test_a_missing_field_is_refused_without_repeating_the_password(ask, field_name) -> None:
    body = {name: value for name, value in NEW_PERSON.items() if name != field_name}
    response = ask("POST", "/api/people", body)
    assert_refused(response, field_name, "Required.")
    assert RIGHT not in response.text


@pytest.mark.parametrize(("method", "path", "body"), CHANGES[:2])
def test_a_name_postgres_cannot_store_is_refused(ask, fake, method, path, body) -> None:
    response = ask(method, path, body | {"name": "Lee\u0000"})
    assert_refused(response, "name", "Use letters, numbers and symbols only.")
    assert fake.named("create") == []


# Editing


def test_editing_someone(ask, shared_client) -> None:
    response = ask("PATCH", f"/api/people/{SAM}", {"name": " Samuel ", "role": "manager"})
    assert response.status_code == 200
    assert response.json() == {
        "id": SAM,
        "name": "Samuel",
        "email": "sam@example.com",
        "role": "manager",
        "must_change_password": False,
    }
    assert (person(SAM).name, person(SAM).role) == ("Samuel", "manager")
    assert version() == 1
    # The new role counts on their very next request.
    assert shared_client.get("/api/people", headers=bearer(token(**SAM_TOKEN))).status_code == 200


def test_editing_one_field_leaves_the_other(ask) -> None:
    assert ask("PATCH", f"/api/people/{SAM}", {"role": "manager"}).json()["name"] == "Sam Ortiz"
    assert ask("PATCH", f"/api/people/{SAM}", {"name": "Samuel"}).json()["role"] == "manager"


@pytest.mark.parametrize("name", ["", "  ", None])
def test_a_name_cannot_be_blanked(ask, name) -> None:
    assert_refused(ask("PATCH", f"/api/people/{SAM}", {"name": name}), "name", "Required.")
    assert person(SAM).name == "Sam Ortiz"


def test_an_email_cannot_be_edited(ask) -> None:
    response = ask("PATCH", f"/api/people/{SAM}", {"email": "thief@example.com"})
    assert response.status_code == 422
    assert person(SAM).email == "sam@example.com"


def test_a_manager_can_change_their_own_name(ask) -> None:
    # The form sends the role too, even though it can't be changed there.
    response = ask("PATCH", f"/api/people/{MIA}", {"name": "Mia Reed", "role": "manager"})
    assert response.status_code == 200
    assert person(MIA).name == "Mia Reed"


def test_a_manager_cannot_change_their_own_role(ask) -> None:
    add_person(auth_id="dana", email="dana@example.com", role="manager")
    response = ask("PATCH", f"/api/people/{MIA}", {"name": "Mia Reed", "role": "rep"})
    assert (response.status_code, response.json()) == (409, {"detail": NOT_YOURSELF})
    assert (person(MIA).name, person(MIA).role) == ("Mia Cole", "manager")


# Resetting


def test_resetting_someone(ask, shared_client, fake, clock) -> None:
    change(SAM, kept_session=SAM_TOKEN["session_id"], wrong_passwords=3)
    assert is_let_in(shared_client, SAM_TOKEN)
    response = ask("POST", f"/api/people/{SAM}/reset")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    answer = response.json()
    assert answer["person"] == {
        "id": SAM,
        "name": "Sam Ortiz",
        "email": "sam@example.com",
        "role": "rep",
        "must_change_password": True,
    }
    assert re.fullmatch(PASSWORD_PATTERN, answer["temporary_password"])
    assert fake.named("set_password") == [("sam", answer["temporary_password"])]
    sam = person(SAM)
    assert (sam.must_change_password, sam.kept_session, sam.wrong_passwords) == (True, None, 0)
    assert sam.signed_out_at == clock.moment
    assert not is_let_in(shared_client, SAM_TOKEN, iat=clock.token_time())
    assert version() == 1


def test_a_sign_in_renewed_during_a_reset_is_refused(ask, shared_client, fake, clock) -> None:
    renewed = []

    def renew() -> None:
        clock.move_on(2)
        renewed.append(clock.token_time())

    fake.during["set_password"] = renew
    assert ask("POST", f"/api/people/{SAM}/reset").status_code == 200
    assert not is_let_in(shared_client, SAM_TOKEN, iat=renewed[0])
    # One from the next second is let in, though only as far as choosing a password.
    new_sign_in = bearer(token(**SAM_TOKEN, iat=renewed[0] + 1))
    assert shared_client.get("/api/deals", headers=new_sign_in).status_code == 403


def test_resetting_yourself_is_refused(ask, fake) -> None:
    before = all_people()
    response = ask("POST", f"/api/people/{MIA}/reset")
    assert response.status_code == 409
    assert response.json() == {"detail": "Use Change password for your own."}
    assert all_people() == before
    assert fake.named("set_password") == []


# Removing


def test_removing_someone(ask, shared_client, fake, clock) -> None:
    change(SAM, kept_session=SAM_TOKEN["session_id"])
    assert is_let_in(shared_client, SAM_TOKEN)
    response = ask("POST", f"/api/people/{SAM}/remove")
    assert (response.status_code, response.content) == (204, b"")
    sam = person(SAM)
    assert (sam.removed_at, sam.signed_out_at) == (clock.moment, clock.moment)
    assert sam.kept_session is None
    assert fake.named("delete") == [("sam",)]
    assert [row["id"] for row in ask("GET", "/api/people").json()] == [MIA]
    assert not is_let_in(shared_client, SAM_TOKEN)
    assert not is_let_in(shared_client, SAM_TOKEN, iat=int(time.time()) + 5)
    assert version() == 1


def test_removing_yourself_is_refused(ask, fake) -> None:
    add_person(auth_id="dana", email="dana@example.com", role="manager")
    response = ask("POST", f"/api/people/{MIA}/remove")
    assert (response.status_code, response.json()) == (409, {"detail": NOT_YOURSELF})
    assert person(MIA).removed_at is None
    assert fake.named("delete") == []


@pytest.mark.parametrize("take_away", ["remove", "make a rep"])
def test_the_last_manager_cannot_be_taken_away(team, fake, take_away) -> None:
    """Dana passed every check, and then Mia removed her just before Dana's own change."""
    add_person(auth_id="dana", email="dana@example.com", role="manager")
    dana = auth.signed_in_person(f"Bearer {token(sub='dana', email='dana@example.com')}")
    change(dana.id, removed_at=db.utc_now())
    with db.get_engine().begin() as conn, pytest.raises(HTTPException) as refused:
        if take_away == "remove":
            people.remove_person(conn, dana, MIA)
        else:
            data = PersonUpdate(your_password=RIGHT, role="rep")
            people.update_person(conn, dana, MIA, data)
    assert (refused.value.status_code, refused.value.detail) == (409, LAST_MANAGER)
    assert (person(MIA).removed_at, person(MIA).role) == (None, "manager")
    assert fake.named("delete") == []


def test_another_manager_can_be_taken_away(ask) -> None:
    change(SAM, role="manager")
    assert ask("PATCH", f"/api/people/{SAM}", {"role": "rep"}).status_code == 200
    change(SAM, role="manager")
    assert ask("POST", f"/api/people/{SAM}/remove").status_code == 204


# Who's signed in


@pytest.mark.parametrize("must_choose", [True, False])
def test_me_says_who_is_signed_in(shared_client, team, fake, must_choose) -> None:
    change(SAM, must_change_password=must_choose)
    response = shared_client.get("/api/me", headers=bearer(token(**SAM_TOKEN)))
    assert response.status_code == 200
    assert response.json() == {
        "id": SAM,
        "name": "Sam Ortiz",
        "email": "sam@example.com",
        "role": "rep",
        "must_change_password": must_choose,
    }
    assert fake.calls == []
    assert version() == 0


# Choosing a password


@pytest.mark.parametrize("must_choose", [True, False])
def test_choosing_a_password(shared_client, team, fake, clock, must_choose) -> None:
    change(SAM, must_change_password=must_choose, wrong_passwords=3)
    this_browser = token(**SAM_TOKEN)
    body = {"current_password": RIGHT, "password": CHOSEN}
    response = shared_client.post("/api/me/password", json=body, headers=bearer(this_browser))
    assert (response.status_code, response.content) == (204, b"")
    assert fake.calls == [
        ("check_password", ("sam", "sam@example.com", RIGHT)),
        ("choose_password", (this_browser, RIGHT, CHOSEN)),
    ]
    sam = person(SAM)
    assert (sam.must_change_password, sam.wrong_passwords) == (False, 0)
    assert (sam.kept_session, sam.signed_out_at) == ("sams-browser", clock.moment)
    assert version() == 1
    assert shared_client.get("/api/deals", headers=bearer(this_browser)).status_code == 200
    assert not is_let_in(shared_client, SAM_TOKEN, session_id="a-stolen-laptop")


def test_a_manager_can_change_their_own_password(choose, shared_client, fake) -> None:
    assert choose(who=MIA_TOKEN).status_code == 204
    assert is_let_in(shared_client, MIA_TOKEN)
    assert person(MIA).kept_session == "mias-browser"
    assert person(SAM).signed_out_at is None


def test_a_sign_in_renewed_during_a_change_of_password_is_refused(
    choose, shared_client, fake, clock
) -> None:
    renewed = []

    def renew() -> None:
        clock.move_on(2)
        renewed.append(clock.token_time())

    fake.during["choose_password"] = renew
    assert choose().status_code == 204
    assert not is_let_in(shared_client, SAM_TOKEN, session_id="a-stolen-laptop", iat=renewed[0])
    assert is_let_in(shared_client, SAM_TOKEN, iat=renewed[0])


@pytest.mark.parametrize("session_id", [None, ""])
def test_a_sign_in_with_no_session_keeps_none(choose, shared_client, session_id) -> None:
    who = SAM_TOKEN | {"session_id": session_id}
    assert choose(who=who).status_code == 204
    assert person(SAM).kept_session is None
    assert not is_let_in(shared_client, who)


@pytest.mark.parametrize("current", ["", "   ", None])
def test_a_blank_current_password_is_not_a_guess(choose, fake, current) -> None:
    before = all_people()
    assert_refused(choose(current=current), "current_password", "Required.")
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


def test_missing_passwords_are_not_a_guess(shared_client, team, fake) -> None:
    before = all_people()
    headers = bearer(token(**SAM_TOKEN))
    response = shared_client.post("/api/me/password", json={}, headers=headers)
    assert response.status_code == 422
    assert response.json()["errors"] == {"current_password": "Required.", "password": "Required."}
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


def test_a_wrong_current_password_changes_nothing(choose, fake) -> None:
    change(SAM, must_change_password=True)
    before = apart_from_the_count()
    assert_refused(choose(current=WRONG), "current_password", "Wrong password.")
    assert apart_from_the_count() == before
    assert person(SAM).wrong_passwords == 1
    assert version() == 0
    assert fake.calls == [("check_password", ("sam", "sam@example.com", WRONG))]


def test_a_wrong_current_password_counts_towards_the_five(ask, choose, shared_client, fake) -> None:
    for _ in range(people.MAX_WRONG_PASSWORDS - 1):  # the count is shared with the people routes
        assert ask("POST", f"/api/people/{SAM}/reset", password=WRONG).status_code == 422
    last = choose(who=MIA_TOKEN, current=WRONG)
    assert (last.status_code, last.json()) == (401, {"detail": REFUSED})
    assert not is_let_in(shared_client, MIA_TOKEN)
    assert choose(who=MIA_TOKEN).status_code == 401
    assert fake.named("choose_password") == []


@pytest.mark.parametrize("password", ["short-7", " " * 7, " " * 12])
def test_a_password_too_short_is_refused_before_supabase_is_asked(choose, fake, password) -> None:
    before = all_people()
    # With a wrong current one too, so a typing slip can't use up a guess.
    assert_refused(choose(current=WRONG, password=password), "password", TOO_SHORT)
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


def test_eight_characters_are_enough(choose) -> None:
    assert choose(password="eight-ch").status_code == 204


@pytest.mark.parametrize("code", ["same_password", "weak_password"])
def test_a_password_supabase_refuses_is_not_saved(choose, fake, code) -> None:
    field_name, message = sign_ins.KNOWN_ERRORS[code]

    def refuse() -> None:
        raise SignInError(message, field_name)

    fake.during["choose_password"] = refuse
    change(SAM, must_change_password=True)
    before = all_people()
    assert_refused(choose(), "password", message)
    assert all_people() == before
    assert version() == 0


def test_no_password_is_chosen_when_supabase_does_not_answer(choose, fake) -> None:
    fake.failing = {"choose_password"}
    change(SAM, must_change_password=True)
    before = all_people()
    response = choose()
    assert (response.status_code, response.json()) == (503, {"detail": UNREACHABLE})
    assert all_people() == before
    assert version() == 0


def test_a_chosen_password_is_never_logged_stored_or_repeated(choose, caplog) -> None:
    caplog.set_level(logging.DEBUG)
    answers = [
        choose(current=WRONG),
        choose(password="short-7"),
        choose(password=[CHOSEN]),
        choose(current={"x": RIGHT}),
        choose(),
    ]
    assert [answer.status_code for answer in answers] == [422, 422, 422, 422, 204]
    printed = repr(PasswordChoice(current_password=RIGHT, password=CHOSEN))
    everything = caplog.text + str(all_people()) + printed + "".join(a.text for a in answers)
    for password in (RIGHT, WRONG, CHOSEN, "short-7"):
        assert password not in everything


def test_the_made_up_user_can_change_their_password_and_stay(client) -> None:
    body = {"current_password": "anything", "password": CHOSEN}
    for _ in range(2):
        assert client.post("/api/me/password", json=body).status_code == 204
        assert client.get("/api/me").json()["email"] == auth.LOCAL_EMAIL
    wrong = client.post("/api/me/password", json=body | {"current_password": "wrong"})
    assert_refused(wrong, "current_password", "Wrong password.")


@pytest.mark.parametrize("column", ["signed_out_at", "removed_at"])
def test_no_password_is_chosen_by_someone_signed_out_meanwhile(
    choose, fake, after_the_check, column
) -> None:
    change(SAM, must_change_password=True)
    after_the_check(lambda: change(SAM, **{column: db.utc_now()}))
    response = choose()
    assert (response.status_code, response.json()) == (401, {"detail": REFUSED})
    assert person(SAM).must_change_password
    assert fake.named("choose_password") == []
    assert version() == 0


def test_a_change_of_password_under_way_does_not_undo_a_reset(
    ask, choose, shared_client, fake, after_the_check
) -> None:
    resets = []

    def reset_once() -> None:
        if not resets:  # the reset checks a password too
            resets.append(None)
            resets.append(ask("POST", f"/api/people/{SAM}/reset").status_code)

    after_the_check(reset_once)
    assert choose().status_code == 401
    assert resets == [None, 200]
    assert (person(SAM).must_change_password, person(SAM).kept_session) == (True, None)
    assert fake.named("choose_password") == []
    assert not is_let_in(shared_client, SAM_TOKEN)


def test_a_new_role_does_not_stop_a_change_of_password(choose, after_the_check) -> None:
    after_the_check(lambda: change(MIA, role="rep"))
    assert choose(who=MIA_TOKEN).status_code == 204
    assert person(MIA).role == "rep"


# Every change


@pytest.mark.parametrize(("method", "path", "body"), CHANGES)
@pytest.mark.parametrize(
    ("meanwhile", "status", "message"),
    [
        ({"removed_at": datetime(2026, 1, 1)}, 401, REFUSED),
        ({"signed_out_at": datetime(2026, 1, 1)}, 401, REFUSED),
        ({"role": "rep"}, 403, "Only a manager can do this."),
    ],
    ids=["removed", "signed out", "made a rep"],
)
def test_a_manager_who_stops_being_one_meanwhile_changes_nothing(
    ask, fake, after_the_check, method, path, body, meanwhile, status, message
) -> None:
    changed = []

    def stop_being_a_manager() -> None:
        change(MIA, **meanwhile)
        changed.extend(all_people())

    after_the_check(stop_being_a_manager)
    response = ask(method, path, body)
    assert (response.status_code, response.json()) == (status, {"detail": message})
    assert all_people() == changed
    assert version() == 0
    assert [name for name, _ in fake.calls] == ["check_password"]


def test_two_managers_cannot_remove_each_other(ask, fake, after_the_check) -> None:
    change(SAM, role="manager")
    add_person(auth_id="dana", email="dana@example.com", role="manager")  # so one is always left
    after_the_check(Barrier(2, timeout=5).wait)
    with ThreadPoolExecutor(2) as pool:
        removals = [
            pool.submit(ask, "POST", f"/api/people/{SAM}/remove", who=MIA_TOKEN),
            pool.submit(ask, "POST", f"/api/people/{MIA}/remove", who=SAM_TOKEN),
        ]
        assert sorted(removal.result().status_code for removal in removals) == [204, 401]
    assert len([row for row in all_people() if row.removed_at is not None]) == 1
    assert len(fake.named("delete")) == 1


@pytest.mark.parametrize("who", ["missing", "removed"])
@pytest.mark.parametrize(("method", "path", "body"), CHANGES[1:])
def test_an_id_that_is_not_listed_is_not_found(ask, fake, method, path, body, who) -> None:
    if who == "removed":
        change(SAM, removed_at=db.utc_now())
    else:
        path = path.replace(str(SAM), "99")
    response = ask(method, path, body)
    assert (response.status_code, response.json()) == (404, {"detail": "Person not found"})
    assert [name for name, _ in fake.calls] == ["check_password"]
    assert version() == 0


@pytest.mark.parametrize(
    ("path", "body", "call"),
    [
        ("/api/people", NEW_PERSON, "create"),
        (f"/api/people/{SAM}/reset", {}, "set_password"),
        (f"/api/people/{SAM}/remove", {}, "delete"),
    ],
)
def test_nothing_is_saved_when_supabase_does_not_answer(ask, fake, path, body, call) -> None:
    fake.failing = {call}
    before = all_people()
    response = ask("POST", path, body)
    assert (response.status_code, response.json()) == (503, {"detail": UNREACHABLE})
    assert len(fake.named(call)) == 1
    assert all_people() == before
    assert version() == 0


def test_no_password_is_logged_or_stored(ask, caplog) -> None:
    caplog.set_level(logging.DEBUG)
    added = ask("POST", "/api/people", NEW_PERSON).json()["temporary_password"]
    reset = ask("POST", f"/api/people/{SAM}/reset").json()["temporary_password"]
    ask("POST", f"/api/people/{SAM}/reset", password=WRONG)
    for password in (added, reset, RIGHT, WRONG):
        assert password not in caplog.text
        assert password not in str(all_people())


def test_local_mode_works_without_supabase(client) -> None:
    added = client.post("/api/people", json=NEW_PERSON | {"your_password": "anything"})
    assert added.status_code == 201
    wrong = client.post("/api/people", json=NEW_PERSON | {"your_password": "wrong"})
    assert_refused(wrong, "your_password", "Wrong password.")
