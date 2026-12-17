"""Every route under /api refuses without a good sign-in token (R26, R28)."""

import json
import time

import jwt
import pytest
from conftest import REFUSED, RSA_KEY, SUPABASE_URL, api_routes, bearer, token, use_keys
from cryptography.hazmat.primitives.asymmetric import ec

from backend import auth

OTHER_KEY = ec.generate_private_key(ec.SECP256R1())


def test_every_api_route_refuses_without_a_token(shared_client) -> None:
    routes = api_routes()
    assert len(routes) > 20
    for method, path in [*routes, ("GET", "/api/nope"), ("POST", "/api/deals/1/nope")]:
        response = shared_client.request(method, path)
        assert response.status_code == 401, (method, path)
        assert response.json() == {"detail": REFUSED}


@pytest.mark.parametrize(
    "value",
    [
        token(exp=int(time.time()) - 60),
        token(exp=None),
        token(aud="anon"),
        token(aud=None),
        token(iss="https://other.supabase.co/auth/v1"),
        token(iss=None),
        token(key=OTHER_KEY),
        token(key=OTHER_KEY, kid="key-2"),
        token(key="made-up-shared-secret-of-32-bytes", algorithm="HS256"),
        token(is_anonymous=True),
        token(sub=None),
        "not-a-token",
        "",
    ],
    ids=[
        "expired",
        "never expires",
        "another audience",
        "no audience",
        "another issuer",
        "no issuer",
        "another key with the same name",
        "a key Supabase doesn't publish",
        "a shared secret",
        "anonymous",
        "nobody",
        "nonsense",
        "blank",
    ],
)
def test_a_bad_token_is_refused(shared_client, value) -> None:
    response = shared_client.get("/api/health", headers=bearer(value))
    assert response.status_code == 401
    assert response.json() == {"detail": REFUSED}


def test_a_token_signed_by_nobody_is_refused(shared_client) -> None:
    unsigned = jwt.encode(
        jwt.decode(token(), options={"verify_signature": False}), key="", algorithm="none"
    )
    assert shared_client.get("/api/health", headers=bearer(unsigned)).status_code == 401


def test_only_a_bearer_token_will_do(shared_client) -> None:
    for header in (token(), f"Basic {token()}", "Bearer"):
        response = shared_client.get("/api/health", headers={"Authorization": header})
        assert response.status_code == 401


@pytest.mark.parametrize(
    "value",
    [
        token(),
        token(key=RSA_KEY, kid="rsa-1", algorithm="RS256"),
        token(iat=int(time.time()) + 3),  # Supabase's clock is a little ahead of ours
        token(email=None),
    ],
    ids=["ES256", "RS256", "a clock ahead", "no email"],
)
def test_a_good_token_is_let_in(shared_client, value) -> None:
    assert shared_client.get("/api/health", headers=bearer(value)).json() == {"status": "ok"}
    assert shared_client.get("/api/deals", headers=bearer(value)).json() == []


def test_an_unknown_address_is_not_found_once_signed_in(shared_client) -> None:
    for method in ("GET", "POST", "DELETE"):
        response = shared_client.request(method, "/api/nope", headers=bearer(token()))
        assert response.status_code == 404


@pytest.mark.parametrize(
    "answer",
    [
        jwt.PyJWKClientConnectionError("Supabase is down"),
        json.JSONDecodeError("Not JSON", "<html>", 0),
        ["not", "an", "object"],
        {"keys": []},  # the project still signs with the old shared secret
    ],
    ids=["no answer", "not JSON", "not an object", "no keys"],
)
def test_no_keys_to_check_with_does_not_sign_anyone_out(monkeypatch, shared_client, answer) -> None:
    use_keys(monkeypatch, answer)
    response = shared_client.get("/api/health", headers=bearer(token()))
    assert response.status_code == 503
    assert response.json() == {"detail": "Couldn't check your sign-in. Try again in a moment."}


def test_the_keys_come_from_supabase_and_are_kept() -> None:
    keys = auth.signing_keys(SUPABASE_URL)
    assert keys.uri == f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
    assert keys is auth.signing_keys(SUPABASE_URL)


def test_local_mode_has_a_made_up_user(client) -> None:
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/health", headers=bearer("anything")).status_code == 200
    person = auth.signed_in_person(None)
    assert (person.auth_id, person.email) == (auth.LOCAL_AUTH_ID, auth.LOCAL_EMAIL)


def test_the_apis_own_documentation_is_not_served(shared_client, client) -> None:
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert shared_client.get(path).status_code == 404
        assert client.get(path).status_code == 404


def test_config_for_shared_mode_is_only_what_the_browser_may_have(shared_client) -> None:
    response = shared_client.get("/config.json")
    assert response.json() == {
        "local": False,
        "supabase_url": SUPABASE_URL,
        "publishable_key": "sb_publishable_made-up",
    }
    assert response.headers["cache-control"] == "no-store"


def test_config_for_local_mode(client) -> None:
    assert client.get("/config.json").json() == {"local": True}
