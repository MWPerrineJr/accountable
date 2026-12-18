"""Which mode the app is in, its settings in shared mode, and how each mode is started."""

import os

import pytest

from backend import run, settings, web
from backend.settings import SettingsError

SHARED = {
    "DATABASE_URL": "postgresql://postgres:made-up@db.example/postgres",
    "SUPABASE_URL": "https://env.supabase.co",
    "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_made-up",
    "SUPABASE_SECRET_KEY": "sb_secret_made-up",
    "MANAGER_EMAIL": "dana@example.com",
}


@pytest.fixture
def shared_settings(monkeypatch, tmp_path) -> None:
    for name, value in SHARED.items():
        monkeypatch.setenv(name, value)
    (tmp_path / "index.html").write_text("made-up build")
    monkeypatch.setattr(web, "DIST", tmp_path)


@pytest.fixture
def started(monkeypatch) -> list[dict]:
    """What uvicorn was asked to run, instead of running it."""
    calls: list[dict] = []

    def record(app: str, **options) -> None:
        calls.append({"app": app, "local": os.environ.get("ACCOUNTABLE_LOCAL"), **options})

    monkeypatch.setattr(run.uvicorn, "run", record)
    return calls


def test_shared_mode_names_every_missing_setting(monkeypatch) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://x.supabase.co")
    with pytest.raises(
        SettingsError,
        match="DATABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, MANAGER_EMAIL",
    ):
        settings.shared()


def test_a_blank_setting_is_missing(monkeypatch, shared_settings) -> None:
    monkeypatch.setenv("DATABASE_URL", "  ")
    with pytest.raises(SettingsError, match="DATABASE_URL"):
        settings.shared()


def test_settings_come_from_the_file(monkeypatch, tmp_path) -> None:
    file = tmp_path / "settings"
    file.write_text("".join(f"{name}={value}\n" for name, value in SHARED.items()))
    monkeypatch.setattr(settings, "ENV_FILE", file)
    assert settings.shared().database_url == SHARED["DATABASE_URL"]
    # Nothing leaks into the environment, where other programs could read it.
    assert "DATABASE_URL" not in os.environ


def test_real_environment_wins_over_the_file(monkeypatch, tmp_path, shared_settings) -> None:
    file = tmp_path / "settings"
    file.write_text("SUPABASE_URL=https://file.supabase.co\n")
    monkeypatch.setattr(settings, "ENV_FILE", file)
    monkeypatch.setenv("SUPABASE_URL", "https://env.supabase.co/")
    assert settings.shared().supabase_url == "https://env.supabase.co"


def test_the_database_address_is_kept_out_of_printed_settings(shared_settings) -> None:
    assert "made-up@db" not in repr(settings.shared())


@pytest.mark.parametrize("key", ["sb_secret_made-up", "eyJ.made-up.service-role", "made-up"])
def test_only_a_publishable_key_is_accepted(monkeypatch, shared_settings, key) -> None:
    # Every browser is sent this key, signed in or not, and a secret one opens all the data.
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", key)
    with pytest.raises(SettingsError, match="sb_publishable_") as refused:
        settings.shared()
    assert key not in str(refused.value)
    assert "Supabase: Settings, then API Keys." in str(refused.value)


def test_the_secret_key_must_be_one(monkeypatch, shared_settings) -> None:
    # A publishable key can't create or remove sign-ins, so it would only fail later.
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_publishable_x")
    with pytest.raises(SettingsError, match="sb_secret_") as refused:
        settings.shared()
    assert "Supabase: Settings, then API Keys." in str(refused.value)
    assert "sb_publishable_x" not in str(refused.value)


def test_settings_never_show_the_secret_key(shared_settings) -> None:
    assert "sb_secret_made-up" not in repr(settings.shared())


def test_the_managers_email_is_tidied(monkeypatch, shared_settings) -> None:
    monkeypatch.setenv("MANAGER_EMAIL", " Dana@Example.com ")
    assert settings.shared().manager_email == "dana@example.com"


@pytest.mark.parametrize("email", ["dana", "dana@example", "Dana Lee <dana@example.com>"])
def test_the_managers_email_must_be_one(monkeypatch, shared_settings, email) -> None:
    # A slip here would start the app and make nobody a manager.
    monkeypatch.setenv("MANAGER_EMAIL", email)
    with pytest.raises(SettingsError, match="MANAGER_EMAIL must be an email address") as refused:
        settings.shared()
    assert email not in str(refused.value)


