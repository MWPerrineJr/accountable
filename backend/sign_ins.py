"""Supabase's Auth API: the only place the server creates, changes or checks sign-ins (R28, R34).

Local mode has a stand-in that makes no request. Nothing here logs or repeats the secret key,
a password or a person's token: every error carries a fixed message, and is raised
`from None` so a traceback doesn't print the request that failed.
"""

import contextlib
import http.client
import json
import secrets
import string
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Protocol

from backend import settings

TIMEOUT_SECONDS = 5
TEMPORARY_GROUPS = 3
TEMPORARY_GROUP_LENGTH = 4
# Without 0, O, 1, l and I, which look alike when read out or typed from a screen.
LETTERS = "".join(c for c in string.ascii_letters if c not in "OlI")
DIGITS = "23456789"

UNREACHABLE = "Couldn't reach the sign-in service. Try again in a moment."
KNOWN_ERRORS = {
    "email_exists": (
        "email",
        "Someone with this email already has a sign-in. If they're not listed here, "
        "they will be once they sign in.",
    ),
    "weak_password": ("password", "Choose a longer or less common password."),
    "same_password": ("password", "Choose a different password from the one you have now."),
    "current_password_invalid": ("current_password", "Wrong password."),
}
# These two aren't in KNOWN_ERRORS, because each is only true of one of the calls below.
SIGN_IN_GONE = "This person's sign-in is gone. Remove them, then add them again."
AUTHENTICATOR_ADDED = (
    "An authenticator app was added to this sign-in, so the password can't be changed. "
    "Ask a manager to remove you and add you again. "
    "If you're the only manager, see docs/STATUS.md."
)
INVALID_CREDENTIALS = "invalid_credentials"
NEEDS_AUTHENTICATOR = "insufficient_aal"
ALREADY_GONE = (404, "user_not_found")


class SignInError(Exception):
    """A sign-in change failed. The message is safe to show, and `field` says where."""

    def __init__(
        self,
        message: str = UNREACHABLE,
        field: str | None = None,
        *,
        code: str | None = None,
        status: int | None = None,
    ) -> None:
        super().__init__(message)
        self.field = field
        self.code = code  # Supabase's error_code, for the caller's own decisions
        self.status = status


class SignIns(Protocol):
    """What the routes need from the sign-in service."""

    def create(self, email: str, password: str) -> str:
        """Make a sign-in and return its auth_id."""
        ...

    def set_password(self, auth_id: str, password: str) -> None: ...

    def delete(self, auth_id: str) -> None: ...

    def check_password(self, auth_id: str, email: str, password: str) -> bool: ...

    def choose_password(self, token: str, current: str, password: str) -> None: ...

    def sign_out_everywhere(self, token: str) -> None: ...


