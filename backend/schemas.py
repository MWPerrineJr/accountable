"""The checks on what's sent that any area can use, and the shared requests and answers."""

import re
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
)
from pydantic_core import PydanticCustomError

Role = Literal["manager", "rep"]

RequiredText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
OptionalText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=10_000)]
RequiredLongText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10_000)
]
PhoneText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=50)]
MAX_VALUE_USD = 2_000_000_000  # Postgres's integers stop just above this
Money = Annotated[int, Field(ge=0, le=MAX_VALUE_USD)]
# A stored UTC time, sent with its Z so the browser shows it in its own time zone.
UtcMoment = Annotated[datetime, PlainSerializer(lambda moment: moment.replace(tzinfo=UTC))]

MAX_EMAIL_LENGTH = 320
# The rule browsers use for an email box, in lower case and with a dot needed after the @.
EMAIL_LABEL = r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?"
EMAIL_PATTERN = re.compile(
    rf"[a-z0-9.!#$%&'*+/=?^_`{{|}}~-]+@{EMAIL_LABEL}(?:\.{EMAIL_LABEL})+",
)


def lower_case_email(text: str) -> str:
    """The email in lower case, or an error (a ValueError) if it isn't one."""
    email = text.lower()
    if len(email) > MAX_EMAIL_LENGTH or not EMAIL_PATTERN.fullmatch(email):
        raise PydanticCustomError("email", "Enter an email address.")
    return email


EmailText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1),
    AfterValidator(lower_case_email),
]


def _without_nul(name: str) -> str:
    # Postgres can't store one. An add would find out only after Supabase made the sign-in.
    if "\x00" in name:
        raise PydanticCustomError("name", "Use letters, numbers and symbols only.")
    return name


PersonName = Annotated[RequiredText, AfterValidator(_without_nul)]

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_BYTES = 72  # the most Supabase takes


def _right_length(password: str) -> str:
    # One of only spaces is refused too: it could never be given later as the current one.
    if len(password) < MIN_PASSWORD_LENGTH or not password.strip():
        message = f"Use at least {MIN_PASSWORD_LENGTH} characters."
        raise PydanticCustomError("password", message)
    # Counted in bytes, as Supabase does, so an accented letter is two. JSON can hold half of an
    # emoji's pair, which has no bytes in UTF-8: `surrogatepass` counts it too.
    if len(password.encode(errors="surrogatepass")) > MAX_PASSWORD_BYTES:
        message = f"Use at most {MAX_PASSWORD_BYTES} characters."
        raise PydanticCustomError("password", message)
    return password


class FieldErrors(Exception):
    """A rule broken by a request, answered with 422 and a message for each field."""

    def __init__(self, errors: dict[str, str]) -> None:
        super().__init__(errors)
        self.errors = errors


class Request(BaseModel):
    """Base for request bodies: unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")


class WhoAndWhen(BaseModel):
    """Base for a record page's answer: who added and last changed it, where it's known (R37)."""

    created_at: datetime
    created_by: str | None
    updated_at: datetime
    updated_by: str | None


class Edit(Request):
    """Base for edits: the fields to change, and what the form saw when it opened."""

    seen_updated_at: datetime | None = None

    def changes(self) -> dict[str, Any]:
        """Only the record's own fields, and only those that were sent."""
        return self.model_dump(exclude_unset=True, exclude={"seen_updated_at"})


# People


class PersonChange(Request):
    """Base for changes to people, which all carry the password of the person making them.

    `people.confirmed_manager` has checked it by the time a route has one of these, so it's
    only here to be allowed in the body, and it's left out of every copy and printout.
    """

    your_password: Annotated[str, Field(exclude=True, repr=False)]


class PersonCreate(PersonChange):
    name: PersonName
    email: EmailText
    role: Role


class PersonUpdate(PersonChange):
    name: PersonName | None = None
    role: Role | None = None


class PersonRow(BaseModel):
    id: int
    name: str
    email: str
    role: Role
    must_change_password: bool


class PersonWithPassword(BaseModel):
    """Someone just added or reset. This is the only time their temporary password is seen."""

    person: PersonRow
    temporary_password: str = Field(repr=False)


class PasswordChoice(Request):
    """Someone's own new password, with the one it replaces. Neither is ever printed."""

    current_password: str = Field(repr=False)
    password: Annotated[str, AfterValidator(_right_length)] = Field(repr=False)


# Teammates' changes


class Changes(BaseModel):
    version: int