@pytest.mark.parametrize(
    "address", ["http://env.supabase.co", "env.supabase.co", "ftp://env.supabase.co"]
)
def test_supabase_is_only_asked_over_https(monkeypatch, shared_settings, address) -> None:
    # The secret key is sent there, so anyone on the way could read it.
    monkeypatch.setenv("SUPABASE_URL", address)
    with pytest.raises(SettingsError, match="SUPABASE_URL must start with https://") as refused:
        settings.shared()
    assert "Supabase: choose Connect." in str(refused.value)


def test_local_mode_refuses_to_run_on_render(monkeypatch) -> None:
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(SettingsError, match="Render"):
        settings.is_local()


def test_shared_is_the_default(monkeypatch) -> None:
    monkeypatch.delenv("ACCOUNTABLE_LOCAL")
    assert settings.is_local() is False


def test_local_mode_answers_only_on_this_computer(monkeypatch, started) -> None:
    monkeypatch.delenv("ACCOUNTABLE_LOCAL")
    run.main(["--local"])
    assert [(c["host"], c["port"], c["local"]) for c in started] == [("127.0.0.1", 8000, "1")]


def test_local_mode_can_reload_and_use_another_port(started) -> None:
    run.main(["--local", "--reload", "--port", "8100"])
    assert (started[0]["port"], started[0]["reload"]) == (8100, True)


def test_a_setting_moves_the_port(monkeypatch, started) -> None:
    # For `npm run dev` in a second worktree. The tests' own --port still wins.
    monkeypatch.setenv("ACCOUNTABLE_API_PORT", "8010")
    run.main(["--local"])
    run.main(["--local", "--port", "8100"])
    assert [c["port"] for c in started] == [8010, 8100]


def test_a_port_that_is_not_a_number_stops_with_a_message(monkeypatch, started, capsys) -> None:
    monkeypatch.setenv("ACCOUNTABLE_API_PORT", "eighty")
    with pytest.raises(SystemExit):
        run.main(["--local"])
    assert "invalid int value: 'eighty'" in capsys.readouterr().err
    assert started == []


def test_shared_mode_on_a_computer(started, shared_settings) -> None:
    # Without --local it's shared mode, even if ACCOUNTABLE_LOCAL was left set.
    run.main([])
    assert [(c["host"], c["port"], c["local"]) for c in started] == [("127.0.0.1", 8000, None)]


@pytest.mark.parametrize(("port", "expected"), [(None, 10000), ("12345", 12345)])
def test_shared_mode_on_render(monkeypatch, started, shared_settings, port, expected) -> None:
    monkeypatch.setenv("RENDER", "true")
    if port is None:
        monkeypatch.delenv("PORT", raising=False)
    else:
        monkeypatch.setenv("PORT", port)
    run.main([])
    assert [(c["host"], c["port"]) for c in started] == [("0.0.0.0", expected)]


def test_shared_mode_without_settings_stops_with_a_message(started, capsys) -> None:
    with pytest.raises(SystemExit) as stopped:
        run.main([])
    assert stopped.value.code == 1
    assert (
        "DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY"
        in capsys.readouterr().err
    )
    assert started == []


@pytest.mark.parametrize(
    ("name", "value"), [("MANAGER_EMAIL", "dana"), ("SUPABASE_URL", "http://env.supabase.co")]
)
def test_a_setting_that_is_wrong_stops_the_start(
    monkeypatch, started, shared_settings, capsys, name, value
) -> None:
    monkeypatch.setenv(name, value)
    with pytest.raises(SystemExit) as stopped:
        run.main([])
    assert stopped.value.code == 1
    assert capsys.readouterr().err.startswith(f"{name} must ")
    assert started == []


def test_shared_mode_without_the_built_frontend_stops_with_a_message(
    monkeypatch, started, shared_settings, tmp_path, capsys
) -> None:
    monkeypatch.setattr(web, "DIST", tmp_path / "never-built")
    with pytest.raises(SystemExit) as stopped:
        run.main([])
    assert stopped.value.code == 1
    assert capsys.readouterr().err == "The frontend isn't built. Run npm start.\n"
    assert started == []


def test_local_mode_on_render_stops_with_a_message(monkeypatch, started, capsys) -> None:
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(SystemExit) as stopped:
        run.main(["--local"])
    assert stopped.value.code == 1
    assert "Render" in capsys.readouterr().err
    assert started == []
