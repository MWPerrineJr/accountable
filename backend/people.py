"""People: managers list and change them, and everyone chooses their own password (R34 to R36).

Being signed in is never enough to change anyone, or a password: whoever sends a change must
also give the right password for their own sign-in, which Supabase checks each time.
"""

import contextlib
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import Select, func, insert, select, update
from sqlalchemy.engine import Connection

from backend import auth, db, sign_ins
from backend.schemas import (
    FieldErrors,
    PasswordChoice,
    PersonCreate,
    PersonRow,
    PersonUpdate,
    PersonWithPassword,
)
from backend.tables import people

MAX_WRONG_PASSWORDS = 5
PASSWORD_FIELD = "your_password"
NOT_YOURSELF = "You can't remove yourself or change your own role. Another manager can."

router = APIRouter()
# Apart from the others, because someone who must still choose a password can use these (R35).
own_router = APIRouter()


# The person's own password


def sign_out(conn: Connection, person_id: int, kept_session: str | None = None) -> None:
    """Refuse every sign-in the person has so far, apart from a session to keep.

    Call it once Supabase has answered: a laptop can renew its sign-in while Supabase is being
    asked, and the renewed one must be refused too.
    """
    conn.execute(
        update(people)
        .where(people.c.id == person_id)
        .values(signed_out_at=db.utc_now(), kept_session=kept_session, wrong_passwords=0)
    )


def confirm_password(person: auth.Person, password: str, field: str) -> None:
    """Check that the signed-in person knows their own password, or refuse the request (R36).

    It saves in transactions of its own, because the request's is undone when it's refused.

    Parameters
    ----------
    person
        Who is signed in, as they were when the request arrived.
    password
        What they typed. Blank is refused, but isn't a guess.
    field
        The field they typed it in, for the messages.
    """
    if not password.strip():
        raise FieldErrors({field: "Required."})
    service = sign_ins.client()
    is_right = service.check_password(person.auth_id, person.email, password)

    # One statement, so guesses sent together are all counted. It finds no row if the person
    # was signed out or removed while Supabase was answering.
    count = (
        update(people)
        .where(
            people.c.id == person.id,
            people.c.removed_at.is_(None),
            people.c.signed_out_at.is_not_distinct_from(person.signed_out_at),
        )
        .values(wrong_passwords=0 if is_right else people.c.wrong_passwords + 1)
        .returning(people.c.wrong_passwords)
    )
    with db.get_engine().begin() as conn:
        wrong_passwords = conn.execute(count).scalar_one_or_none()
        if wrong_passwords is None:
            raise auth.refused()
        is_last_guess = wrong_passwords >= MAX_WRONG_PASSWORDS
        if is_last_guess:
            sign_out(conn, person.id)  # before Supabase is asked, so guessing stops at once

    if is_last_guess:
        with contextlib.suppress(sign_ins.SignInError):
            service.sign_out_everywhere(person.token)
        with db.get_engine().begin() as conn:
            sign_out(conn, person.id)
        raise auth.refused()
    if not is_right:
        raise FieldErrors({field: "Wrong password."})


def check_still_signed_in(conn: Connection, person: auth.Person) -> str:
    """Refuse someone removed or signed out since their request arrived, and return their role.

    Saves take turns (see `db.record_change`), so nobody can be removed or reset between this
    and the end of the request.
    """
    row = conn.execute(
        select(people.c.removed_at, people.c.signed_out_at, people.c.role).where(
            people.c.id == person.id
        )
    ).one()
    if row.removed_at is not None or row.signed_out_at != person.signed_out_at:
        raise auth.refused()
    return row.role


async def _typed_password(request: Request) -> str:
    """`your_password` from the request's JSON, or nothing if it isn't there as text.

    It's read here because FastAPI would nest the other fields under a name of their own if
    both this and the route declared a body.
    """
    try:
        body = await request.json()
    except (ValueError, RecursionError):  # not JSON, or nested too deeply to read
        return ""
    password = body.get(PASSWORD_FIELD) if isinstance(body, dict) else None
    return password if isinstance(password, str) else ""


