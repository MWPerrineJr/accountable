# Sign-in and a shared database: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small team signs in to one Accountable on the web and works on the same data, while `npm run dev` and the tests stay on this computer.

**Architecture:** One FastAPI app with two modes. Shared mode (the default) uses Postgres on Supabase and checks a Supabase token on every `/api` request. Local mode (asked for with `--local`) uses SQLite and a made-up user. Every save adds one to a number in the database, and open pages poll that number to know when to refresh.

**Tech stack:** FastAPI, SQLAlchemy Core, Alembic, psycopg 3, PyJWT, React, TanStack Query, supabase-js, Render.

**Spec:** `docs/spec.md` (R1–R4, R20–R23, R25–R32, Concerns 11–18), from `docs/changes/multi-user/intent.md`.

**Status:** tasks 1 to 9 are built. Task 10's documents, review, by-hand check and harness improvements are done. Its check against Supabase (Step 2) is done except for the part that needs two people signed in, and the deploy (Step 5) waits for the user to say so. `docs/STATUS.md` has the details.

## Global constraints

- `npm run dev`, `npm run seed`, `npm test` and `npm run check` never touch Supabase, and CI needs no secrets.
- The browser holds only Supabase's address and the publishable key. No secret or service-role key is used anywhere.
- No raw SQL, except the row-level security statement in migration 0004.
- `PYTHON_VERSION` is a full 3.12 release, because Render refuses a short one: `3.12.12`, the version used here.
- Never read or edit `.env`. The user fills it in.
- Colors come only from the tokens in `frontend/src/styles/index.css`.
- `npm run check` passes at the end of every task, then commit. Nothing is pushed without the user's say-so.

## New dependencies, and the case for each

| Package | Why |
| --- | --- |
| `psycopg[binary]` | SQLAlchemy needs a driver to talk to Postgres. There's no way round one. |
| `pyjwt[crypto]` | Checks a token's signature on this server, in under a millisecond. Without it, every request would wait for a call to Supabase. Hand-written signature checks are a security risk. |
| `python-dotenv` | Reads `.env`. It's already installed, because uvicorn uses it. This only makes it official. |
| `@supabase/supabase-js` | Signs in, keeps the session, and renews the token each hour across tabs. It loads only in shared mode, so local mode stays as fast as today. |

## Found while planning

Today's code has these problems, which only show with Postgres, a distant server or a second person:

1. **A save answers before it's committed.** Tested on FastAPI 0.166: code after `yield` in a dependency runs after the answer is sent. The refresh that follows a save could read the old data. Task 3.
2. **Sample data would break the first real save.** It's inserted with its own ids, and Postgres doesn't count those, so the next new record would reuse id 1 and fail. Task 5.
3. **Expected revenue can overflow.** ACV × probability is worked out in 32 bits on Postgres, so one open deal over about $21 million would break the dashboard. Task 5.
4. **SQLite ignores text lengths, Postgres doesn't.** A 60-character phone number saves today and would crash there. Task 5.
5. **Activity times have no time zone.** They're stored in the server's local time, which on Render is UTC, so a stage change made at 14:00 in New York would show as 19:00. Task 2 stores them in UTC and converts the ones in the local database.
6. **Open forms reset when their record changes.** React Hook Form's `values` option does that, so a teammate's change would wipe what you're typing. Task 8.
7. **Anyone could create an account.** Supabase allows sign-ups by default, and the publishable key is public. Setup, step 3.

## Review focus

1. **A database password with `@`, `#` or `/` in it:** the app stops with a message that names `DATABASE_URL`, says to percent-encode the password, and never prints it. Task 5.
2. **The first start dies halfway through the sample data:** the next start begins again from nothing, not from empty tables. Task 5.
3. **A laptop wakes after its token ran out:** the token is renewed and the person stays signed in. Task 7.
4. **A phone keyboard adds a space to the email:** sign-in still works. Task 7.
5. **A teammate deletes the record you're editing from a table:** the save is refused, and the form stays open with what you typed. Task 8.

## Setup by the user

Needed before Task 10. Tasks 1 to 9 don't wait for it.

