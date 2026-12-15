"""What's served outside /api, with no sign-in: how to sign in, and the built frontend."""

from pathlib import Path, PurePosixPath

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles

from backend import settings

DIST = Path(__file__).parent.parent / "frontend" / "dist"
INDEX = "index.html"

router = APIRouter()


def check_built() -> None:
    """Stop the app from starting with no frontend to serve."""
    if not (DIST / INDEX).is_file():
        raise settings.SettingsError("The frontend isn't built. Run npm start.")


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


# Last of all the routes, so it only gets what nothing else takes.
@router.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
async def frontend_route(path: str, request: Request) -> Response:
    """A file from the build, or index.html for a page, whose address the browser reads itself."""
    if settings.is_local():  # Vite serves the frontend
        raise HTTPException(404, "Not found")
    is_page = "." not in PurePosixPath(path).name
    # StaticFiles refuses any path that leads out of its folder.
    files = StaticFiles(directory=DIST, check_dir=False)
    response = await files.get_response(INDEX if is_page else path, request.scope)
    if is_page:
        # Ask each time, so a new version shows on the next load. The other files' names change
        # with their contents.
        response.headers["Cache-Control"] = "no-cache"
    return response
