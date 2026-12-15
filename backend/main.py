"""The FastAPI app: startup, error answers and the feature routers under /api."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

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
from backend.schemas import FieldErrors

# Friendlier words for the range rules, by field.
RANGE_MESSAGES = {
    "term_months": "Term must be 1 to 120 months.",
    "probability": "Probability must be 0 to 100.",
    "value_usd": "Value can't be negative.",
}


def start_up() -> None:
    """Everything the app does when it starts.

    A new database file is filled with the sample data. An existing one is never refilled,
    so deleting every record doesn't bring the sample data back by surprise.
    """
    is_new = not db.database_path().exists()
    with db.get_engine().begin() as conn:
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
    if error["type"] in ("greater_than_equal", "less_than_equal") and field in RANGE_MESSAGES:
        return RANGE_MESSAGES[field]
    return error["msg"]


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