1. Create a Supabase project. Note its region: Render's should be the closest one, and Render's can't be changed later.
2. Under JWT signing keys, check the current key is ES256 or RS256, not the legacy shared secret.
3. Under Authentication, turn off new user sign-ups and anonymous sign-ins.
4. Add two users, with passwords, and confirm their emails.
5. Copy `.env.example` (Task 9) into `.env` and fill it in. `DATABASE_URL` is the **session pooler** address, on port 5432.

## Files

| File | Job |
| --- | --- |
| `backend/settings.py` (new) | Which mode, and shared mode's settings |
| `backend/run.py` (new) | Starts the app in either mode |
| `backend/clock.py` (new) | Today, and UTC conversions, in the browser's time zone |
| `backend/edits.py` (new) | Refuses a save over someone else's change |
| `backend/auth.py` (new) | Who is signed in |
| `backend/web.py` (new) | `/config.json` and the built frontend |
| `backend/migrations/versions/` | `0002` activity times to UTC, `0003` the `changes` table, `0004` row-level security |
| `frontend/src/lib/auth.ts` (new) | One sign-in interface, with a Supabase and a local version |
| `frontend/src/components/AuthGate.tsx`, `pages/SignIn.tsx` (new) | The sign-in screen in place of the app |
| `frontend/src/lib/live.ts` (new) | Watches for teammates' changes |
| `frontend/src/forms/useOpenings.ts` (new) | Makes each opening of a form start afresh, and keep what it opened with |
| `render.yaml`, `.env.example` (new) | How Render runs it, and the settings it needs |

---

### Task 1: Two modes

**Files:** create `backend/settings.py`, `backend/run.py`, `tests/test_settings.py`. Modify `package.json`, `e2e/playwright.config.ts`, `tests/conftest.py`, `pyproject.toml`.

**Produces:**
- `settings.SettingsError(RuntimeError)`
- `settings.is_local() -> bool`: true when `ACCOUNTABLE_LOCAL` is `1`. Raises `SettingsError` if `RENDER` is also set.
- `settings.SharedSettings(database_url: str, supabase_url: str, publishable_key: str)`, a frozen dataclass
- `settings.shared() -> SharedSettings`, cached with `functools.cache`
- `python -m backend.run [--local] [--reload] [--port N]`

- [x] **Step 1:** `uv add python-dotenv`
- [x] **Step 2: Make every test local.** In `conftest.py`, an autouse fixture sets `ACCOUNTABLE_LOCAL=1`, removes `RENDER` and the three settings from the environment, points `settings.ENV_FILE` at a file that doesn't exist, and clears `shared`'s cache. This is what keeps the tests away from the real `.env`.
- [x] **Step 3: Write the failing tests.**

```python
def test_shared_mode_names_every_missing_setting(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://x.supabase.co")
    with pytest.raises(SettingsError, match="DATABASE_URL, SUPABASE_PUBLISHABLE_KEY"):
        settings.shared()

def test_real_environment_wins_over_the_file(monkeypatch, tmp_path): ...
    # the file says https://file.supabase.co, the environment https://env.supabase.co/
    assert settings.shared().supabase_url == "https://env.supabase.co"  # no trailing slash

def test_local_mode_refuses_to_run_on_render(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(SettingsError, match="Render"):
        settings.is_local()

def test_shared_is_the_default(monkeypatch):
    monkeypatch.delenv("ACCOUNTABLE_LOCAL")
    assert settings.is_local() is False
```

For `run`, replace `uvicorn.run` with a recorder and assert: `--local` binds `127.0.0.1:8000`. Shared mode binds `127.0.0.1:8000` on a computer, and `0.0.0.0` on `PORT` (default 10000) when `RENDER` is set. Shared mode without settings exits with code 1 and prints the message, not a traceback.

- [x] **Step 4:** Run `uv run pytest tests/test_settings.py`. Expected: FAIL, no module `backend.settings`.
- [x] **Step 5: Implement both modules.** Read the file with `dotenv_values`, which returns a dict, so nothing from `.env` leaks into the environment. `run` sets `ACCOUNTABLE_LOCAL` before calling `uvicorn.run("backend.main:app", ...)`, so the reloader's child process gets it too.
- [x] **Step 6: Use it.** `dev` runs `uv run python -m backend.run --local --reload`. Playwright's server runs `uv run python -m backend.run --local --port 8100`.
- [x] **Step 7:** `npm run check` passes. Commit "Add local and shared modes".

