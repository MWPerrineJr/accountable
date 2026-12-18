"""Start the app: `python -m backend.run [--local] [--reload] [--port N]`.

Without --local it's shared mode: Supabase's database and a real sign-in.
"""

import argparse
import os
import sys

import uvicorn

from backend import db, settings, web

THIS_COMPUTER = "127.0.0.1"
EVERY_ADDRESS = "0.0.0.0"
DEFAULT_PORT = 8000
PORT_VARIABLE = "ACCOUNTABLE_API_PORT"
RENDER_DEFAULT_PORT = 10000


def choose_mode(local: bool) -> None:
    """Set the mode where the app, and the reloader's child process, will read it."""
    if local:
        os.environ[settings.LOCAL_VARIABLE] = "1"
    else:
        os.environ.pop(settings.LOCAL_VARIABLE, None)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Start Accountable.")
    parser.add_argument("--local", action="store_true", help="SQLite and a made-up user.")
    parser.add_argument("--reload", action="store_true", help="Restart when the code changes.")
    # frontend/vite.config.ts reads the same setting, to find the backend that npm run dev starts.
    parser.add_argument("--port", type=int, default=os.environ.get(PORT_VARIABLE) or None)
    args = parser.parse_args(argv)

    choose_mode(args.local)
    try:
        if not settings.is_local():
            db.shared_engine()  # reads every setting, and doesn't connect yet
            web.check_built()
    except settings.SettingsError as error:
        print(error, file=sys.stderr)
        sys.exit(1)

    host, port = THIS_COMPUTER, DEFAULT_PORT
    if settings.on_render():
        host, port = EVERY_ADDRESS, int(os.environ.get("PORT", RENDER_DEFAULT_PORT))
    uvicorn.run(
        "backend.main:app",
        host=host,
        port=args.port or port,
        reload=args.reload,
        reload_dirs=["backend"] if args.reload else None,
    )


if __name__ == "__main__":
    main()
