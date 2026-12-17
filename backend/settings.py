"""Which mode the app runs in, and the settings shared mode needs.

Shared mode is the default, so a forgotten setting stops the app rather than opening it to
everyone. Local mode, with its made-up user, has to be asked for and never runs on Render.
"""

import os
from dataclasses import dataclass, field
from functools import cache
from pathlib import Path

from dotenv import dotenv_values

ENV_FILE = Path(__file__).parent.parent / ".env"
LOCAL_VARIABLE = "ACCOUNTABLE_LOCAL"
PUBLISHABLE_PREFIX = "sb_publishable_"
SECRET_PREFIX = "sb_secret_"
SHARED_NAMES = (
    "DATABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SECRET_KEY",
    "MANAGER_EMAIL",
)


class SettingsError(RuntimeError):
    """The app can't start with these settings. The message says what to change."""


@dataclass(frozen=True)
class SharedSettings:
    """What shared mode needs to reach Supabase."""

    database_url: str = field(repr=False)  # it holds the database password
    supabase_url: str
    publishable_key: str
    secret_key: str = field(repr=False)  # it can create and remove sign-ins
    manager_email: str


def on_render() -> bool:
    """Whether this is Render, which sets RENDER on everything it runs."""
    return bool(os.environ.get("RENDER"))


def is_local() -> bool:
    """Whether the app is in local mode, with SQLite and a made-up user."""
    local = os.environ.get(LOCAL_VARIABLE) == "1"
    if local and on_render():
        raise SettingsError("Local mode has no real sign-in, so it can't run on Render.")
    return local


@cache
def shared() -> SharedSettings:
    """Shared mode's settings, from the environment first and then from .env."""
    file = dotenv_values(ENV_FILE)
    values = {name: (os.environ.get(name) or file.get(name) or "").strip() for name in SHARED_NAMES}
    missing = [name for name in SHARED_NAMES if not values[name]]
    if missing:
        raise SettingsError(
            f"Missing settings: {', '.join(missing)}. Add them to .env on a computer, or to "
            "the service's environment on Render. .env.example lists them."
        )
    # /config.json sends this key to everyone, and a secret key would open all the data.
    if not values["SUPABASE_PUBLISHABLE_KEY"].startswith(PUBLISHABLE_PREFIX):
        raise SettingsError(
            f"SUPABASE_PUBLISHABLE_KEY must start with {PUBLISHABLE_PREFIX}, because browsers are "
            "sent it. Copy the publishable key from Supabase: Project Settings, then API Keys."
        )
    # Only the server holds this key, and it's what creates and removes sign-ins.
    if not values["SUPABASE_SECRET_KEY"].startswith(SECRET_PREFIX):
        raise SettingsError(
            f"SUPABASE_SECRET_KEY must start with {SECRET_PREFIX}, because it creates and removes "
            "sign-ins. Copy a secret key from Supabase: Project Settings, then API Keys."
        )
    return SharedSettings(
        database_url=values["DATABASE_URL"],
        supabase_url=values["SUPABASE_URL"].rstrip("/"),
        publishable_key=values["SUPABASE_PUBLISHABLE_KEY"],
        secret_key=values["SUPABASE_SECRET_KEY"],
        manager_email=values["MANAGER_EMAIL"].lower(),
    )