### Task 2: The browser's time zone, and activity times in UTC

**Files:** create `backend/clock.py`, `tests/test_clock.py`, migration `0002_activity_times_in_utc.py`, `e2e/timezone.spec.ts`. Modify `db.py`, `migrations/env.py`, `activities.py`, `contacts.py`, `organizations.py`, `deals.py`, `reports.py`, `schemas.py`, `seed.py`, `frontend/src/api.ts`, `frontend/src/components/Timeline.tsx`, and their tests.

**Produces:**
- `clock.Clock(zone: tzinfo | None)`, frozen, where `None` is the computer's own zone, with `today() -> date`, `to_utc(moment: datetime) -> datetime` and `midnight_utc(day: date) -> datetime`. Datetimes going in without a zone are in `zone`. Those coming out are UTC without zone info, as the database stores them.
- `clock.BrowserClock`: `Annotated[Clock, Depends(...)]`, built from the `X-Time-Zone` header
- `db.run_migrations(conn: Connection, revision: str = "head") -> None`
- `activities.create_activity(conn, data, clock)`, `activities.update_activity(conn, activity_id, data, clock)`, `reports.funnel(conn, start, end, clock)`

- [x] **Step 1: Write the failing clock tests,** with `db.utc_now` replaced to return `datetime(2026, 12, 10, 2, 0)`.

```python
@pytest.mark.parametrize(
    ("zone", "expected"),
    [
        ("America/New_York", date(2026, 12, 9)),
        ("UTC", date(2026, 12, 10)),
        ("Asia/Tokyo", date(2026, 12, 10)),
    ],
)
def test_today_is_the_browsers(zone, expected): ...


def test_to_utc():
    assert Clock(ZoneInfo("America/New_York")).to_utc(datetime(2026, 12, 9, 14)) == datetime(
        2026, 12, 9, 19
    )


@pytest.mark.parametrize("header", [None, "", "Etc/Unknown", "../etc/passwd", "America"])
def test_an_unusable_header_means_the_servers_zone(header): ...
```

Through the API, with the header `America/New_York` at that moment: a deal due 9 December isn't late, and is with `Asia/Tokyo`. `GET /api/dashboard` gives `"today": "2026-12-09"`. An activity posted with `occurred_at` `2026-12-09T14:00` comes back as `2026-12-09T19:00:00Z`. A stage change's entry is stamped `2026-12-10T02:00:00Z`.

- [x] **Step 2: Write the failing migration test.** With `TZ` set to `America/Chicago` and `time.tzset()`: migrate to `0001`, insert an activity at `2026-12-01 10:30`, migrate to head, and expect `2026-12-01 16:30`. Skip it on Windows, which has no `tzset`.
- [x] **Step 3:** Run both. Expected: FAIL.
- [x] **Step 4: Implement.** Every route that calls `db.today()` takes a `BrowserClock` instead. `db.today()` stays for the sample data only. `add_stage_change` uses `db.utc_now()`. Delete `local_now`, `as_local` and `local_midnight_in_utc`. `ActivityRow.occurred_at` gets a serializer that adds `Z`. `seed.fill` passes activity times through its own `to_utc`. `env.py` takes its connection from `config.attributes["connection"]`. The migration converts each row in Python, both ways.
- [x] **Step 5: Frontend.** `request` sends `X-Time-Zone: Intl.DateTimeFormat().resolvedOptions().timeZone`. `forInput` in `Timeline.tsx` becomes `format(new Date(value), "yyyy-MM-dd'T'HH:mm")`. Test that editing an activity without touching its time sends back the same moment.
- [x] **Step 6: End-to-end test (success criterion 5).** Open two contexts with `timezoneId` `Pacific/Kiritimati` (UTC+14) and `Etc/GMT+12` (UTC−12). They're 26 hours apart, so their dates always differ. A deal due the day before Kiritimati's today shows the Late badge in the first and not in the second.
- [x] **Step 7:** `npm run check` passes. Commit "Use the browser's time zone and store activity times in UTC".

