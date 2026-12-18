"""Who is signed in and what they may do.

Every request under /api needs a token from Supabase (R26, R28). The person is then looked up
in the people table, so a removal, a reset or a new role counts on their next request (R33).
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from functools import cache
from typing import Annotated, Any

import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy import Row, insert, select, update
from sqlalchemy.exc import IntegrityError

from backend import db, settings
from backend.tables import people

ALGORITHMS = ["ES256", "RS256"]
AUDIENCE = "authenticated"
CLOCK_DIFFERENCE_SECONDS = 10  # how far apart this server's clock and Supabase's may be
KEYS_KEPT_SECONDS = 600
KEYS_TIMEOUT_SECONDS = 5

MANAGER_ROLE = "manager"
REP_ROLE = "rep"

# Local mode's made-up user, who is the first manager there (R29).
LOCAL_AUTH_ID = "local"
LOCAL_EMAIL = "you@localhost"


@dataclass(frozen=True)
class Person:
    """The signed-in person."""

    id: int
    auth_id: str
    name: str
    email: str
    role: str
    must_change_password: bool
    session_id: str
    signed_out_at: datetime | None  # as it was when the request arrived
    token: str = field(repr=False)  # whoever holds it is signed in


@cache
def signing_keys(supabase_url: str) -> jwt.PyJWKClient:
    """The public keys Supabase signs tokens with, fetched when first needed and then kept."""
    return jwt.PyJWKClient(
        f"{supabase_url}/auth/v1/.well-known/jwks.json",
        lifespan=KEYS_KEPT_SECONDS,
        timeout=KEYS_TIMEOUT_SECONDS,
    )


def refused() -> HTTPException:
    """The 401 that brings back the sign-in screen, whatever the reason."""
    return HTTPException(401, "Sign in to use Accountable.", headers={"WWW-Authenticate": "Bearer"})


def not_a_manager() -> HTTPException:
    """The 403 for someone who isn't a manager, or has just stopped being one (R33)."""
    return HTTPException(403, "Only a manager can do this.")


def _cannot_check() -> HTTPException:
    """Not a 401, which would sign people out because of a network fault."""
    return HTTPException(503, "Couldn't check your sign-in. Try again in a moment.")


def _is_number(value: object) -> bool:
    """Whether a claim is a number. Python counts True and False as numbers."""
    return isinstance(value, int | float) and not isinstance(value, bool)


def read_claims(token: str, supabase_url: str) -> dict[str, Any]:
    """What a token says, once its signature, issuer, audience and expiry are checked."""
    keys = signing_keys(supabase_url)
    try:
        keys.get_signing_keys()  # on its own first, so a missing key set isn't a bad token
    except (jwt.PyJWTError, ValueError):
        raise _cannot_check() from None
    try:
        claims = jwt.decode(
            token,
            keys.get_signing_key_from_jwt(token),
            algorithms=ALGORITHMS,
            audience=AUDIENCE,
            issuer=f"{supabase_url}/auth/v1",
            leeway=CLOCK_DIFFERENCE_SECONDS,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
    except jwt.PyJWKClientConnectionError:
        raise _cannot_check() from None
    except jwt.PyJWTError:
        raise refused() from None
    if "iat" in claims and not _is_number(claims["iat"]):  # PyJWT lets one in quotes through
        raise refused()
    return claims


def _bearer_token(authorization: str | None) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise refused()
    return token


def _find_or_add(auth_id: str, email: str) -> Row:
    """The person's row, made the first time they're seen. Not a save, so it isn't counted."""
    theirs = select(people).where(people.c.auth_id == auth_id)
    with db.get_engine().connect() as conn:
        row = conn.execute(theirs).one_or_none()
    if row is not None:
        return row
    now = db.utc_now()
    new_row = insert(people).values(
        auth_id=auth_id,
        email=email,
        role=REP_ROLE,
        must_change_password=False,  # they already had a sign-in, so the password is their own
        created_at=now,
        updated_at=now,
    )
    try:
        with db.get_engine().begin() as conn:
            return conn.execute(new_row.returning(people)).one()
    except IntegrityError:  # another of their first requests got there first
        with db.get_engine().connect() as conn:
            return conn.execute(theirs).one()


def _sign_in_times(claims: dict[str, Any]) -> list[float]:
    """When the person gave their password, from `amr`: the claim is optional and may be odd."""
    entries = claims.get("amr")
    if not isinstance(entries, list):
        return []
    times = [entry.get("timestamp") for entry in entries if isinstance(entry, dict)]
    return [time for time in times if _is_number(time)]


def _was_signed_out(row: Row, claims: dict[str, Any]) -> bool:
    """Whether the token is from before the person was signed out everywhere (R36).

    A laptop that renews its sign-in gets a token with a new time, so the time of the sign-in
    it came from counts as well. Times are in whole seconds, rounded down, so one from the same
    second as the sign-out is refused too.
    """
    if row.signed_out_at is None:
        return False
    if row.kept_session and claims.get("session_id") == row.kept_session:
        return False
    if claims.get("iat") is None:
        return True
    signed_out_at = row.signed_out_at.replace(tzinfo=UTC).timestamp()
    return any(moment < signed_out_at for moment in [claims["iat"], *_sign_in_times(claims)])


def _promote_if_no_manager(row: Row) -> str:
    """Make them a manager if there isn't one, and return their role (Concern 19)."""
    others = people.alias()
    any_manager = select(others.c.id).where(
        others.c.role == MANAGER_ROLE, others.c.removed_at.is_(None)
    )
    with db.get_engine().begin() as conn:
        conn.execute(
            update(people)
            .where(people.c.id == row.id, ~any_manager.exists())
            .values(role=MANAGER_ROLE, updated_at=db.utc_now())
        )
        # Read back, because another of their requests may have made them one just before.
        return conn.execute(select(people.c.role).where(people.c.id == row.id)).scalar_one()


def signed_in_person(authorization: Annotated[str | None, Header()] = None) -> Person:
    """FastAPI dependency: the signed-in person, or a 401."""
    is_local = settings.is_local()
    if is_local:
        token = ""
        claims = {"sub": LOCAL_AUTH_ID, "email": LOCAL_EMAIL}
        manager_email = LOCAL_EMAIL
    else:
        token = _bearer_token(authorization)
        claims = read_claims(token, settings.shared().supabase_url)
        manager_email = settings.shared().manager_email
    if claims.get("is_anonymous"):
        raise refused()

    email = claims.get("email") or ""
    row = _find_or_add(claims["sub"], email)
    # Local mode has no token to be out of date.
    if row.removed_at is not None or (not is_local and _was_signed_out(row, claims)):
        raise refused()
    role = row.role
    if role != MANAGER_ROLE and email.strip().lower() == manager_email:
        role = _promote_if_no_manager(row)
    return Person(
        id=row.id,
        auth_id=row.auth_id,
        name=row.name,
        email=email,
        role=role,
        must_change_password=row.must_change_password,
        session_id=claims.get("session_id") or "",
        signed_out_at=row.signed_out_at,
        token=token,
    )


def current_person(person: Annotated[Person, Depends(signed_in_person)]) -> Person:
    """FastAPI dependency: the signed-in person, once their password is their own (R35)."""
    if person.must_change_password:
        raise HTTPException(403, "Choose your own password first.")
    return person


# For a route that saves something, to say who did (who.py).
CurrentPerson = Annotated[Person, Depends(current_person)]


def manager(person: Annotated[Person, Depends(current_person)]) -> Person:
    """FastAPI dependency: the signed-in person, who must be a manager (R33)."""
    if person.role != MANAGER_ROLE:
        raise not_a_manager()
    return person
