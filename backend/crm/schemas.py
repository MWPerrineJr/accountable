"""Pydantic models for the CRM's requests and responses."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from backend.schemas import (
    MAX_VALUE_USD,
    Edit,
    FieldErrors,
    LongText,
    Money,
    OptionalText,
    PhoneText,
    Request,
    RequiredLongText,
    RequiredText,
    UtcMoment,
    WhoAndWhen,
)

Stage = Literal["new", "qualified", "proposal", "negotiation", "won", "lost"]
ContactStatus = Literal["lead", "qualified", "customer"]
ActivityType = Literal["note", "call", "email"]
RecordType = Literal["organization", "contact", "deal", "activity"]

IndustryText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]
TermMonths = Annotated[int, Field(ge=1, le=120)]
Percentage = Annotated[int, Field(ge=0, le=100)]

# Friendlier words for the range rules, by field and which end of the range it's past.
TERM_MESSAGE = "Term must be 1 to 120 months."
PROBABILITY_MESSAGE = "Probability must be 0 to 100."
RANGE_MESSAGES = {
    ("term_months", "greater_than_equal"): TERM_MESSAGE,
    ("term_months", "less_than_equal"): TERM_MESSAGE,
    ("probability", "greater_than_equal"): PROBABILITY_MESSAGE,
    ("probability", "less_than_equal"): PROBABILITY_MESSAGE,
    ("value_usd", "greater_than_equal"): "Value can't be negative.",
    ("value_usd", "less_than_equal"): f"Value can be at most ${MAX_VALUE_USD:,}.",
}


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
    created_by: str | None


# Record pages


class LinkedRecord(BaseModel):
    id: int
    name: str


class OrganizationDetail(WhoAndWhen):
    id: int
    name: str
    website: str
    industry: str
    notes: str
    contacts: list[ContactRow]
    deals: list[DealRow]


class ContactDetail(ContactRow, WhoAndWhen):
    deals: list[DealRow]
    timeline: list[ActivityRow]


class DealDetail(DealRow, WhoAndWhen):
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
    deleted_by: str | None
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