### Task 3: Count every save, and commit before answering

**Files:** create migration `0003_changes.py`, `backend/changes.py`, `tests/test_changes.py`. Modify `tables.py`, `db.py`, `main.py`, `seed.py`, and every route's connection parameter.

**Produces:**
- `tables.changes`: `id`, `version` (both integers). The migration adds its one row, `id=1, version=0`.
- `db.Conn`: `Annotated[Connection, Depends(connection, scope="function")]`, in place of `conn: Connection = Depends(db.connection)` in every route
- `db.record_change(conn: Connection) -> None`
- `GET /api/changes` → `{"version": int}`

- [x] **Step 1: Write the failing tests.** A POST, a PATCH, a move, a delete and a restore each raise the version by 1. A GET and a save refused with 422 leave it alone. `seed.fill` raises it. And the commit order, by looking at the database the moment the answer starts:

```python
def test_a_save_is_committed_before_the_answer():
    seen = []

    async def spy(scope, receive, send):
        async def watched(message):
            if message["type"] == "http.response.start":
                seen.append(count(organizations))
            await send(message)

        await app(scope, receive, watched)

    TestClient(spy).post("/api/organizations", json={"name": "Seen Co"})
    assert seen == [1]
```

- [x] **Step 2:** Run `uv run pytest tests/test_changes.py`. Expected: FAIL, and the last test with `[0]`.
- [x] **Step 3: Implement.** `db.connection` takes the `Request` and, for any method but GET, calls `record_change` **before** it yields. Doing it first locks the row, so saves take turns. That's also what stops two drags at once from scrambling a column, and what makes Task 4's check safe.
- [x] **Step 4:** `npm run check` passes, `tests/test_speed.py` included. Commit "Count every save and commit before answering".

### Task 4: Refuse a save over someone else's change

**Files:** create `backend/edits.py`, `tests/test_edits.py`. Modify `schemas.py`, `organizations.py`, `contacts.py`, `deals.py`, `activities.py`.

**Produces:**
- `edits.check_unchanged(seen: datetime | None, current: datetime, record: str) -> None`, which raises a 409
- `updated_at: datetime` on `OrganizationRow`, `OrganizationDetail`, `ContactRow`, `DealRow` and `ActivityRow`
- `seen_updated_at: datetime | None = None` on the four `...Update` models, never written to the table

- [x] **Step 1: Write the failing tests,** for each of the four record types.

```python
def test_a_save_over_someone_elses_change_is_refused(client, kind):
    opened = read(client, kind)
    patch(client, kind, theirs).raise_for_status()
    mine = patch(client, kind, ours | {"seen_updated_at": opened["updated_at"]})
    assert mine.status_code == 409
    assert mine.json()["detail"] == (
        f"Someone else changed this {kind} while you had it open. "
        "Copy anything you need, then close this and open it again."
    )
    assert theirs.items() <= read(client, kind).items()
```

Also: a save with the current `updated_at` works, and so does one without `seen_updated_at`. A teammate's move to another **stage** causes a refusal, and a move within the column doesn't. A deleted record gives 404.

- [x] **Step 2:** Run it. Expected: FAIL, `seen_updated_at` isn't an allowed field.
- [x] **Step 3: Implement.** Compare for exact equality: both databases keep microseconds. Each update function checks straight after it reads the current row.
- [x] **Step 4:** `npm run check` passes. Commit "Refuse a save over someone else's change".

### Task 5: Postgres

**Files:** create migration `0004_row_level_security.py`, `tests/test_postgres.py`. Modify `db.py`, `main.py`, `seed.py`, `schemas.py`, `reports.py`, `tests/conftest.py`, `tests/test_startup.py`, `pyproject.toml`.

**Produces:** `db.local_engine() -> Engine`, `db.shared_engine() -> Engine`, and `db.get_engine()`, which picks by `settings.is_local()`.

