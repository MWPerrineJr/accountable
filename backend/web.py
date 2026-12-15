"""What's served outside /api, with no sign-in."""

from fastapi import APIRouter, Response

from backend import settings

router = APIRouter()


@router.get("/config.json")
def config_route(response: Response) -> dict[str, str | bool]:
    """Which mode this is and, in shared mode, what the browser needs to sign in."""
    response.headers["Cache-Control"] = "no-store"
    if settings.is_local():
        return {"local": True}
    shared = settings.shared()
    return {
        "local": False,
        "supabase_url": shared.supabase_url,
        "publishable_key": shared.publishable_key,
    }
