"""The number that goes up with every save, for open pages to watch (Concern 13)."""

from fastapi import APIRouter
from sqlalchemy import select

from backend import db
from backend.schemas import Changes
from backend.tables import changes

router = APIRouter()


@router.get("/changes", response_model=Changes)
def read_route(conn: db.Conn) -> dict:
    return {"version": conn.execute(select(changes.c.version)).scalar_one()}