- [x] **Step 1:** `uv add "psycopg[binary]"`
- [x] **Step 2: Write the failing tests that need no Postgres.**
  - `shared_engine()` turns both `postgres://` and `postgresql://` into `postgresql+psycopg://`, and asks for SSL.
  - `postgresql://u:p@ss#1@host/db` raises `SettingsError` that mentions `DATABASE_URL` and "percent-encode", and doesn't contain `p@ss#1`.
  - Local mode with `DATABASE_URL` set still uses the SQLite file, and so does `seed.main(["--yes"])`.
  - A phone of 51 characters, an industry of 101 and a value of 2,000,000,001 each give 422. The last says "Value can be at most $2,000,000,000."
  - If `seed.fill` fails during the first start, the next `start_up()` ends with 60 organizations.
  - Migration 0004's `TABLES` is every table in `metadata`, plus `alembic_version`. A new table fails this test until a migration turns its security on.
- [x] **Step 3: Implement.**
  - The engine: `pool_pre_ping=True`, `pool_size=5`, `max_overflow=5`, and `connect_args` of `sslmode="require"`, `connect_timeout=10` and `prepare_threshold=None`. The last keeps it working if someone pastes the transaction pooler's address.
  - `start_up` uses one transaction: the database is new if it has no `organizations` table, then migrate, then fill if new. A failure undoes all of it.
  - On Postgres, `seed.fill` ends by moving each table's id counter past the sample ids, with `func.setval(func.pg_get_serial_sequence(...), func.max(id))`.
  - `reports.expected` casts the value to `BigInteger` before multiplying.
  - Migration 0004 does nothing on SQLite.
- [x] **Step 4: Let the backend tests run on a throwaway Postgres.** When `TEST_POSTGRES_URL` is set, `conftest.py` empties that database before each test and makes `db.get_engine` return it. It refuses any host but `localhost` or `127.0.0.1`. Tests about SQLite files are skipped there. `test_postgres.py` runs only there: every table has `relrowsecurity` on, a record can be added after the sample data, and a $2,000,000,000 deal at 75% doesn't break the dashboard.
- [x] **Step 5: Run them.** This downloads the `postgres:17` Docker image, about 150 MB, so ask the user first.

```bash
docker run --rm -d --name accountable-pg -e POSTGRES_PASSWORD=test -p 5433:5432 postgres:17
TEST_POSTGRES_URL=postgresql://postgres:test@localhost:5433/postgres uv run pytest
docker stop accountable-pg
```

Expected: all pass, with only the SQLite-file tests skipped. `sslmode` isn't used here, because this engine is the tests' own.

- [x] **Step 6:** `npm run check` passes. Commit "Run on Postgres".

### Task 6: Check the token on every request

**Files:** create `backend/auth.py`, `backend/web.py`, `tests/test_auth.py`. Modify `main.py`, `pyproject.toml`, `frontend/vite.config.ts`.

**Produces:**
- `auth.User(id: str, email: str)`, `auth.LOCAL_USER`, `auth.current_user(...) -> User`, a dependency
- `auth.signing_keys(supabase_url: str) -> PyJWKClient`, cached
- `GET /config.json` → `{"local": true}` or `{"local": false, "supabase_url": ..., "publishable_key": ...}`, with `Cache-Control: no-store`

- [x] **Step 1:** `uv add "pyjwt[crypto]"`
- [x] **Step 2: Write the failing tests,** in shared mode with made-up settings. Make an ES256 key pair in the test, and replace `signing_keys` with a stand-in that returns its public key.

```python
def test_every_api_route_refuses_without_a_token(shared_client):
    for method, path in api_routes(app):  # every route under /api, with 1 for each id
        assert shared_client.request(method, path).status_code == 401, (method, path)
```

Each of these is refused with 401 and "Sign in to use Accountable.": a token that has expired, has another audience, has another issuer, is signed by another key, is signed with HS256, is for an anonymous user (`is_anonymous: true`), or has no `sub`, and an `Authorization` header that isn't `Bearer`. A good token gets 200 from `/api/health`. When the keys can't be fetched the answer is 503, "Couldn't check your sign-in. Try again in a moment." An unknown path under `/api` gives 401 signed out and 404 signed in. `/docs` and `/openapi.json` aren't served. `/config.json` has exactly the keys above, and never the database's address.