class _DoNotFollow(urllib.request.HTTPRedirectHandler):
    """Refuse redirects: urllib would send the same headers, and the key, to the new address."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


class SupabaseSignIns:
    """Supabase's Auth API, asked with `urllib`."""

    def __init__(
        self,
        supabase_url: str,
        publishable_key: str,
        secret_key: str,
        timeout: float = TIMEOUT_SECONDS,
    ) -> None:
        self._base = f"{supabase_url.rstrip('/')}/auth/v1"
        self._publishable_key = publishable_key
        self._secret_key = secret_key
        self._timeout = timeout
        self._opener = urllib.request.build_opener(_DoNotFollow)

    def __repr__(self) -> str:
        return "SupabaseSignIns()"  # the default would show the keys

    def create(self, email: str, password: str) -> str:
        body = {"email": email, "password": password, "email_confirm": True}
        answer = self._send("POST", "/admin/users", self._secret_key, body)
        auth_id = answer.get("id")
        if not isinstance(auth_id, str) or not auth_id:
            raise SignInError()
        return auth_id

    def set_password(self, auth_id: str, password: str) -> None:
        try:
            self._send("PUT", _user_path(auth_id), self._secret_key, {"password": password})
        except SignInError as error:
            if (error.status, error.code) == ALREADY_GONE:  # trying again would never work
                raise SignInError(SIGN_IN_GONE) from None
            raise

    def delete(self, auth_id: str) -> None:
        try:
            self._send("DELETE", _user_path(auth_id), self._secret_key)
        except SignInError as error:
            # Already gone is what was asked for. Any other 404 may have left the sign-in there.
            if (error.status, error.code) != ALREADY_GONE:
                raise

    def check_password(self, auth_id: str, email: str, password: str) -> bool:
        body = {"email": email, "password": password}
        try:
            answer = self._send("POST", "/token?grant_type=password", self._publishable_key, body)
        except SignInError as error:
            if error.code == INVALID_CREDENTIALS:
                return False
            raise  # a fault is never a wrong guess
        self._end_extra_session(answer.get("access_token"))
        user = answer.get("user")
        user_id = user.get("id") if isinstance(user, dict) else None
        if not isinstance(user_id, str) or not user_id:
            raise SignInError()  # a fault must not count as a wrong guess
        return user_id == auth_id

    def choose_password(self, token: str, current: str, password: str) -> None:
        body = {"current_password": current, "password": password}
        try:
            self._send("PUT", "/user", self._publishable_key, body, token)
        except SignInError as error:
            # Anyone at a laptop that's signed in can add an authenticator app at Supabase (R36).
            if error.code == NEEDS_AUTHENTICATOR:
                raise SignInError(AUTHENTICATOR_ADDED) from None
            raise

    def sign_out_everywhere(self, token: str) -> None:
        self._send("POST", "/logout?scope=global", self._publishable_key, token=token)

    def _end_extra_session(self, token: object) -> None:
        """Sign out the session that checking a password made. A failure leaves it to expire."""
        if not isinstance(token, str):
            return
        with contextlib.suppress(SignInError):
            self._send("POST", "/logout?scope=local", self._publishable_key, token=token)

    def _send(
        self,
        method: str,
        path: str,
        key: str,
        body: dict[str, Any] | None = None,
        token: str | None = None,
    ) -> dict[str, Any]:
        """Ask Supabase and return its answer as an object, or raise a SignInError."""
        # Supabase refuses a secret key in Authorization, so the key goes in apikey alone.
        headers = {"apikey": key, "Content-Type": "application/json"}
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(
            self._base + path, data=data, headers=headers, method=method
        )
        try:
            with self._opener.open(request, timeout=self._timeout) as response:
                return _read_object(response.read())
        except urllib.error.HTTPError as error:
            raise _error_from(error) from None
        except (OSError, http.client.HTTPException):  # refused, timed out or cut off midway
            raise SignInError() from None
        except ValueError:  # a key or token that can't go in a header, such as with a line break
            raise SignInError() from None


def _user_path(auth_id: str) -> str:
    return f"/admin/users/{urllib.parse.quote(auth_id, safe='')}"


def _read_object(raw: bytes) -> dict[str, Any]:
    """A JSON object from an answer's body. No body is an empty object, as for a sign-out."""
    if not raw.strip():
        return {}
    try:
        answer = json.loads(raw)
    except ValueError:
        raise SignInError() from None
    if not isinstance(answer, dict):
        raise SignInError()
    return answer


def _error_from(error: urllib.error.HTTPError) -> SignInError:
    """An error status, with what Supabase said about it when that's something to show."""
    try:
        with error:
            answer = _read_object(error.read())
    except (SignInError, OSError, http.client.HTTPException):
        answer = {}
    code = answer.get("error_code")
    code = code if isinstance(code, str) else None
    field, message = KNOWN_ERRORS.get(code or "", (None, UNREACHABLE))
    return SignInError(message, field, code=code, status=error.code)


class LocalSignIns:
    """Local mode's stand-in: no request is made, and nothing is kept."""

    def create(self, email: str, password: str) -> str:
        return str(uuid.uuid4())

    def set_password(self, auth_id: str, password: str) -> None:
        pass

    def delete(self, auth_id: str) -> None:
        pass

    def check_password(self, auth_id: str, email: str, password: str) -> bool:
        return password != "wrong"  # so tests and people trying it can see a refusal

    def choose_password(self, token: str, current: str, password: str) -> None:
        pass

    def sign_out_everywhere(self, token: str) -> None:
        pass


def client() -> SignIns:
    """Supabase's sign-ins in shared mode, and the stand-in in local mode."""
    if settings.is_local():
        return LocalSignIns()
    shared = settings.shared()
    return SupabaseSignIns(shared.supabase_url, shared.publishable_key, shared.secret_key)


def temporary_password() -> str:
    """A password like `Kf7m-Qz3p-Wn8x`, with a capital, a small letter and a digit."""
    alphabet = LETTERS + DIGITS
    length = TEMPORARY_GROUPS * TEMPORARY_GROUP_LENGTH
    while True:
        characters = [secrets.choice(alphabet) for _ in range(length)]
        text = "".join(characters)
        if (
            any(c.isupper() for c in text)
            and any(c.islower() for c in text)
            and any(c.isdigit() for c in text)
        ):
            groups = [
                text[start : start + TEMPORARY_GROUP_LENGTH]
                for start in range(0, length, TEMPORARY_GROUP_LENGTH)
            ]
            return "-".join(groups)
