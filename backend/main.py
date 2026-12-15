"""The FastAPI app: startup, error answers and the feature routers under /api."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import inspect

from backend import (
    activities,
    changes,
    contacts,
    db,
    deals,
    deletions,
    organizations,
    reports,
    seed,
)
from backend.schemas import MAX_VALUE_USD, FieldErrors
from backend.tables import organizations as organizations_table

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


def start_up() -> None:
    """Everything the app does when it starts.

    A new database is filled with the sample data. An existing one is never refilled, so
    deleting every record doesn't bring the sample data back by surprise. It's all one
    transaction: if the first start fails partway, the next one begins again from nothing.
    """
    with db.setting_up(db.get_engine()) as conn:
        is_new = not inspect(conn).has_table(organizations_table.name)
        db.run_migrations(conn)
        if is_new:
            seed.fill(conn, "sample", db.today())
        deletions.purge(conn, db.utc_now())


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    start_up()
    yield


app = FastAPI(title="Accountable", lifespan=lifespan)


def field_message(error: dict) -> str:
    """A short message for one of Pydantic's errors."""
    field = str(error["loc"][-1])
    if error["type"] in ("missing", "string_too_short") or error.get("input") in (None, ""):
        return "Required."
    return RANGE_MESSAGES.get((field, error["type"]), error["msg"])


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    errors: dict[str, str] = {}
    for error in exc.errors():
        field = str(error["loc"][-1]) if len(error["loc"]) > 1 else "body"
        errors.setdefault(field, field_message(error))
    return JSONResponse({"detail": "Check the fields marked.", "errors": errors}, status_code=422)


@app.exception_handler(FieldErrors)
async def field_errors(_request: Request, exc: FieldErrors) -> JSONResponse:
    return JSONResponse(
        {"detail": "Check the fields marked.", "errors": exc.errors}, status_code=422
    )


@app.get("/api/health")
def health() -> dict[str, str]:
    """Say the API is up."""
    return {"status": "ok"}


for feature in (organizations, contacts, deals, activities, deletions, reports, changes):
    app.include_router(feature.router, prefix="/api")