- [x] **Step 3:** Run it. Expected: FAIL.
- [x] **Step 4: Implement.** Put every router, `/health` and a catch-all 404 under one `APIRouter(prefix="/api", dependencies=[Depends(auth.current_user)])`, so a new route can't be left open by mistake. Check with `algorithms=["ES256", "RS256"]`, `audience="authenticated"`, `issuer=f"{supabase_url}/auth/v1"` and `exp` and `sub` required. The keys come from `{supabase_url}/auth/v1/.well-known/jwks.json` and are kept for 10 minutes. Catch `PyJWKClientConnectionError` before its parent class, or a network fault turns into a 401. In local mode, return `LOCAL_USER` without looking at the header. Add `/config.json` to Vite's proxy.
- [x] **Step 5:** `npm run check` passes. Commit "Check the sign-in token on every request".

### Task 7: The sign-in screen and Sign out

**Files:** create `frontend/src/lib/auth.ts`, `components/AuthGate.tsx`, `pages/SignIn.tsx`, a test for each, and `e2e/sign-in.spec.ts`. Modify `api.ts`, `App.tsx`, `components/TopBar.tsx`, and the tests that render `App`.

**Produces:**

```ts
export type AuthClient = {
  local: boolean
  getToken(): Promise<string | null>
  signIn(email: string, password: string): Promise<void> // throws an Error with the message to show
  signOut(): Promise<void>
  onChange(listener: (signedIn: boolean) => void): () => void // calls back once with the current state
}
export function loadAuth(): Promise<AuthClient> // reads /config.json
export function useAuth(): AuthClient // inside AuthGate
```

`api.ts` gets `setAuth(auth: AuthClient): void`.

- [x] **Step 1:** `npm install @supabase/supabase-js -w frontend`
- [x] **Step 2: Write the failing unit tests.**
  - The Supabase client signs in with the email trimmed. "Invalid login credentials" becomes "Wrong email or password.", a network failure "Couldn't reach the sign-in service. Check your connection and try again.", and anything else "Couldn't sign in. Try again in a moment."
  - `getToken` calls `getSession()` each time, which renews a token that has run out. It keeps no copy.
  - `signOut` passes `{ scope: 'local' }`. Supabase's default signs the person out of every device.
  - `request` sends `Authorization: Bearer <token>` when there is one. A 401 signs out. A 503 doesn't.
  - `AuthGate`: signed out shows the sign-in screen, signed in shows the app. Signing out clears the query cache and closes the toasts, so no Undo is left behind. Until it knows, it shows only the page background. If `/config.json` can't be read it says "Couldn't reach Accountable. Check your connection." with a "Try again" button.
  - `SignIn`: labels tied to their fields, `autocomplete` of `username` and `current-password`, "Signing in…" while it works, and the message in a `role="alert"`. The local-mode line shows only in local mode.
  - `TopBar`: Recently deleted and Sign out keep their names when only their icons show.
  - Signing out works with no connection. (Changed while building: supabase-js removes the sign-in from the browser before it tells Supabase, so the failure message first planned here could never show.)
- [x] **Step 3:** Run `npm run test:frontend`. Expected: FAIL.
- [x] **Step 4: Implement.** `AuthGate` goes around `RouterProvider` and inside `QueryClientProvider`, so the address stays the same through sign-in. Load supabase-js with `await import(...)`, only in shared mode. The screen follows the spec's Screens section. Sign out is a button in the top bar, after Recently deleted, with lucide's `LogOut` icon, styled like its neighbour. Below Tailwind's `xl` (1280 px) both show icons only, with `aria-label` and a tooltip.
- [x] **Step 5: End-to-end tests.** In `e2e/sign-in.spec.ts`, `page.route` answers `/config.json` with shared mode and `http://localhost:5174` as Supabase's address, and answers `/auth/v1/token` and `/auth/v1/logout`. This runs the real supabase-js without leaving this computer.
  - Signed out, each of the 9 routes shows the sign-in screen and sends nothing to `/api`.
  - A wrong password shows the message.
  - Signing in at `/deals?stage=won` opens that page, and its `/api` requests carry the token.
  - A reload stays signed in. Sign out returns to the sign-in screen, in a second tab too.
  - `e2e/layout.spec.ts` still passes, and also checks that the menu is centred to within 2 px at 1280 and 1024 px.
