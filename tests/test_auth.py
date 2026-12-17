"""Every route under /api refuses without a good sign-in token (R26, R28)."""

import json
import time
from pathlib import Path

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm, RSAAlgorithm

from backend import auth, db, settings, web
from backend.main import app

SUPABASE_URL = "https://made-up.supabase.co"
DATABASE_URL = "postgresql://u:made-up-password@db.example/postgres"
REFUSED = "Sign in to use Accountable."

KEY = ec.generate_private_key(ec.SECP256R1())
RSA_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = ec.generate_private_key(ec.SECP256R1())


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
    monkeypatch.setenv("MANAGER_EMAIL", "dana@example.com")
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
        "iat": int(time.time()),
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
    assert auth.current_user(None) == auth.LOCAL_USER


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
