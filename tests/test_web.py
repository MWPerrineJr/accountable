"""What shared mode serves outside /api: the built frontend, with no sign-in (R32)."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend import db, settings, web
from backend.main import app

INDEX = "<!doctype html><title>Accountable</title>"


@pytest.fixture
def dist(tmp_path, monkeypatch) -> Path:
    """A made-up build, with a file beside it that nobody should be sent."""
    folder = tmp_path / "frontend" / "dist"
    (folder / "assets").mkdir(parents=True)
    (folder / "index.html").write_text(INDEX)
    (folder / "assets" / "app.js").write_text("console.log('built')")
    (tmp_path / "pyproject.toml").write_text("private")
    monkeypatch.setattr(web, "DIST", folder)
    return folder


@pytest.fixture
def shared_client(dist, monkeypatch) -> TestClient:
    engine = db.get_engine()
    monkeypatch.setattr(db, "get_engine", lambda: engine)
    monkeypatch.delenv(settings.LOCAL_VARIABLE)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:made-up@db.example/postgres")
    monkeypatch.setenv("SUPABASE_URL", "https://made-up.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_made-up")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_made-up")
    monkeypatch.setenv("MANAGER_EMAIL", "dana@example.com")
    return TestClient(app)


@pytest.mark.parametrize("path", ["/", "/deals/3", "/deals?stage=won", "/deleted", "/assets"])
def test_every_page_is_the_app_and_is_checked_for_a_new_version(shared_client, path) -> None:
    response = shared_client.get(path)
    assert (response.status_code, response.text) == (200, INDEX)
    assert response.headers["content-type"].startswith("text/html")
    assert response.headers["cache-control"] == "no-cache"


def test_a_built_file_is_served(shared_client) -> None:
    response = shared_client.get("/assets/app.js")
    assert (response.status_code, response.text) == (200, "console.log('built')")
    assert "javascript" in response.headers["content-type"]


def test_a_missing_file_is_not_the_app(shared_client) -> None:
    # An old tab asking for a file the new version doesn't have must not be sent HTML as code.
    assert shared_client.get("/assets/missing.js").status_code == 404


@pytest.mark.parametrize("path", ["/%00.js", "/" + "a" * 300 + ".js"])
def test_an_impossible_file_name_is_just_missing(shared_client, path) -> None:
    assert shared_client.get(path).status_code == 404


def test_the_api_still_asks_for_a_sign_in(shared_client) -> None:
    for path in ("/api/nope", "/api/deals"):
        assert shared_client.get(path).status_code == 401


def test_the_settings_for_signing_in_still_come_first(shared_client) -> None:
    assert shared_client.get("/config.json").json()["local"] is False


@pytest.mark.parametrize(
    "path",
    [
        "/..%2f..%2fpyproject.toml",
        "/%2e%2e/%2e%2e/pyproject.toml",
        "/assets/..%2f..%2f..%2fpyproject.toml",
    ],
)
def test_nothing_outside_the_build_is_served(shared_client, path) -> None:
    response = shared_client.get(path)
    assert response.status_code == 404
    assert "private" not in response.text


def test_local_mode_leaves_the_pages_to_vite(dist, client) -> None:
    assert client.get("/").status_code == 404
    assert client.get("/assets/app.js").status_code == 404
