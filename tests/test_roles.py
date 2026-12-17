"""Who the signed-in person is, and what they may do (R33, R35, R36, Concern 19)."""

import time
from collections.abc import Callable, Generator
from concurrent.futures import ThreadPoolExecutor
from contextlib import AbstractContextManager, contextmanager
from datetime import UTC, datetime
from threading import Barrier

import pytest
from conftest import (
    MANAGER_EMAIL,
    REFUSED,
    add_person,
    all_people,
    api_routes,
    bearer,
    change,
    token,
)
from fastapi import HTTPException
from sqlalchemy import event

from backend import auth, db

CHOOSE_FIRST = "Choose your own password first."
OPEN_WHILE_CHOOSING = {("GET", "/api/me"), ("POST", "/api/me/password")}


def status(client, value: str) -> int:
    """How a route that exists answers this token."""
    return client.get("/api/deals", headers=bearer(value)).status_code


@contextmanager
def watching_statements(watcher: Callable[[str], object]) -> Generator[None]:
    """Call the watcher with each SQL statement just before it runs."""
    engine = db.get_engine()

    def before(_conn, _cursor, statement, *_) -> None:
        watcher(statement)

    event.listen(engine, "before_cursor_execute", before)
    try:
        yield
    finally:
        event.remove(engine, "before_cursor_execute", before)


def all_at_once(start_of_statement: str, calls: int) -> AbstractContextManager[None]:
    """Hold every such statement until all the calls have reached theirs."""
    everyone = Barrier(calls, timeout=5)

    def wait(statement: str) -> None:
        if statement.startswith(start_of_statement):
            everyone.wait()

    return watching_statements(wait)


def test_someone_new_becomes_a_rep(shared_client) -> None:
    assert status(shared_client, token()) == 200
    (ann,) = all_people()
    assert (ann.auth_id, ann.email, ann.name) == ("user-1", "ann@example.com", "")
    assert (ann.role, ann.must_change_password) == ("rep", False)
    assert status(shared_client, token()) == 200
    assert all_people() == [ann]


@pytest.mark.parametrize("already_a_rep", [False, True])
@pytest.mark.parametrize("email", [MANAGER_EMAIL, f" {MANAGER_EMAIL.title()} "])
def test_the_named_email_becomes_the_first_manager(shared_client, already_a_rep, email) -> None:
    if already_a_rep:
        add_person(email=email)
    assert status(shared_client, token(email=email)) == 200
    assert [person.role for person in all_people()] == ["manager"]


def test_the_named_email_changes_nothing_once_there_is_a_manager(shared_client) -> None:
    add_person(auth_id="user-2", email="mia@example.com", role="manager")
    assert status(shared_client, token(email=MANAGER_EMAIL)) == 200
    assert [person.role for person in all_people()] == ["manager", "rep"]


def test_a_removed_manager_does_not_count(shared_client) -> None:
    add_person(auth_id="user-2", email="mia@example.com", role="manager", removed_at=db.utc_now())
    assert status(shared_client, token(email=MANAGER_EMAIL)) == 200
    assert [person.role for person in all_people()] == ["manager", "manager"]


def test_a_lone_manager_whose_sign_in_was_made_again_gets_back_in(shared_client) -> None:
    """The way back in docs/STATUS.md, for the only manager who forgot their password."""
    add_person(auth_id="old-sign-in", email=MANAGER_EMAIL, name="Dana Reed", role="manager")
    made_again = token(sub="new-sign-in", email=MANAGER_EMAIL)
    people_page = "/api/people"
    assert shared_client.get(people_page, headers=bearer(made_again)).status_code == 403
    assert [person.role for person in all_people()] == ["manager", "rep"]

    (old, _) = all_people()
    change(old.id, removed_at=db.utc_now())  # by hand, in Supabase's Table Editor
    listed = shared_client.get(people_page, headers=bearer(made_again))
    assert listed.status_code == 200
    assert [(row["email"], row["role"]) for row in listed.json()] == [(MANAGER_EMAIL, "manager")]
    assert status(shared_client, token(sub="old-sign-in", email=MANAGER_EMAIL)) == 401


def test_a_removed_person_is_refused(shared_client) -> None:
    add_person(email=MANAGER_EMAIL, removed_at=db.utc_now())
    before = all_people()
    response = shared_client.get("/api/deals", headers=bearer(token(email=MANAGER_EMAIL)))
    assert (response.status_code, response.json()) == (401, {"detail": REFUSED})
    assert all_people() == before


