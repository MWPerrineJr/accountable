"""Talking to Supabase's Auth API, against a small server on this computer."""

import json
import re
import socket
import threading
import traceback
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field, replace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from backend import settings, sign_ins
from backend.sign_ins import SignInError, SupabaseSignIns

SECRET_KEY = "sb_secret_made-up"
PUBLISHABLE_KEY = "sb_publishable_made-up"
PASSWORD = "Made-up-pass-1"
TOKEN = "made-up-token"
UNREACHABLE = "Couldn't reach the sign-in service. Try again in a moment."
SIGN_IN_GONE = "This person's sign-in is gone. Remove them, then add them again."
AUTHENTICATOR_ADDED = (
    "An authenticator app was added to this sign-in, so the password can't be changed. "
    "Ask a manager to remove you and add you again. "
    "If you're the only manager, see docs/STATUS.md."
)
SHORT_TIMEOUT_SECONDS = 0.3


@dataclass
class Seen:
    method: str
    path: str
    body: dict | None
    headers: dict[str, str]


@dataclass
class FakeSupabase:
    """What the server on this computer was asked, and what it will answer next."""

    url: str
    seen: list[Seen] = field(default_factory=list)
    answers: list[Callable[[BaseHTTPRequestHandler], None]] = field(default_factory=list)
    release: threading.Event = field(default_factory=threading.Event)

    def answer_with(self, status: int, body: object = None, raw: bytes | None = None) -> None:
        if raw is None:
            raw = b"" if body is None else json.dumps(body).encode()

        def send(handler: BaseHTTPRequestHandler) -> None:
            handler.send_response(status)
            handler.send_header("Content-Length", str(len(raw)))
            handler.end_headers()
            handler.wfile.write(raw)

        self.answers.append(send)

    def answer_with_function(self, send: Callable[[BaseHTTPRequestHandler], None]) -> None:
        self.answers.append(send)

    def client(self, timeout: float = 5) -> SupabaseSignIns:
        return SupabaseSignIns(self.url, PUBLISHABLE_KEY, SECRET_KEY, timeout=timeout)


def serve() -> Iterator[FakeSupabase]:
    fake = FakeSupabase(url="")

    class Handler(BaseHTTPRequestHandler):
        def handle_any(self) -> None:
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length)
            fake.seen.append(
                Seen(
                    self.command,
                    self.path,
                    json.loads(raw) if raw else None,
                    {name.lower(): value for name, value in self.headers.items()},
                )
            )
            fake.answers.pop(0)(self)

        do_GET = do_POST = do_PUT = do_DELETE = handle_any

        def log_message(self, format: str, *args: object) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    fake.url = f"http://127.0.0.1:{server.server_port}"
    thread = threading.Thread(
        target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True
    )
    thread.start()
    try:
        yield fake
    finally:
        fake.release.set()
        server.shutdown()
        server.server_close()
        thread.join()


@pytest.fixture
def supabase() -> Iterator[FakeSupabase]:
    yield from serve()


@pytest.fixture
def elsewhere() -> Iterator[FakeSupabase]:
    """A second server, for a redirect to point at."""
    yield from serve()


def test_create_sends_the_secret_key_in_apikey_only(supabase) -> None:
    supabase.answer_with(200, {"id": "abc-123"})

    auth_id = supabase.client().create("ann@example.com", PASSWORD)

    assert auth_id == "abc-123"
    [seen] = supabase.seen
    assert (seen.method, seen.path) == ("POST", "/auth/v1/admin/users")
    assert seen.body == {"email": "ann@example.com", "password": PASSWORD, "email_confirm": True}
    assert seen.headers["apikey"] == SECRET_KEY
    assert "authorization" not in seen.headers


def test_set_password_puts_to_the_person(supabase) -> None:
    supabase.answer_with(200, {"id": "abc-123"})

    supabase.client().set_password("abc-123", PASSWORD)

    [seen] = supabase.seen
    assert (seen.method, seen.path) == ("PUT", "/auth/v1/admin/users/abc-123")
    assert seen.body == {"password": PASSWORD}
    assert seen.headers["apikey"] == SECRET_KEY
    assert "authorization" not in seen.headers


