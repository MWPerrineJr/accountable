"""Who the signed-in person is, and what they may do (R33, R35, R36, Concern 19)."""

import time
from collections.abc import Callable, Generator
from concurrent.futures import ThreadPoolExecutor
from contextlib import AbstractContextManager, contextmanager
from datetime import UTC, datetime
from threading import Barrier

import pytest
from conftest import MANAGER_EMAIL, REFUSED, api_routes, bearer, token
from fastapi import HTTPException
from sqlalchemy import Row, event, select

from backend import auth, db
from backend.tables import people

CHOOSE_FIRST = "Choose your own password first."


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
        conn.execute(people.insert().values(person | fields))


def all_people() -> list[Row]:
    with db.get_engine().connect() as conn:
        return list(conn.execute(select(people).order_by(people.c.id)))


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
    for method, path in [*api_routes(), ("GET", "/api/me"), ("POST", "/api/me/password")]:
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


def test_the_kept_session_stays_signed_in(shared_client) -> None:
    add_person(signed_out_at=db.utc_now(), kept_session="this-browser")
    earlier = int(time.time()) - 60
    assert status(shared_client, token(iat=earlier, session_id="this-browser")) == 200
    assert status(shared_client, token(iat=earlier, session_id="another")) == 401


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
    add_person(name="Ann Lee", email="old@example.com", must_change_password=True)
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
        token=value,
    )
    assert value not in repr(person)


def test_someone_who_must_choose_a_password_can_do_nothing_else(shared_client) -> None:
    add_person(role="manager", must_change_password=True)
    for method, path in [*api_routes(), ("GET", "/api/nope")]:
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
