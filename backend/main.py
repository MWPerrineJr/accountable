"""The FastAPI app: startup, error answers and the feature routers under /api."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import inspect

from backend import (
    activities,
    auth,
    changes,
    contacts,
    db,
    deals,
    deletions,
    organizations,
    people,
    reports,
    seed,
    web,
)
from backend.schemas import MAX_VALUE_USD, FieldErrors
from backend.sign_ins import SignInError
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


# The API's own documentation pages are off: they'd show the whole API to anyone signed out.
app = FastAPI(
    title="Accountable", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None
)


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


@app.exception_handler(SignInError)
async def sign_in_error(request: Request, exc: SignInError) -> JSONResponse:
    """Supabase refused something typed, or couldn't be asked."""
    if exc.field is not None:
        return await field_errors(request, FieldErrors({exc.field: str(exc)}))
    return JSONResponse({"detail": str(exc)}, status_code=503)


# Everything under /api goes in this router, so no route can be left open by mistake.
api = APIRouter(prefix="/api", dependencies=[Depends(auth.signed_in_person)])

# And everything in it but `people.own_router` waits until the person has chosen theirs (R35).
PASSWORD_CHOSEN = [Depends(auth.current_person)]


@api.get("/health", dependencies=PASSWORD_CHOSEN)
def health() -> dict[str, str]:
    """Say the API is up."""
    return {"status": "ok"}


for feature in (organizations, contacts, deals, activities, deletions, reports, changes, people):
    api.include_router(feature.router, dependencies=PASSWORD_CHOSEN)
api.include_router(people.own_router)


# Last, so it only gets what no other route takes. Without it an unknown address would be
# answered outside the router, with no sign-in asked for.
@api.api_route(
    "/{path:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    include_in_schema=False,
    dependencies=PASSWORD_CHOSEN,
)
def not_found(path: str) -> None:
    raise HTTPException(404, "Not found")


app.include_router(api)
app.include_router(web.router)