# Each of the two below is in two steps, because the password is checked before `db.Conn` makes
# other people's saves wait, and who's asking is checked again once it's their turn.


def _manager_with_password(
    person: Annotated[auth.Person, Depends(auth.manager)],
    password: Annotated[str, Depends(_typed_password)],
) -> auth.Person:
    confirm_password(person, password, PASSWORD_FIELD)
    return person


def confirmed_manager(
    person: Annotated[auth.Person, Depends(_manager_with_password)], conn: db.Conn
) -> auth.Person:
    """FastAPI dependency: a manager who has just given their own password, and still is one."""
    if check_still_signed_in(conn, person) != auth.MANAGER_ROLE:
        raise auth.not_a_manager()
    return person


ConfirmedManager = Annotated[auth.Person, Depends(confirmed_manager)]


def _person_with_password(
    person: Annotated[auth.Person, Depends(auth.signed_in_person)], choice: PasswordChoice
) -> auth.Person:
    # `choice` is the route's own body. FastAPI checks it before calling this, so a new password
    # that's too short doesn't use up a guess.
    confirm_password(person, choice.current_password, "current_password")
    return person


def confirmed_person(
    person: Annotated[auth.Person, Depends(_person_with_password)], conn: db.Conn
) -> auth.Person:
    """FastAPI dependency: the signed-in person, who has just given their current password."""
    check_still_signed_in(conn, person)
    return person


ConfirmedPerson = Annotated[auth.Person, Depends(confirmed_person)]


def choose_password(conn: Connection, person: auth.Person, choice: PasswordChoice) -> None:
    """Give someone the password they chose, and sign them out everywhere but here."""
    conn.execute(
        update(people)
        .where(people.c.id == person.id)
        .values(must_change_password=False, updated_at=db.utc_now())
    )
    sign_ins.client().choose_password(person.token, choice.current_password, choice.password)
    # A sign-in with no session is signed out too: there's nothing to know it by afterwards.
    sign_out(conn, person.id, kept_session=person.session_id or None)


# Reading and changing people


def select_people() -> Select:
    """Everyone who hasn't been removed. `auth_id` is for Supabase, and no answer includes it."""
    return select(
        people.c.id,
        people.c.auth_id,
        people.c.name,
        people.c.email,
        people.c.role,
        people.c.must_change_password,
    ).where(people.c.removed_at.is_(None))


def list_people(conn: Connection) -> list[dict]:
    """Everyone who hasn't been removed, by name and then email."""
    query = select_people().order_by(people.c.name, people.c.email)
    return [dict(row._mapping) for row in conn.execute(query)]


def get_person(conn: Connection, person_id: int) -> dict:
    """One person who hasn't been removed, or 404."""
    row = conn.execute(select_people().where(people.c.id == person_id)).one_or_none()
    if row is None:
        raise HTTPException(404, "Person not found")
    return dict(row._mapping)


def check_email_is_free(conn: Connection, email: str) -> None:
    """Refuse an email that someone listed already has."""
    theirs = select(people.c.id).where(
        people.c.removed_at.is_(None), func.lower(people.c.email) == email
    )
    if conn.execute(theirs).first():
        field, message = sign_ins.KNOWN_ERRORS["email_exists"]
        raise FieldErrors({field: message})


def check_a_manager_is_left(conn: Connection, without: int) -> None:
    """Refuse to take away the last manager.

    `confirmed_manager` and `NOT_YOURSELF` already leave one: whoever is asking. This holds
    even if one of them changes.
    """
    others = select(people.c.id).where(
        people.c.id != without, people.c.role == auth.MANAGER_ROLE, people.c.removed_at.is_(None)
    )
    if conn.execute(others).first() is None:
        raise HTTPException(409, "Accountable needs at least one manager.")