def test_a_token_from_before_a_reset_is_refused(shared_client) -> None:
    # They must choose a password too, and a stolen laptop must never be asked to (R36).
    add_person(signed_out_at=db.utc_now(), must_change_password=True)
    old = bearer(token(iat=int(time.time()) - 60))
    for method, path in api_routes():
        response = shared_client.request(method, path, headers=old)
        assert response.status_code == 401, (method, path)
        assert response.json() == {"detail": REFUSED}


def test_a_token_from_after_a_reset_is_let_in(shared_client) -> None:
    add_person(signed_out_at=db.utc_now())
    assert status(shared_client, token(iat=int(time.time()) + 5)) == 200


def test_a_token_from_the_same_second_as_a_sign_out_is_refused(shared_client) -> None:
    """Its time has no fractions, so it can't be shown to be the later of the two."""
    second = int(time.time())
    signed_out_at = datetime.fromtimestamp(second + 0.5, UTC).replace(tzinfo=None)
    add_person(signed_out_at=signed_out_at)
    assert status(shared_client, token(iat=second)) == 401
    assert status(shared_client, token(iat=second + 1)) == 200


def test_a_token_with_no_time_is_refused_after_a_sign_out(shared_client) -> None:
    add_person(signed_out_at=db.utc_now())
    assert status(shared_client, token(iat=None)) == 401


@pytest.mark.parametrize("ahead", [-60, 5])
@pytest.mark.parametrize("signed_out", [True, False])
@pytest.mark.parametrize("write", [str, lambda _moment: True], ids=["text", "true"])
def test_a_token_whose_time_is_not_a_number_is_refused(
    shared_client, write, signed_out, ahead
) -> None:
    add_person(signed_out_at=db.utc_now() if signed_out else None)
    odd = token(iat=write(int(time.time()) + ahead))
    response = shared_client.get("/api/deals", headers=bearer(odd))
    assert (response.status_code, response.json()) == (401, {"detail": REFUSED})


def test_the_kept_session_stays_signed_in(shared_client) -> None:
    add_person(signed_out_at=db.utc_now(), kept_session="this-browser")
    earlier = int(time.time()) - 60
    assert status(shared_client, token(iat=earlier, session_id="this-browser")) == 200
    assert status(shared_client, token(iat=earlier, session_id="another")) == 401


def test_a_renewed_sign_in_is_as_old_as_the_password_it_came_from(shared_client) -> None:
    add_person(signed_out_at=db.utc_now())
    now = int(time.time())
    before, after = now - 60, now + 5

    def answer(*signed_in_at: float) -> int:
        amr = [{"method": "password", "timestamp": moment} for moment in signed_in_at]
        return status(shared_client, token(iat=after, amr=amr))

    assert answer(before) == 401
    assert answer(before + 0.5) == 401
    assert answer(after) == 200
    # The earliest counts, wherever it is in the list.
    assert answer(after, before) == 401
    assert answer(before, after) == 401


def test_a_renewed_sign_in_is_let_in_when_never_signed_out(shared_client) -> None:
    amr = [{"method": "password", "timestamp": int(time.time()) - 60}]
    assert status(shared_client, token(amr=amr)) == 200


@pytest.mark.parametrize("signed_in_ago", [60, -5])
def test_the_kept_session_stays_however_old_its_sign_in(shared_client, signed_in_ago) -> None:
    add_person(signed_out_at=db.utc_now(), kept_session="this-browser")
    now = int(time.time())
    amr = [{"method": "password", "timestamp": now - signed_in_ago}]
    assert status(shared_client, token(iat=now + 5, session_id="this-browser", amr=amr)) == 200


@pytest.mark.parametrize(
    "amr",
    [
        None,
        [],
        {},
        {"timestamp": 1},
        "password",
        1,
        True,
        [None, "password", 1, [1], {}],
        [{"method": "password"}],
        [{"timestamp": None}],
        [{"timestamp": "1"}],
        [{"timestamp": True}],
        [{"timestamp": False}],
        [{"timestamp": [1]}],
        [{"timestamp": float("nan")}],
        [{"timestamp": float("inf")}],
        [{"timestamp": 10**400}],
    ],
)
def test_without_a_usable_amr_the_tokens_own_time_decides(shared_client, amr) -> None:
    add_person(signed_out_at=db.utc_now())
    now = int(time.time())
    assert status(shared_client, token(iat=now + 5, amr=amr)) == 200
    assert status(shared_client, token(iat=now - 60, amr=amr)) == 401