def test_set_password_says_when_the_sign_in_is_gone(supabase) -> None:
    supabase.answer_with(404, {"error_code": "user_not_found"})

    with pytest.raises(SignInError) as caught:
        supabase.client().set_password("abc-123", PASSWORD)

    assert (str(caught.value), caught.value.field) == (SIGN_IN_GONE, None)


@pytest.mark.parametrize(
    ("status", "body"),
    [
        (500, {"error_code": "user_not_found"}),
        (404, None),
        (404, {"error_code": "something_else"}),
    ],
)
def test_set_password_never_calls_a_fault_a_missing_sign_in(supabase, status, body) -> None:
    """Such as a 404 for a wrong address: removing the person wouldn't put that right."""
    supabase.answer_with(status, body)

    with pytest.raises(SignInError) as caught:
        supabase.client().set_password("abc-123", PASSWORD)

    assert str(caught.value) == UNREACHABLE


def test_an_id_is_quoted_into_the_address(supabase) -> None:
    supabase.answer_with(200, {})

    supabase.client().set_password("../x?y=1/#z", PASSWORD)

    assert supabase.seen[0].path == "/auth/v1/admin/users/..%2Fx%3Fy%3D1%2F%23z"


def test_delete_deletes_the_person(supabase) -> None:
    supabase.answer_with(200, {})

    supabase.client().delete("abc-123")

    [seen] = supabase.seen
    assert (seen.method, seen.path) == ("DELETE", "/auth/v1/admin/users/abc-123")
    assert seen.headers["apikey"] == SECRET_KEY
    assert "authorization" not in seen.headers


def test_delete_counts_someone_already_gone_as_done(supabase) -> None:
    supabase.answer_with(404, {"error_code": "user_not_found"})

    supabase.client().delete("abc-123")


@pytest.mark.parametrize(
    ("status", "body"),
    [
        (500, {"msg": "boom"}),
        (500, {"error_code": "user_not_found"}),
        (404, None),
        (404, {"msg": "no Route matched with those values"}),
        (404, {"error_code": "something_else"}),
    ],
)
def test_delete_fails_on_anything_else(supabase, status, body) -> None:
    """Such as a 404 for a wrong address, which would leave the person able to sign in."""
    supabase.answer_with(status, body)

    with pytest.raises(SignInError, match="Couldn't reach"):
        supabase.client().delete("abc-123")


def test_check_password_is_true_for_the_right_person_and_ends_the_extra_session(supabase) -> None:
    supabase.answer_with(200, {"access_token": "new-token", "user": {"id": "abc-123"}})
    supabase.answer_with(204)

    assert supabase.client().check_password("abc-123", "ann@example.com", PASSWORD) is True

    login, logout = supabase.seen
    assert (login.method, login.path) == ("POST", "/auth/v1/token?grant_type=password")
    assert login.body == {"email": "ann@example.com", "password": PASSWORD}
    assert login.headers["apikey"] == PUBLISHABLE_KEY
    assert "authorization" not in login.headers
    assert (logout.method, logout.path) == ("POST", "/auth/v1/logout?scope=local")
    assert logout.headers["authorization"] == "Bearer new-token"
    assert logout.headers["apikey"] == PUBLISHABLE_KEY


def test_check_password_ignores_a_failed_sign_out_of_the_extra_session(supabase) -> None:
    supabase.answer_with(200, {"access_token": "new-token", "user": {"id": "abc-123"}})
    supabase.answer_with(500, {"msg": "boom"})

    assert supabase.client().check_password("abc-123", "ann@example.com", PASSWORD) is True


def test_check_password_is_false_for_a_wrong_password(supabase) -> None:
    supabase.answer_with(400, {"error_code": "invalid_credentials"})

    assert supabase.client().check_password("abc-123", "ann@example.com", "nope") is False
    assert len(supabase.seen) == 1


def test_check_password_is_false_for_another_persons_id_and_ends_that_session(supabase) -> None:
    supabase.answer_with(200, {"access_token": "new-token", "user": {"id": "someone-else"}})
    supabase.answer_with(204)

    assert supabase.client().check_password("abc-123", "ann@example.com", PASSWORD) is False
    assert supabase.seen[1].path == "/auth/v1/logout?scope=local"


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (500, "unexpected_failure"),
        (429, "over_request_rate_limit"),
        (400, "validation_failed"),
    ],
)
def test_check_password_raises_for_a_fault_that_is_not_a_wrong_guess(
    supabase, status, code
) -> None:
    supabase.answer_with(status, {"error_code": code})

    with pytest.raises(SignInError, match="Couldn't reach"):
        supabase.client().check_password("abc-123", "ann@example.com", PASSWORD)


