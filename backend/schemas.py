"""Pydantic models for every request and response, and the field-error exception."""

import re
from datetime import UTC, date, datetime
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
    model_validator,
)
from pydantic_core import PydanticCustomError

Stage = Literal["new", "qualified", "proposal", "negotiation", "won", "lost"]
ContactStatus = Literal["lead", "qualified", "customer"]
ActivityType = Literal["note", "call", "email"]
RecordType = Literal["organization", "contact", "deal", "activity"]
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
IndustryText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]
MAX_VALUE_USD = 2_000_000_000  # Postgres's integers stop just above this
Money = Annotated[int, Field(ge=0, le=MAX_VALUE_USD)]
TermMonths = Annotated[int, Field(ge=1, le=120)]
Percentage = Annotated[int, Field(ge=0, le=100)]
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


class Edit(Request):
    """Base for edits: the fields to change, and what the form saw when it opened."""

    seen_updated_at: datetime | None = None

    def changes(self) -> dict[str, Any]:
        """Only the record's own fields, and only those that were sent."""
        return self.model_dump(exclude_unset=True, exclude={"seen_updated_at"})


# Organizations


class OrganizationCreate(Request):
    name: RequiredText
    website: OptionalText = ""
    industry: IndustryText = ""
    notes: LongText = ""


class OrganizationUpdate(Edit):
    name: RequiredText | None = None
    website: OptionalText | None = None
    industry: IndustryText | None = None
    notes: LongText | None = None


class OrganizationRow(BaseModel):
    id: int
    updated_at: datetime
    name: str
    website: str
    industry: str
    notes: str
    contacts_count: int
    open_deals_count: int
    open_pipeline: int


# Contacts


class ContactCreate(Request):
    name: RequiredText
    organization_id: int
    email: OptionalText = ""
    phone: PhoneText = ""
    job_title: OptionalText = ""
    status: ContactStatus = "lead"


class ContactUpdate(Edit):
    name: RequiredText | None = None
    organization_id: int | None = None
    email: OptionalText | None = None
    phone: PhoneText | None = None
    job_title: OptionalText | None = None
    status: ContactStatus | None = None


class ContactRow(BaseModel):
    id: int
    updated_at: datetime
    name: str
    email: str
    phone: str
    job_title: str
    status: ContactStatus
    organization_id: int
    organization_name: str


# Deals


class DealCreate(Request):
    name: RequiredText
    organization_id: int
    contact_id: int
    stage: Stage = "new"
    value_usd: Money
    term_months: TermMonths = 12
    probability: Percentage | None = None
    close_date: date | None = None


class DealUpdate(Edit):
    name: RequiredText | None = None
    organization_id: int | None = None
    contact_id: int | None = None
    stage: Stage | None = None
    value_usd: Money | None = None
    term_months: TermMonths | None = None
    probability: Percentage | None = None
    close_date: date | None = None


class DealMove(Request):
    stage: Stage
    index: Annotated[int, Field(ge=0)]


class DealRow(BaseModel):
    id: int
    name: str
    organization_id: int
    organization_name: str
    contact_id: int
    contact_name: str
    stage: Stage
    furthest_stage: Stage
    value_usd: int
    term_months: int
    tcv: int
    probability: int
    close_date: date
    position: int
    created_at: datetime
    updated_at: datetime
    late: bool
    on_board: bool


# Activities


class ActivityCreate(Request):
    type: ActivityType
    description: RequiredLongText
    occurred_at: datetime | None = None
    follow_up_date: date | None = None
    done: bool = False
    contact_id: int | None = None
    deal_id: int | None = None

    @model_validator(mode="after")
    def _on_one_record(self) -> "ActivityCreate":
        if (self.contact_id is None) == (self.deal_id is None):
            raise FieldErrors({"record": "Log it on one contact or one deal."})
        return self


class ActivityUpdate(Edit):
    type: ActivityType | None = None
    description: RequiredLongText | None = None
    occurred_at: datetime | None = None
    follow_up_date: date | None = None
    done: bool | None = None


class ActivityRow(BaseModel):
    id: int
    updated_at: datetime
    type: Literal["note", "call", "email", "stage_change"]
    description: str
    occurred_at: UtcMoment
    follow_up_date: date | None
    done: bool
    contact_id: int | None
    contact_name: str | None
    deal_id: int | None
    deal_name: str | None
    organization_name: str | None
    from_stage: Stage | None
    to_stage: Stage | None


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


# Record pages


class LinkedRecord(BaseModel):
    id: int
    name: str


class OrganizationDetail(BaseModel):
    id: int
    updated_at: datetime
    name: str
    website: str
    industry: str
    notes: str
    contacts: list[ContactRow]
    deals: list[DealRow]


class ContactDetail(ContactRow):
    deals: list[DealRow]
    timeline: list[ActivityRow]


class DealDetail(DealRow):
    timeline: list[ActivityRow]


# Deleting and restoring


class DeletePreview(BaseModel):
    record_type: RecordType
    record_id: int
    label: str
    counts: dict[str, int]
    names: dict[str, list[str]]
    blocked: str | None


class DeletionRow(BaseModel):
    id: int
    record_type: RecordType
    record_id: int
    label: str
    summary: str
    deleted_at: datetime
    days_left: int
    blocked: str | None


# Reports


class MonthWon(BaseModel):
    month: str
    revenue: int
    deals: int
    in_progress: bool


class StagePipeline(BaseModel):
    stage: Stage
    value: int
    expected: int
    count: int


class Tiles(BaseModel):
    won_this_month: int
    won_last_12_months: int
    deals_won_last_12_months: int
    open_pipeline: int
    open_deals: int
    expected_revenue: int
    win_rate: int | None
    won_last_90_days: int
    lost_last_90_days: int
    overdue_follow_ups: int
    oldest_overdue: date | None


class Dashboard(BaseModel):
    today: date
    tiles: Tiles
    months: list[MonthWon]
    pipeline_by_stage: list[StagePipeline]
    overdue: list[ActivityRow]
    upcoming: list[ActivityRow]
    recent: list[ActivityRow]


class FunnelRow(BaseModel):
    stage: Stage
    count: int
    value: int
    share_to_next: int | None


class Funnel(BaseModel):
    start: date
    end: date
    rows: list[FunnelRow]
    lost_count: int
    lost_value: int


# Teammates' changes


class Changes(BaseModel):
    version: int