def test_a_malformed_entry_does_not_hide_a_good_one(shared_client) -> None:
    add_person(signed_out_at=db.utc_now())
    now = int(time.time())
    amr = ["password", {"timestamp": "soon"}, {"timestamp": float("nan")}, {"timestamp": now - 60}]
    assert status(shared_client, token(iat=now + 5, amr=amr)) == 401


@pytest.mark.parametrize("kept_session", [None, ""])
@pytest.mark.parametrize("session_id", [None, ""])
def test_no_session_is_never_the_kept_one(shared_client, kept_session, session_id) -> None:
    add_person(signed_out_at=db.utc_now(), kept_session=kept_session)
    earlier = int(time.time()) - 60
    assert status(shared_client, token(iat=earlier, session_id=session_id)) == 401


def test_first_requests_together_make_one_row(shared_client) -> None:
    value = token()
    with all_at_once("INSERT INTO people", 4), ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(lambda _: status(shared_client, value), range(4)))
    assert answers == [200] * 4
    assert len(all_people()) == 1


def test_two_requests_together_make_the_first_manager(shared_client) -> None:
    add_person(email=MANAGER_EMAIL)
    header = f"Bearer {token(email=MANAGER_EMAIL)}"
    with all_at_once("UPDATE people", 2), ThreadPoolExecutor(2) as pool:
        found = list(pool.map(lambda _: auth.signed_in_person(header), range(2)))
    assert [person.role for person in found] == ["manager", "manager"]


def test_the_made_up_user_is_a_manager(client) -> None:
    assert client.get("/api/deals").status_code == 200
    (made_up,) = all_people()
    assert (made_up.auth_id, made_up.email) == (auth.LOCAL_AUTH_ID, auth.LOCAL_EMAIL)
    assert made_up.role == "manager"


def test_the_made_up_user_has_no_token_to_run_out(client) -> None:
    add_person(auth_id=auth.LOCAL_AUTH_ID, role="manager", signed_out_at=db.utc_now())
    assert client.get("/api/deals").status_code == 200


def test_what_is_known_about_the_signed_in_person(shared_client) -> None:
    signed_out_at = db.utc_now()
    add_person(
        name="Ann Lee",
        email="old@example.com",
        must_change_password=True,
        signed_out_at=signed_out_at,
        kept_session="this-browser",
    )
    (row,) = all_people()
    value = token(session_id="this-browser")
    person = auth.signed_in_person(f"Bearer {value}")
    assert person == auth.Person(
        id=row.id,
        auth_id="user-1",
        name="Ann Lee",
        email="ann@example.com",
        role="rep",
        must_change_password=True,
        session_id="this-browser",
        signed_out_at=signed_out_at,
        token=value,
    )
    assert value not in repr(person)


def test_someone_who_must_choose_a_password_can_do_nothing_else(shared_client) -> None:
    add_person(role="manager", must_change_password=True)
    routes = api_routes()
    assert set(routes) > OPEN_WHILE_CHOOSING
    closed = [route for route in routes if route not in OPEN_WHILE_CHOOSING]
    for method, path in [*closed, ("GET", "/api/nope")]:
        response = shared_client.request(method, path, headers=bearer(token()))
        assert response.status_code == 403, (method, path)
        assert response.json() == {"detail": CHOOSE_FIRST}


def test_only_a_manager_passes_for_one(shared_client) -> None:
    add_person()
    add_person(auth_id="user-2", role="manager")
    rep = auth.signed_in_person(f"Bearer {token()}")
    manager = auth.signed_in_person(f"Bearer {token(sub='user-2')}")
    assert auth.manager(manager) == manager
    with pytest.raises(HTTPException) as refused:
        auth.manager(rep)
    assert (refused.value.status_code, refused.value.detail) == (
        403,
        "Only a manager can do this.",
    )


def test_a_request_looks_the_person_up_once(shared_client) -> None:
    status(shared_client, token())  # the first visit adds the row
    statements = []
    with watching_statements(statements.append):
        assert status(shared_client, token()) == 200
    assert len([statement for statement in statements if "people" in statement]) == 1