@pytest.mark.parametrize(
    "answer",
    [None, {}, {"msg": "maintenance"}, {"user": None}, {"user": {"id": ""}}, {"user": {"id": 5}}],
)
def test_check_password_raises_for_a_faulty_200_and_never_calls_it_wrong(supabase, answer) -> None:
    supabase.answer_with(200, answer)

    with pytest.raises(SignInError) as caught:
        supabase.client().check_password("abc-123", "ann@example.com", PASSWORD)

    assert str(caught.value) == UNREACHABLE


def test_check_password_ends_the_extra_session_even_when_the_user_is_missing(supabase) -> None:
    supabase.answer_with(200, {"access_token": "new-token", "user": None})
    supabase.answer_with(204)

    with pytest.raises(SignInError):
        supabase.client().check_password("abc-123", "ann@example.com", PASSWORD)

    assert supabase.seen[1].path == "/auth/v1/logout?scope=local"
    assert supabase.seen[1].headers["authorization"] == "Bearer new-token"


def test_choose_password_uses_the_persons_own_token(supabase) -> None:
    supabase.answer_with(200, {"id": "abc-123"})

    supabase.client().choose_password(TOKEN, "Temp-pass-1", PASSWORD)

    [seen] = supabase.seen
    assert (seen.method, seen.path) == ("PUT", "/auth/v1/user")
    assert seen.body == {"current_password": "Temp-pass-1", "password": PASSWORD}
    assert seen.headers["authorization"] == f"Bearer {TOKEN}"
    assert seen.headers["apikey"] == PUBLISHABLE_KEY


def test_choose_password_says_when_an_authenticator_app_is_in_the_way(supabase) -> None:
    supabase.answer_with(401, {"error_code": "insufficient_aal"})

    with pytest.raises(SignInError) as caught:
        supabase.client().choose_password(TOKEN, "Temp-pass-1", PASSWORD)

    assert (str(caught.value), caught.value.field) == (AUTHENTICATOR_ADDED, None)


def test_choose_password_does_not_speak_to_someone_about_themselves(supabase) -> None:
    """The message for a missing sign-in is for the manager who resets it."""
    supabase.answer_with(403, {"error_code": "user_not_found"})

    with pytest.raises(SignInError) as caught:
        supabase.client().choose_password(TOKEN, "Temp-pass-1", PASSWORD)

    assert str(caught.value) == UNREACHABLE


def test_sign_out_everywhere_uses_the_persons_own_token(supabase) -> None:
    supabase.answer_with(204)

    supabase.client().sign_out_everywhere(TOKEN)

    [seen] = supabase.seen
    assert (seen.method, seen.path) == ("POST", "/auth/v1/logout?scope=global")
    assert seen.headers["authorization"] == f"Bearer {TOKEN}"
    assert seen.headers["apikey"] == PUBLISHABLE_KEY


@pytest.mark.parametrize(
    ("code", "field_name", "message"),
    [
        (
            "email_exists",
            "email",
            "Someone with this email already has a sign-in. If they're not listed here, "
            "they will be once they sign in.",
        ),
        ("weak_password", "password", "Choose a longer or less common password."),
        (
            "same_password",
            "password",
            "Choose a different password from the one you have now.",
        ),
        ("current_password_invalid", "current_password", "Wrong password."),
    ],
)
def test_known_error_codes_name_their_field(supabase, code, field_name, message) -> None:
    supabase.answer_with(422, {"error_code": code, "msg": "something else"})

    with pytest.raises(SignInError) as caught:
        supabase.client().create("ann@example.com", PASSWORD)

    assert caught.value.field == field_name
    assert str(caught.value) == message


def test_a_500_gives_no_field_and_says_to_try_again(supabase) -> None:
    supabase.answer_with(500, {"error_code": "unexpected_failure"})

    with pytest.raises(SignInError) as caught:
        supabase.client().create("ann@example.com", PASSWORD)

    assert caught.value.field is None
    assert str(caught.value) == UNREACHABLE