- [x] **Step 6:** Check the sign-in screen by eye in light and dark mode. `npm run check` passes. Commit "Add the sign-in screen and Sign out".

### Task 8: Teammates' changes, and forms that keep what you typed

**Files:** create `frontend/src/lib/live.ts`, `frontend/src/forms/useOpenings.ts`, their tests, and `e2e/together.spec.ts`. Modify `api.ts`, `App.tsx`, `pages/Pipeline.tsx`, `components/Timeline.tsx`, the three forms and `forms/FormDialog.tsx`.

**Produces:**
- `useOpenings(open: boolean): number`: how many times a form has been opened, used as its `key`. (Changed while building from `useWhileOpen`, which kept the record but not a clean form: cancelled typing and an old refusal came back on the next opening.)
- `useLiveUpdates(): boolean`: false until the first version has been asked for

- [x] **Step 1: Write the failing unit tests.**
  - Each of the three forms: open it, type in one field, re-render with the record changed, and what was typed is still there. Saving sends the `updated_at` the form **opened** with. Closing and opening again shows the new record. The activity dialog already holds its record, so it only needs to send `seen_updated_at`.
  - After a 409 or a 404 the form stays open with what was typed and shows the message, and the page behind refreshes.
  - Live updates: a higher version refreshes the active queries, and the same version doesn't. While `queryClient.isMutating()` is above 0 it waits, then refreshes when that ends. The board keeps the deals it had until a drag ends.
- [x] **Step 2:** Run them. Expected: FAIL, with the typed text gone.
- [x] **Step 3: Implement the forms.** Give each form `key={useOpenings(open)}` and `defaultValues` from the record it opened with. Add `seen_updated_at?: string` to the three update calls and to `updateActivity`. In `useSaveHandler`, refresh the queries after a 409 or a 404.
- [x] **Step 4: Implement live updates.** `useQuery` on `['changes']` with `refetchInterval: 3000`, `staleTime: 0` and `refetchOnWindowFocus: 'always'`. TanStack Query already stops the interval while the tab is hidden. `Layout` shows the page only once `useLiveUpdates()` is true. The number has to be read **before** the page's data, or a change landing between the two would be missed. If the request fails it counts as asked, so the page can show its own error. `Pipeline` keeps showing the deals it had from the start of a drag to its drop or cancel. (Changed while building from pausing the refresh, which would miss one already on its way.)
- [x] **Step 5: End-to-end tests with two browser contexts (success criterion 4).**
  - A deal renamed in one shows in the other within 5 seconds, without a reload.
  - With an edit form open and half typed in one, a change in the other leaves the typing alone, and saving shows the refusal.
  - A deal deleted in one while the other is on its page: that page says it can't be found.
  - A card held mid-drag in one while the other adds a deal: the drag carries on, the drop lands, and the new deal then appears.
- [x] **Step 6:** `npm run check` passes, `e2e/speed.spec.ts` included. Commit "Show teammates' changes and refuse clashing saves".

### Task 9: Run the way Render does

**Files:** create `render.yaml`, `.env.example`, `tests/test_web.py`. Modify `backend/web.py`, `backend/main.py`, `package.json`.

**Produces:** `web.frontend_route`, the last route of all, which serves the build in shared mode only. (Changed while building from a mounted `BuiltFrontend` class: a mount is fixed when the app is imported, before the mode is known.) `web.check_built()`, which stops shared mode when there's no build.

- [x] **Step 1: Write the failing tests,** with a made-up `dist` folder. `/` and `/deals/3` give `index.html` with `Cache-Control: no-cache`. `/assets/app.js` gives the file. `/assets/missing.js` gives 404, not `index.html`. `/api/nope` gives 401. `/..%2f..%2fpyproject.toml` doesn't give the file. Shared mode without a `dist` folder stops with "The frontend isn't built. Run npm start."
- [x] **Step 2:** Run it. Expected: FAIL. Implement, and run it again. Expected: PASS.
- [x] **Step 3:** Add `"start": "npm run build -w frontend && uv run python -m backend.run"`.
- [x] **Step 4: Write `.env.example`** with the three names, placeholder values, and comments saying to use the session pooler's address and to percent-encode the password. Check that gitleaks passes on it.
- [x] **Step 5: Write `render.yaml`.** Set `region` to the one closest to the Supabase project, which the user gives.