def create_person(conn: Connection, data: PersonCreate) -> dict:
    """Add someone, and return them with their temporary password."""
    check_email_is_free(conn, data.email)
    temporary_password = sign_ins.temporary_password()
    # Not last, as in the other changes: the row needs the id that Supabase gives.
    auth_id = sign_ins.client().create(data.email, temporary_password)
    now = db.utc_now()
    person_id = conn.execute(
        insert(people)
        .values(
            **data.model_dump(),
            auth_id=auth_id,
            must_change_password=True,
            created_at=now,
            updated_at=now,
        )
        .returning(people.c.id)
    ).scalar_one()
    return {"person": get_person(conn, person_id), "temporary_password": temporary_password}


def update_person(
    conn: Connection, manager: auth.Person, person_id: int, data: PersonUpdate
) -> None:
    """Change someone's name or role."""
    current = get_person(conn, person_id)
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes and changes["name"] is None:
        raise FieldErrors({"name": "Required."})
    changes = {name: value for name, value in changes.items() if value is not None}
    if changes.get("role", current["role"]) != current["role"]:
        if person_id == manager.id:
            raise HTTPException(409, NOT_YOURSELF)
        if current["role"] == auth.MANAGER_ROLE:
            check_a_manager_is_left(conn, without=person_id)
    conn.execute(
        update(people).where(people.c.id == person_id).values(**changes, updated_at=db.utc_now())
    )


def reset_person(conn: Connection, manager: auth.Person, person_id: int) -> dict:
    """Sign someone out everywhere, and return them with a new temporary password."""
    current = get_person(conn, person_id)
    if person_id == manager.id:  # it would sign them out before they'd read the password
        raise HTTPException(409, "Use Change password for your own.")
    conn.execute(
        update(people)
        .where(people.c.id == person_id)
        .values(must_change_password=True, updated_at=db.utc_now())
    )
    temporary_password = sign_ins.temporary_password()
    sign_ins.client().set_password(current["auth_id"], temporary_password)
    sign_out(conn, person_id)
    return {"person": get_person(conn, person_id), "temporary_password": temporary_password}


def remove_person(conn: Connection, manager: auth.Person, person_id: int) -> None:
    """Take away someone's access and their sign-in. Their row and their records stay."""
    current = get_person(conn, person_id)
    if person_id == manager.id:
        raise HTTPException(409, NOT_YOURSELF)
    if current["role"] == auth.MANAGER_ROLE:
        check_a_manager_is_left(conn, without=person_id)
    now = db.utc_now()
    conn.execute(
        update(people).where(people.c.id == person_id).values(removed_at=now, updated_at=now)
    )
    sign_ins.client().delete(current["auth_id"])
    sign_out(conn, person_id)


# Routes


def _never_keep(response: Response) -> None:
    """Tell browsers not to store an answer that has a password in it."""
    response.headers["Cache-Control"] = "no-store"


@own_router.get("/me", response_model=PersonRow)
def me_route(person: Annotated[auth.Person, Depends(auth.signed_in_person)]) -> auth.Person:
    return person


@own_router.post("/me/password", status_code=204)
def choose_password_route(person: ConfirmedPerson, choice: PasswordChoice, conn: db.Conn) -> None:
    choose_password(conn, person, choice)


@router.get("/people", response_model=list[PersonRow], dependencies=[Depends(auth.manager)])
def list_route(conn: db.Conn) -> list[dict]:
    return list_people(conn)


@router.post("/people", response_model=PersonWithPassword, status_code=201)
def create_route(
    _manager: ConfirmedManager, data: PersonCreate, response: Response, conn: db.Conn
) -> dict:
    _never_keep(response)
    return create_person(conn, data)


@router.patch("/people/{person_id}", response_model=PersonRow)
def update_route(
    manager: ConfirmedManager, person_id: int, data: PersonUpdate, conn: db.Conn
) -> dict:
    update_person(conn, manager, person_id, data)
    return get_person(conn, person_id)


@router.post("/people/{person_id}/reset", response_model=PersonWithPassword)
def reset_route(
    manager: ConfirmedManager, person_id: int, response: Response, conn: db.Conn
) -> dict:
    _never_keep(response)
    return reset_person(conn, manager, person_id)


@router.post("/people/{person_id}/remove", status_code=204)
def remove_route(manager: ConfirmedManager, person_id: int, conn: db.Conn) -> None:
    remove_person(conn, manager, person_id)