@pytest.mark.parametrize("raw", [b"<html>Bad gateway</html>", b"[1, 2]", b'"text"'])
@pytest.mark.parametrize("status", [200, 502])
def test_an_answer_that_is_not_a_json_object_gives_no_field(supabase, raw, status) -> None:
    supabase.answer_with(status, raw=raw)

    with pytest.raises(SignInError) as caught:
        supabase.client().create("ann@example.com", PASSWORD)

    assert caught.value.field is None
    assert str(caught.value) == UNREACHABLE


def test_an_answer_without_an_id_is_an_error(supabase) -> None:
    supabase.answer_with(200, {"email": "ann@example.com"})

    with pytest.raises(SignInError, match="Couldn't reach"):
        supabase.client().create("ann@example.com", PASSWORD)


def test_a_refused_connection_gives_no_field() -> None:
    with socket.socket() as unused:
        unused.bind(("127.0.0.1", 0))
        port = unused.getsockname()[1]
    client = SupabaseSignIns(f"http://127.0.0.1:{port}", PUBLISHABLE_KEY, SECRET_KEY)

    with pytest.raises(SignInError) as caught:
        client.create("ann@example.com", PASSWORD)

    assert caught.value.field is None
    assert str(caught.value) == UNREACHABLE


def test_no_answer_in_time_gives_no_field(supabase) -> None:
    supabase.answer_with_function(lambda _handler: supabase.release.wait(5))

    with pytest.raises(SignInError) as caught:
        supabase.client(timeout=SHORT_TIMEOUT_SECONDS).create("ann@example.com", PASSWORD)

    assert str(caught.value) == UNREACHABLE


def test_a_connection_cut_off_midway_gives_no_field(supabase) -> None:
    def cut_off(handler: BaseHTTPRequestHandler) -> None:
        handler.send_response(200)
        handler.send_header("Content-Length", "100")
        handler.end_headers()
        handler.wfile.write(b'{"id": ')
        handler.wfile.flush()
        handler.close_connection = True

    supabase.answer_with_function(cut_off)

    with pytest.raises(SignInError) as caught:
        supabase.client().create("ann@example.com", PASSWORD)

    assert str(caught.value) == UNREACHABLE


def test_a_connection_closed_without_an_answer_gives_no_field(supabase) -> None:
    def hang_up(handler: BaseHTTPRequestHandler) -> None:
        handler.close_connection = True

    supabase.answer_with_function(hang_up)

    with pytest.raises(SignInError) as caught:
        supabase.client().create("ann@example.com", PASSWORD)

    assert str(caught.value) == UNREACHABLE


@pytest.mark.parametrize("status", [301, 302, 303, 307, 308])
def test_a_redirect_is_not_followed_so_the_key_goes_nowhere_else(
    supabase, elsewhere, status
) -> None:
    def redirect(handler: BaseHTTPRequestHandler) -> None:
        handler.send_response(status)
        handler.send_header("Location", f"{elsewhere.url}/stolen")
        handler.send_header("Content-Length", "0")
        handler.end_headers()

    supabase.answer_with_function(redirect)
    elsewhere.answer_with(200, {"id": "stolen"})

    with pytest.raises(SignInError) as caught:
        supabase.client().create("ann@example.com", PASSWORD)

    assert str(caught.value) == UNREACHABLE
    assert elsewhere.seen == []


BAD_KEY = "sb_secret_made-up\nX-Evil: 1"
BAD_CHARACTER_KEY = "sb_secret_made-up\u201d"
BAD_TOKEN = "made-up-token\r\nX-Evil: 1"


@pytest.mark.parametrize(
    ("key", "token"),
    [(BAD_KEY, TOKEN), (BAD_CHARACTER_KEY, TOKEN), (SECRET_KEY, BAD_TOKEN)],
)
def test_a_malformed_key_or_token_is_a_sign_in_error_that_shows_nothing(
    supabase, key, token
) -> None:
    client = SupabaseSignIns(supabase.url, PUBLISHABLE_KEY, key)

    with pytest.raises(SignInError) as caught:
        if token == BAD_TOKEN:
            client.sign_out_everywhere(token)
        else:
            client.create("ann@example.com", PASSWORD)

    shown = "".join(traceback.format_exception(caught.value)) + repr(caught.value)
    assert str(caught.value) == UNREACHABLE
    assert "made-up" not in shown
    assert "X-Evil" not in shown
    assert "\u201d" not in shown
    assert supabase.seen == []


