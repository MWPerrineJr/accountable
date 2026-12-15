"""Who is signed in. Every request under /api needs a token from Supabase (R26, R28)."""

from dataclasses import dataclass
from functools import cache
from typing import Annotated, Any

import jwt
from fastapi import Header, HTTPException

from backend import settings

ALGORITHMS = ["ES256", "RS256"]
AUDIENCE = "authenticated"
CLOCK_DIFFERENCE_SECONDS = 10  # how far apart this server's clock and Supabase's may be
KEYS_KEPT_SECONDS = 600
KEYS_TIMEOUT_SECONDS = 5


@dataclass(frozen=True)
class User:
    """The signed-in person."""

    id: str
    email: str


LOCAL_USER = User(id="local", email="you@localhost")


@cache
def signing_keys(supabase_url: str) -> jwt.PyJWKClient:
    """The public keys Supabase signs tokens with, fetched when first needed and then kept."""
    return jwt.PyJWKClient(
        f"{supabase_url}/auth/v1/.well-known/jwks.json",
        lifespan=KEYS_KEPT_SECONDS,
        timeout=KEYS_TIMEOUT_SECONDS,
    )


def _refused() -> HTTPException:
    return HTTPException(401, "Sign in to use Accountable.", headers={"WWW-Authenticate": "Bearer"})


def _cannot_check() -> HTTPException:
    """Not a 401, which would sign people out because of a network fault."""
    return HTTPException(503, "Couldn't check your sign-in. Try again in a moment.")


def read_claims(token: str, supabase_url: str) -> dict[str, Any]:
    """What a token says, once its signature, issuer, audience and expiry are checked."""
    keys = signing_keys(supabase_url)
    try:
        keys.get_signing_keys()  # on its own first, so a missing key set isn't a bad token
    except (jwt.PyJWTError, ValueError):
        raise _cannot_check() from None
    try:
        return jwt.decode(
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
        raise _refused() from None


def current_user(authorization: Annotated[str | None, Header()] = None) -> User:
    """FastAPI dependency: the signed-in person, or a 401."""
    if settings.is_local():
        return LOCAL_USER
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise _refused()
    claims = read_claims(token, settings.shared().supabase_url)
    if claims.get("is_anonymous"):
        raise _refused()
    return User(id=claims["sub"], email=claims.get("email") or "")