```yaml
services:
  - type: web
    name: accountable
    runtime: python
    plan: free
    region: # ask the user: oregon, ohio, virginia, frankfurt or singapore
    buildCommand: npm ci --ignore-scripts && npm run build -w frontend && uv sync --locked --no-dev
    startCommand: uv run --no-sync python -m backend.run
    healthCheckPath: / # outside /api, so it needs no sign-in
    autoDeployTrigger: checksPass
    envVars:
      - key: PYTHON_VERSION
        value: 3.12.12
      - key: NODE_VERSION
        value: 26.11.1
      - key: DATABASE_URL
        sync: false
      - key: SUPABASE_URL
        sync: false
      - key: SUPABASE_PUBLISHABLE_KEY
        sync: false
```

`--ignore-scripts` skips the `prepare` script, which installs git hooks Render doesn't need.

- [x] **Step 6: Try the build command** in a fresh clone in the scratchpad folder. Expected: it builds, and the start command then stops with the missing-settings message.
- [x] **Step 7:** `npm run check` passes. Commit "Serve the built frontend and describe the Render service".

### Task 10: Documents, and the check against Supabase

- [x] **Step 1: Documents.** `docs/TECH_STACK.md`: the two modes, Supabase and Render now rather than later, `npm start`, and the new packages. `docs/STATUS.md`: this change, how to set up `.env`, add a person, run `npm start` and run the backend tests on Postgres, how to take a copy of the shared data, and that Supabase pauses free projects after about a week unused (Concern 17). `pyproject.toml`'s description no longer says "one salesperson". Reread `AGENTS.md` for anything now out of date. `README.md` stays as it is, because it's the course's.
- [ ] **Step 2: `npm start` against Supabase (success criterion 3).** Needs the user's setup. Check each of these and write down what happened:
  - the first start sets up the tables and the sample data, and a second start changes nothing. **Done:** 60 organizations, 200 contacts, 150 deals and 600 activities, and every table was identical after the second start;
  - signed out, every page shows the sign-in screen, and `curl` to `/api/deals` gives 401. **Done:** so does a made-up token;
  - signed in, add, edit, move, delete and undo all work, with two people signed in. **To do:** it needs a second user in Supabase, and both to sign in;
  - with the publishable key, Supabase's data API returns no rows from any table, and signing up is refused. **Done:** adding a row and signing in anonymously are refused too;
  - Supabase's security advisor has no errors. It will note that row-level security is on with no policies, which is what we want. **Done:** no errors. Its three warnings aren't about our tables: two are about `rls_auto_enable`, Supabase's own trigger, which refused a call with the publishable key, and one says leaked password protection is off.
- [x] **Step 3: Review** the branch against `docs/REVIEW.md` and fix every Important finding.
- [x] **Step 4: By hand,** in Chrome, in light and dark mode, as the spec's "When a change is done" says.
- [ ] **Step 5: Deploy, only when the user says so.** The user merges and pushes to their fork, checks GitHub Actions is turned on there, and creates the Blueprint in Render, which asks for the three settings. Then repeat Step 2's checks at the `onrender.com` address, and look at the dates from a browser in an American time zone.
- [x] **Step 6:** Follow `docs/IMPROVE.md`, then update this plan and `docs/STATUS.md`.

## Success criteria, and where each is proved

| Criterion in `intent.md` | Proved by |
| --- | --- |
| 1. `npm run check` passes and never touches Supabase | Task 1's test setup, and the end-to-end rule that fails any request leaving localhost |
| 2. Signed out refuses, signed in works as before | Tasks 6 and 7, and every existing test |
| 3. `npm start` runs it the way Render does | Tasks 9 and 10 |
| 4. Teammates' changes appear, and clashing saves are refused | Tasks 4 and 8 |
| 5. Dates follow the browser | Task 2 |

## Left for later

- **Speed on Render.** Dropping a card at the top of a column sends one update for each card in it. In the same region that should be quick. If it isn't, they can be sent together.
- **Who did what.** Nothing records it, as agreed, and it can't be filled in later.