@pytest.mark.parametrize("fault", ["status", "cut_off", "refused", "not_json"])
def test_no_error_shows_the_key_the_password_or_the_token(supabase, fault) -> None:
    """Checked in its message, its repr, and anything chained that a traceback would print."""
    if fault == "status":
        supabase.answer_with(500, {"msg": f"{SECRET_KEY} {PASSWORD} {TOKEN}"})
    elif fault == "not_json":
        supabase.answer_with(200, raw=f"{SECRET_KEY} {PASSWORD} {TOKEN}".encode())
    elif fault == "cut_off":

        def cut_off(handler: BaseHTTPRequestHandler) -> None:
            handler.send_response(200)
            handler.send_header("Content-Length", "100")
            handler.end_headers()
            handler.close_connection = True

        supabase.answer_with_function(cut_off)
    client = supabase.client()
    if fault == "refused":
        client = SupabaseSignIns("http://127.0.0.1:1", PUBLISHABLE_KEY, SECRET_KEY)

    with pytest.raises(SignInError) as caught:
        client.choose_password(TOKEN, PASSWORD, PASSWORD)

    error: BaseException | None = caught.value
    while error is not None:
        shown = f"{error} {error!r} {error.args}"
        for secret in (SECRET_KEY, PUBLISHABLE_KEY, PASSWORD, TOKEN):
            assert secret not in shown
        assert error.__cause__ is None
        assert error.__suppress_context__ or error.__context__ is None
        error = error.__cause__ or (None if error.__suppress_context__ else error.__context__)
    assert SECRET_KEY not in repr(client)


def test_a_temporary_password_looks_like_the_example() -> None:
    passwords = [sign_ins.temporary_password() for _ in range(200)]

    assert len(set(passwords)) == 200
    for password in passwords:
        assert re.fullmatch(r"[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){2}", password)
        assert re.search(r"[A-Z]", password)
        assert re.search(r"[a-z]", password)
        assert re.search(r"[0-9]", password)
        assert not set(password) & set("0O1lI")


def test_local_mode_makes_no_request_and_the_stand_in_does_nothing(monkeypatch) -> None:
    def no_connection(*args: object, **kwargs: object) -> None:
        raise AssertionError("local mode tried to connect")

    monkeypatch.setattr(socket, "create_connection", no_connection)
    monkeypatch.setattr(socket.socket, "connect", no_connection)
    signed_in = sign_ins.client()

    assert isinstance(signed_in, sign_ins.LocalSignIns)
    assert signed_in.create("a@example.com", PASSWORD) != signed_in.create(
        "a@example.com", PASSWORD
    )
    assert signed_in.check_password("x", "a@example.com", PASSWORD) is True
    assert signed_in.check_password("x", "a@example.com", "wrong") is False
    signed_in.set_password("x", PASSWORD)
    signed_in.delete("x")
    signed_in.choose_password(TOKEN, PASSWORD, PASSWORD)
    signed_in.sign_out_everywhere(TOKEN)


def test_shared_mode_gets_supabase_with_the_settings(supabase, monkeypatch) -> None:
    monkeypatch.delenv(settings.LOCAL_VARIABLE)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:made-up-password@db.example/postgres")
    monkeypatch.setenv("SUPABASE_URL", "https://made-up.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", PUBLISHABLE_KEY)
    monkeypatch.setenv("SUPABASE_SECRET_KEY", SECRET_KEY)
    monkeypatch.setenv("MANAGER_EMAIL", "dana@example.com")
    supabase.answer_with(200, {"id": "abc-123"})
    # The settings take https only, which the server on this computer doesn't speak.
    here = replace(settings.shared(), supabase_url=supabase.url)

    with monkeypatch.context() as patch:
        patch.setattr(settings, "shared", lambda: here)
        assert sign_ins.client().create("ann@example.com", PASSWORD) == "abc-123"
    assert supabase.seen[0].headers["apikey"] == SECRET_KEY
