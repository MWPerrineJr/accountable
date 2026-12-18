# Managers Add People: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A manager adds, edits, resets and removes sales reps' sign-ins from a People page in Accountable.

**Architecture:** A `people` table holds each person's role and whether they must choose a password. The token check that guards every `/api` route also looks the person up, so a removal, a reset or a new role counts on their next request. Every change to people, and every change of password, is refused without the password of the person making it. The server creates and removes the sign-ins themselves through Supabase's Auth API, with a secret key only it holds. Local mode has a stand-in that does nothing.

**Tech stack:** FastAPI, SQLAlchemy Core, Alembic, `urllib` from the standard library, React, TanStack Query, React Hook Form.

**Spec:** `docs/changes/manager-controls/intent.md`, and `docs/spec.md` once Task 1 has updated it.

**Status:** All nine tasks are done. The change is merged into `main` and deployed on Render. `docs/STATUS.md` has the details.

## Global constraints

- The branch is `manager-controls`, made from `main` once `multi-user` was merged.
- No new dependencies.
- `npm run dev`, the tests and CI never touch Supabase.
- The secret key starts with `sb_secret_`. It goes to Supabase in the `apikey` header only: Supabase refuses it in `Authorization: Bearer`.
- Being signed in is never enough to change people or a password. The server checks the person's own password with Supabase each time.
- A typed password is never stored, logged, or repeated in an answer.
- Roles are `manager` and `rep`, shown as "Manager" and "Sales rep".
- A chosen password has at least 8 characters, and at most 72 bytes (Task 9, Step 0). A temporary one looks like `Kf7m-Qz3p-Wn8x`.
- Routes read and write through `db.Conn`, like the others. The person's password is checked **before** that, in a dependency, so a slow answer doesn't hold up other people's saves. Where Supabase is then asked to change something, it's called **last** in the route, so if it fails the database change is undone. Adding someone is the one exception: the row needs the id Supabase gives, so the route checks everything it can, calls `create`, then inserts the row. `signed_out_at` is also set after Supabase has answered, never before: a laptop that renews its sign-in while a reset is running would otherwise get a token that looks later than the reset.
- Follow `docs/STANDARDS.md`. Colors come only from the tokens. Load the `brand` skill before any UI work.
- Each task ends with `npm run check:quick` passing and a commit. The user has approved committing on this branch. Pushing, merging and anything that reaches Supabase still need asking.

## Review focus

Each has a test in the task named.

1. **A stolen laptop that's still signed in:** no route changes a person or a password without the right password, and guessing signs it out (Tasks 5 and 6). After a reset its open page is refused at once, and never offered the "choose a password" screen (Task 3).
2. **Two requests arriving together on someone's first visit:** one row, and no error (Task 3).
3. **An email with capitals or spaces, or one that already has a sign-in:** tidied, or refused under the Email field (Task 5).
4. **Supabase not answering halfway through an add, a reset or a removal:** nothing is saved, and the message says to try again (Task 5).
5. **Two managers removing each other at the same moment:** one is refused (Task 5).

## Files

| File | What it's for |
| --- | --- |
| `docs/spec.md` | Updated first (Task 1) |
| `backend/settings.py`, `render.yaml`, `.env.example` | Two new settings (Task 2) |
| `backend/tables.py`, `backend/migrations/versions/0005_people.py` (new) | The `people` table (Task 3) |
| `backend/auth.py` | The token check, then who the person is and what they may do (Task 3) |
| `backend/sign_ins.py` (new) | The only file that calls Supabase's Auth API, and local mode's stand-in (Task 4) |
| `backend/people.py` (new), `backend/schemas.py`, `backend/main.py` | The routes (Tasks 5 and 6) |
| `frontend/src/api.ts`, `lib/me.ts` (new), `components/MeGate.tsx` (new), `pages/ChoosePassword.tsx` (new) | Who's signed in, and choosing a password (Task 7) |
| `frontend/src/pages/People.tsx` (new), `forms/PersonForm.tsx` (new), `components/TemporaryPassword.tsx` (new), `components/TopBar.tsx` | The page (Task 8) |
| `docs/STATUS.md`, `docs/TECH_STACK.md` | Setup and what's done (Task 9) |

---

### Task 1: Update the spec

**Files:** modify `docs/spec.md`.

- [x] **Step 1:** Add these requirements, with the messages exactly as here:
  - **R33. Roles.** Everyone is a manager or a sales rep. Only managers can see or change people, and the server refuses anyone else with a 403. Everything else is open to both.
  - **R34. People page.** The table, Add, Edit, Reset password, Remove and Change password, as in the intent. A temporary password is shown once, with a Copy button. A manager can't remove themselves or change their own role.
  - **R35. Choosing a password.** After being added or reset, a person sees only the "Choose your password" screen until they've chosen one. Every other `/api` route but `GET /me` refuses them with a 403.
  - **R36. A lost or stolen laptop.** The four rules in the intent, with the messages in Tasks 5 and 6.
- [x] **Step 2:** Change what these say today: Concern 16 (people are added in Accountable, and a removal is immediate), Concern 18 (side labels show from 1440 px, not 1280), R26 (the sentence about adding people in Supabase), R28 (the server also holds the secret key), "Not in Accountable yet" (roles go, deal owners stay out), the settings list, the architecture diagram, the data model, the API table and Screens.
- [x] **Step 3:** Add a concern: **MANAGER_EMAIL only counts while there's no manager.** After that, roles change on the People page only. It's also the way back in if the shared data is ever emptied.
- [x] **Step 4:** Commit "Describe roles and the People page in the spec".

### Task 2: The two settings

**Files:** modify `backend/settings.py`, `render.yaml`, `.env.example`, `tests/test_settings.py`, `tests/test_auth.py` (its `shared_client` fixture).

**Produces:** `SharedSettings.secret_key: str` (with `field(repr=False)`) and `SharedSettings.manager_email: str` (trimmed, lower case). `SHARED_NAMES` gains `SUPABASE_SECRET_KEY` and `MANAGER_EMAIL`.

- [x] **Step 1: Write the failing tests.**
  - `test_shared_mode_names_every_missing_setting` expects the two new names too.
  - `test_the_secret_key_must_be_one`: `sb_publishable_x` in `SUPABASE_SECRET_KEY` raises `SettingsError` matching `sb_secret_`, and the message doesn't contain the value.
  - `test_settings_never_show_the_secret_key`: `"sb_secret_made-up" not in repr(settings.shared())`.
  - `test_the_managers_email_is_tidied`: `" Dana@Example.com "` gives `"dana@example.com"`.
  - `test_config_for_shared_mode_is_only_what_the_browser_may_have` already pins `/config.json` to three fields. Leave it unchanged: it proves the key isn't sent.
- [x] **Step 2:** Run `uv run pytest tests/test_settings.py tests/test_auth.py`. The new tests fail.
- [x] **Step 3:** Implement. Both settings are required, so a forgotten one stops the app like the others.
- [x] **Step 4:** In `render.yaml`, add both with `sync: false`. In `.env.example`, add both with where to find them (Project Settings, API Keys, Secret keys).
- [x] **Step 5:** The tests pass. Commit "Add the secret key and manager settings".

### Task 3: Who the signed-in person is

**Files:** modify `backend/tables.py`, `backend/auth.py`, `backend/main.py`, `tests/test_auth.py`. Create `backend/migrations/versions/0005_people.py` and `tests/test_roles.py`.

**Produces:**
- Table `people`: `id`, `auth_id` (String(64), unique), `name` (String(200), default `""`), `email` (String(200)), `role` (String(20)), `must_change_password` (Boolean), `wrong_passwords` (Integer, default 0), `signed_out_at`, `removed_at` (DateTime, may be empty), `kept_session` (String(64), may be empty), `created_at`, `updated_at`.
- `auth.Person`, a frozen dataclass that replaces `User`: `id: int`, `auth_id: str`, `name: str`, `email: str` (the token's), `role: str`, `must_change_password: bool`, `session_id: str`, and `token: str` with `field(repr=False)`.
- `auth.signed_in_person(authorization) -> Person`: a 401 or the person. `auth.current_person(...) -> Person`: the same, and a 403 "Choose your own password first." if they must. `auth.manager(...) -> Person`: the same, and a 403 "Only a manager can do this." for a rep.
- `auth.LOCAL_AUTH_ID = "local"` and `auth.LOCAL_EMAIL = "you@localhost"`.

- [x] **Step 1: Write the failing tests** in `tests/test_roles.py`, using `test_auth.py`'s `shared_client`, `token` and `bearer` (move them to `conftest.py`). `MANAGER_EMAIL` is `dana@example.com`.
  - `test_someone_new_becomes_a_rep`: after one request from `ann@example.com`, the table has one row with role `rep` and `must_change_password` false.
  - `test_the_named_email_becomes_the_first_manager`: Dana's row is `manager`, also when her row was already there as a `rep`.
  - `test_the_named_email_changes_nothing_once_there_is_a_manager`: with another manager there, Dana stays `rep`.
  - `test_a_removed_person_is_refused`: with `removed_at` set, a good token gets a 401, and no second row is added.
  - `test_a_token_from_before_a_reset_is_refused`: with `signed_out_at` set to now, a token with `iat` 60 seconds ago gets a 401 on every route, `/api/me` included. One with `iat` 5 seconds later is let in.
  - `test_the_kept_session_stays_signed_in`: an earlier token whose `session_id` is the row's `kept_session` is let in, and one from another session isn't.
  - `test_first_requests_together_make_one_row`: four requests through a `ThreadPoolExecutor` all answer 200, and there's one row.
  - `test_the_made_up_user_is_a_manager`: in local mode.
  - `test_reading_does_not_count` in `test_changes.py` still passes unchanged: adding the row must not call `record_change`.
- [x] **Step 2:** Run them. They fail.
- [x] **Step 3:** Write the migration. It also turns on row-level security for `people`, following `0004`, with its own `SECURED_TABLES`.
- [x] **Step 4:** Implement in `auth.py`. Look the person up by the token's `sub`. If there's no row, insert one in a transaction of its own, and on `IntegrityError` read again, because another request got there first. Refuse a token whose `iat` is before `signed_out_at` (both in UTC), or missing, unless its `session_id` is `kept_session`. An empty `kept_session` or a token with no `session_id` never counts as a match. In local mode the same path runs with `LOCAL_AUTH_ID` and `LOCAL_EMAIL`, with `LOCAL_EMAIL` as the manager's email. Local mode has no token, so it skips the `signed_out_at` check.
- [x] **Step 5:** In `main.py`, the `/api` router depends on `signed_in_person`, so no route can be open by mistake. Give every feature router but the one in Task 6 `current_person` as well, and the catch-all and `/health` too.
- [x] **Step 6:** All backend tests pass. The Postgres run (`docs/STATUS.md` has the commands) needs Docker: if it isn't running, say so, and Task 9 does it. Commit "Give everyone a role".

### Task 4: Talking to Supabase

**Files:** create `backend/sign_ins.py` and `tests/test_sign_ins.py`.

**Produces:**

```python
class SignInError(Exception):      # .field: str | None, and the message to show
class SignIns(Protocol):
    def create(self, email: str, password: str) -> str: ...            # the new auth_id
    def set_password(self, auth_id: str, password: str) -> None: ...
    def delete(self, auth_id: str) -> None: ...
    def check_password(self, auth_id: str, email: str, password: str) -> bool: ...
    def choose_password(self, token: str, current: str, password: str) -> None: ...
    def sign_out_everywhere(self, token: str) -> None: ...
def client() -> SignIns            # Supabase's in shared mode, the stand-in in local mode
def temporary_password() -> str
```

| Method | Request to `{supabase_url}/auth/v1` | Key |
| --- | --- | --- |
| `create` | `POST /admin/users` with `email`, `password`, `email_confirm: true` | secret |
| `set_password` | `PUT /admin/users/{auth_id}` with `password` | secret |
| `delete` | `DELETE /admin/users/{auth_id}`; a 404 with `user_not_found` counts as done (Task 9, Step 0) | secret |
| `check_password` | `POST /token?grant_type=password` with `email`, `password`. True only if the answer's `user.id` is `auth_id`; `invalid_credentials` is False. Then `POST /logout?scope=local` with the new token, so no extra sign-in is left behind; a failure there is ignored | publishable |
| `choose_password` | `PUT /user` with `current_password`, `password`, and the person's own token as `Authorization: Bearer` | publishable |
| `sign_out_everywhere` | `POST /logout?scope=global` with the person's own token | publishable |

`choose_password` uses the person's own token on purpose: Supabase then refuses the password they already have, keeps this browser signed in, and signs out their others.

- [x] **Step 1: Write the failing tests** against a small `http.server` on this computer that records what it's sent:
  - each method sends the method, path, body and headers in the table, and the secret key is never in `Authorization`;
  - `email_exists` gives field `email` and "Someone with this email already has a sign-in. If they're not listed here, they will be once they sign in.";
  - `weak_password` gives field `password` and "Choose a longer or less common password.";
  - `same_password` gives field `password` and "Choose a different password from the one you have now.";
  - no answer, a 500 and an answer that isn't JSON each give no field and "Couldn't reach the sign-in service. Try again in a moment.";
  - no error's message contains the key or the password;
  - 200 temporary passwords match `^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){2}$`, all differ, each has a capital, a small letter and a digit, and none has `0`, `O`, `1`, `l` or `I`;
  - `check_password` is False for a wrong password and for another person's `user.id`, and raises `SignInError` when Supabase doesn't answer, so a fault never counts as a wrong guess;
  - in local mode, `client()` makes no request, `create` gives a new id each time, and `check_password` takes anything but `wrong`, so the tests can show a refusal.
- [x] **Step 2:** Run them. They fail.
- [x] **Step 3:** Implement with `urllib.request`, a 5 second timeout and `secrets.choice`. Supabase's error code is in the answer's `error_code`.
- [x] **Step 4:** They pass. Commit "Create and remove sign-ins through Supabase".

### Task 5: Managing people

**Files:** create `backend/people.py` and `tests/test_people.py`. Modify `backend/schemas.py` and `backend/main.py`. Also widen `people.email` to String(320), the longest an email can be, in `backend/tables.py` and migration `0005`, which no shared database has run yet. A longer one in an add gets "Enter an email address."

**Consumes:** `auth.manager`, `sign_ins.client()`, `sign_ins.temporary_password()`, `SignInError`.

**Produces:** `people.confirmed_manager(...) -> Person`, a dependency on `auth.manager` that also checks `your_password` from the body. `GET /people` depends on `auth.manager`, and every other route here on `confirmed_manager`.

`people.confirm_password(person: Person, password: str, field: str) -> None` does the checking, and Task 6 uses it too:
- right: `wrong_passwords` goes back to 0;
- wrong: `wrong_passwords` goes up by one, and a 422 says "Wrong password." under `field`;
- the fifth wrong one in a row (`MAX_WRONG_PASSWORDS = 5`): sets `signed_out_at`, clears `kept_session`, sets the count to 0, calls `sign_out_everywhere`, and answers 401.

It saves in a transaction of its own, because the request's is undone when it's refused. Also:
- a missing or blank password is a 422 "Required." under `field`. It isn't a guess, so it isn't counted or sent to Supabase;
- the count goes up in a single `UPDATE`, so guesses sent together are all counted;
- a right password is still refused with a 401 if the person was signed out while it was being checked;
- `signed_out_at` is saved before `sign_out_everywhere` is called, so guessing stops at once, and again after it answers, so a sign-in renewed meanwhile is refused too. If the call fails, the answer is still the 401.

`your_password` travels in the same flat body as the other fields. FastAPI nests the fields under their parameter names when a dependency and a route each declare a body, so the dependency reads it from the request itself. List `confirmed_manager` before `conn` in each route, because FastAPI runs dependencies in that order and the password check must come before `db.Conn` locks anything.

| Route | Body | Answer |
| --- | --- | --- |
| `GET /people` | | `PersonRow[]`, by name then email: `id`, `name`, `email`, `role`, `must_change_password`. Removed people are left out |
| `POST /people` | `your_password`, `name` (1 to 200), `email`, `role` | 201, `{person: PersonRow, temporary_password: str}` |
| `PATCH /people/{id}` | `your_password`, `name?`, `role?` | `PersonRow` |
| `POST /people/{id}/reset` | `your_password` | `{person: PersonRow, temporary_password: str}` |
| `POST /people/{id}/remove` | `your_password` | 204. Not a `DELETE`, because that can't reliably carry a body |

- [x] **Step 1: Write the failing tests,** with a fake `SignIns` that records calls and can be told to fail:
  - a rep gets a 403 "Only a manager can do this." from all five routes, even with the right password;
  - each of the four changes, sent by a signed-in manager with `your_password` missing, blank or wrong, gives a 422 under `your_password`, changes nothing and never reaches `create`, `set_password` or `delete`;
  - four wrong and one right leaves the manager signed in with the count at 0. Five wrong gives a 401, the next request with the same token is refused, and `sign_out_everywhere` was called;
  - Supabase not answering the check gives a 503 and doesn't count as a wrong password;
  - adding saves the row with `must_change_password` true and the fake's `auth_id`, and the password in the answer is the one the fake was given;
  - `" Sam@Example.com "` is saved as `sam@example.com`, and `"sam"` gives a 422 "Enter an email address." under `email`;
  - a repeated email gives a 422 under `email` with Task 4's message;
  - both answers with a password carry `Cache-Control: no-store`, and nothing logged (`caplog`) contains it;
  - a manager who must still choose a password gets the 403 "Choose your own password first." from `GET /people`;
  - a token issued while the fake's `set_password` is still running is refused once the reset is done. The same goes for `sign_out_everywhere`;
  - a reset sets `must_change_password` and `signed_out_at`, and clears `kept_session`. Resetting yourself gives a 409 "Use Change password for your own.", because the sign-out would take the temporary password off the screen;
  - a removal sets `removed_at`, and the person is gone from the list and refused on their next request;
  - removing yourself, or changing your own role, gives a 409 "You can't remove yourself or change your own role. Another manager can.", and changing your own name works;
  - taking away the last manager gives a 409 "Accountable needs at least one manager.". Test it by calling the function directly, as a manager who has just been removed by someone else;
  - an id that's missing or removed gives a 404 "Person not found";
  - with the fake failing, an add, a reset and a removal each give a 503 and leave the table as it was.
- [x] **Step 2:** Run them. They fail.
- [x] **Step 3:** Implement. `db.Conn` has already locked the row in `changes`, so a count of managers made inside the route can't be out of date. Turn a `SignInError` with a field into `FieldErrors`, and one without into a 503.
- [x] **Step 4:** They pass. The Postgres run is as in Task 3. Commit "Let managers add, edit, reset and remove people".

### Task 6: Choosing a password

**Files:** modify `backend/people.py`, `backend/schemas.py`, `backend/main.py`, `backend/auth.py`, `tests/test_people.py`, `tests/test_roles.py`, `docs/spec.md`.

**Produces:** a second router, `people.own_router`, open to someone who must still choose: `GET /me` → `PersonRow`, and `POST /me/password` with `{current_password, password}` → 204. It serves both the first choice and Change password. A dependency calls `confirm_password(person, current_password, "current_password")` before `db.Conn`, as in Task 5. The route then sets `must_change_password` to false and `kept_session` to this session, calls `choose_password`, and sets `signed_out_at` once that has answered.

- [x] **Step 1: Write the failing tests:**
  - someone who must choose gets a 403 "Choose your own password first." from every route in `api_routes()` but these two;
  - after `POST /me/password` the flag is off, `/api/deals` answers with the same token, and the fake was given the person's own token;
  - a token from another of their sessions is refused straight afterwards;
  - a missing or wrong `current_password` gives a 422 under it and changes nothing, and a wrong one counts towards the five;
  - 7 characters gives a 422 "Use at least 8 characters." under `password`;
  - `same_password` gives its message under `password`, and the flag stays on;
  - it works the same for someone who doesn't have to choose.
- [x] **Step 2:** Run them, implement, and run them again until they pass. A new password of only spaces gets "Use at least 8 characters." too, because a blank one could never be confirmed later.
- [x] **Step 3:** Commit "Have new people choose their own password".
- [x] **Step 4: A renewed sign-in is still an old one.** A laptop that renews its sign-in gets a token with a new `iat`. Supabase's tokens may also say when the person signed in: `amr`, a list like `[{"method": "password", "timestamp": 1640991600}]`. In `auth._was_signed_out`, compare the earliest of `iat` and those timestamps with `signed_out_at`. The claim is optional, so without it, or with anything unexpected in it, `iat` alone decides as before. Failing tests first, in `tests/test_roles.py`: a token with `iat` after the sign-out and an `amr` time before it is refused; one with both after is let in; the kept session is let in either way; a missing, empty or malformed `amr` leaves today's answer and never gives a 500. Change the spec's sentences about it to match.
- [x] **Step 5:** Commit "Refuse a renewed sign-in from before a reset".
- [x] **Step 6: Check again once the request has its turn.** The password is checked before `db.Conn`, so a person can be removed, reset or made a rep between that check and their save. Inside `db.Conn`, before anything is changed, reread the row of the person making the request: a 401 if they've been removed or `signed_out_at` has changed, and, on the four people routes, the 403 "Only a manager can do this." if they're no longer a manager. `POST /me/password` does it too: otherwise a reset could be undone by a change of password that was already under way. Failing tests first: of two managers removing each other, the second is refused even when a third manager is left; a manager who is reset or made a rep after their password was checked changes nothing; a person reset after their password was checked keeps `must_change_password`, and Supabase isn't asked. The last-manager rule keeps its own test.
- [x] **Step 7: Small leftovers from Task 5's review,** each with a test: a removal sets `signed_out_at` and clears `kept_session`; deeply nested JSON sent to reset or remove gets a 422, not a 500; a name with a NUL character gets a plain message, "Use letters, numbers and symbols only.", not a pattern.
- [x] **Step 8:** Commit "Check who's asking again before changing people".

### Task 7: The "Choose your password" screen

**Files:** create `frontend/src/lib/me.ts`, `components/MeGate.tsx`, `pages/ChoosePassword.tsx` and a test for each component. Modify `api.ts`, `App.tsx`, `test/render.tsx`.

**Produces:**
- In `api.ts`: `type Role = 'manager' | 'rep'`, `type Person = { id; name; email; role: Role; must_change_password: boolean }`, and `api.me`, `api.choosePassword(currentPassword, password)`, `api.people`, `api.addPerson`, `api.updatePerson`, `api.resetPerson`, `api.removePerson`.
- In `lib/me.ts`: `MeContext` and `useMe(): Person`.
- `<MeGate>`, inside `AuthGate` and around the router. It reads `['me']`, so a new role arrives with the other live updates.
- `renderWithProviders` takes `me?: Person`, a manager by default.

- [x] **Step 1: Write the failing tests:**
  - someone who must choose sees the heading "Choose your password" and no navigation, and afterwards the page they asked for;
  - two passwords that differ say "The passwords don't match." and send nothing;
  - a message from the server shows under the field, and what was typed stays;
  - if `/me` can't be read, the panel says "Couldn't reach Accountable. Check your connection." with "Try again", which works;
  - once `/me` has been read, a later failure leaves the page as it is.
- [x] **Step 2:** Run `npm run test:frontend`. They fail.
- [x] **Step 3:** Implement with `SignInPanel`, `SignInMessage` and `Field`. First "Temporary password" (`autoComplete="current-password"`), then two boxes for the new one (`autoComplete="new-password"`). Put the three fields in `forms/PasswordFields.tsx`, because Task 8 uses them too. Add the line "At least 8 characters.", a "Save password" button and a Sign out link.
- [x] **Step 4:** They pass, and so does `npm run test:e2e`, because `MeGate` now sits in front of every page. Commit "Add the Choose your password screen".

### Task 8: The People page

**Files:** create `frontend/src/pages/People.tsx`, `forms/PersonForm.tsx`, `components/TemporaryPassword.tsx`, a test for each, and `e2e/people.spec.ts`. Modify `App.tsx`, `components/TopBar.tsx`, `TopBar.test.tsx`, `e2e/layout.spec.ts`.

- [x] **Step 1: Write the failing unit tests:**
  - a manager sees a People link in the top bar, and a rep doesn't;
  - a rep who opens `/people` sees "Only managers can see this page." and nothing is asked of `/api/people`;
  - the table shows Name, Email and Role, "You" beside your own name, the email where there's no name yet, and "Hasn't signed in yet" while `must_change_password` is true;
  - your own row has no Remove, and in Edit your role can't be changed;
  - after an add, the dialog shows the password, "Pass this on to Sam Ortiz. It won't be shown again.", and Copy. Escape and a click outside don't close it; only Done does;
  - if the browser refuses the clipboard, the password is selected and the message says "Press Ctrl or Cmd and C to copy.";
  - Reset and Remove ask first. Remove says "Sam Ortiz won't be able to sign in. The records they worked on stay."
  - Add, Edit, Reset and Remove each have a "Your password" field with "To make sure it's you." under it. It's empty every time one opens, "Wrong password." shows under it, and the other fields keep what was typed;
  - your own row has Change password in place of Reset. It asks for the current password and the new one twice, then says "Password changed. Your other devices are signed out."
- [x] **Step 2:** Run them. They fail.
- [x] **Step 3:** Implement, following `Contacts.tsx`, `FormDialog` and `DeleteDialog`. The People link sits with Recently deleted and Sign out, with lucide's `Users` icon.
- [x] **Step 4:** Four labels don't fit beside the menu at 1280 px, so the side labels now show from 1440 px, for everyone. Below that they're icons with tooltips, as they are today below 1280. In `e2e/layout.spec.ts`, add 1440 to `WIDTHS`, set `labelled = width >= 1440`, and add `/people` to `pages()`. The menu must be within 2 px of the centre at all three widths.
- [x] **Step 5: Write `e2e/people.spec.ts`** (local mode): add a person, see the password, close, and find them in the table; edit their role; try a reset with the password `wrong` and see it refused; remove them; change the made-up user's own password. It cleans up after itself, because the suite shares one database.
- [x] **Step 6:** Check the page, the dialogs and the new screen in light and dark mode. `npm run check` passes. Commit "Add the People page".

### Task 9: Documents, the real Supabase, and deploying

Supabase's own Auth server (v2.197.0) was tried on this computer in throwaway containers, so these are known:
- a renewed token keeps the first sign-in's time in `amr`, while its `iat` moves on;
- an admin password reset ends every session the person has, and so does `logout?scope=global`;
- with "Require current password" on, `PUT /user` without it is refused (`current_password_required`), and so is a wrong one (`current_password_invalid`);
- a password over 72 bytes is refused with `validation_failed`;
- deleting or resetting someone already gone is a 404 with `user_not_found`;
- **a browser's token alone can add an authenticator app** (`POST /factors`, then challenge and verify), which signs out the person's other sessions. From then on `PUT /user` from an ordinary sign-in is refused with `insufficient_aal`. With the setting off, adding one is refused (`mfa_totp_enroll_not_enabled`), but one already there keeps blocking;
- **a recovery link sets a new password without the current one.** Supabase's built-in email goes only to members of the project's Supabase organization, so a sales rep can't be sent one, but the owner can. Accountable can't prevent it.

- [x] **Step 0: Leftovers from the reviews,** each with a failing test first, in a commit of their own, "Close the reviews' leftovers":
  - a chosen password over 72 bytes in UTF-8 gets "Use at most 72 characters." under `password`, before Supabase is asked, and the spec says so;
  - `choose_password` turns `current_password_invalid` into field `current_password`, "Wrong password.";
  - `delete` counts a 404 as done only with `user_not_found`;
  - an `iat` that isn't a number is a 401, not a 500, and the `amr` test also covers the old time coming first in the list;
  - a `MANAGER_EMAIL` that isn't an email address stops the app at the start, like the other settings, and the message doesn't repeat it;
  - a `SUPABASE_URL` that doesn't start with `https://` does too, because the secret key is sent there;
  - the header of `.env.example` says the secret key is as sensitive as the database password;
  - `FormDialog` reports a save from `useLayoutEffect`, not `useEffect`, so Back is blocked before the press of Save has finished. The test sends Back in the same task as the press;
  - the spec's list of what loses a temporary password adds being made a sales rep in the middle of a save and then leaving the page;
  - the tests for choosing your own password move out of `tests/test_people.py` into `tests/test_own_password.py`, with the shared fixtures in `conftest.py`.

- [x] **Step 1:** Update `docs/STATUS.md` ("Set it up", "Add a person", "Put it on Render", what's done) and `docs/TECH_STACK.md`. Add a short "If a laptop is lost" section: a manager resets that person at once; a manager who loses their own uses Change password from another device, or asks another manager. Say that Supabase's "Require current password when changing password" and "Secure email change" must be on, and why. The lost-laptop section also says: sign out of the mailbox and the Supabase dashboard from another device, because a recovery email or the dashboard is a way round Accountable; turn on two-step verification for both; don't save the Accountable password in a laptop's browser; and look at recovery links again before adding an email service (SMTP) to Supabase. Add a short "If something goes wrong" list: the answer to a change of password was lost (the new one may already work); an add that failed halfway leaves a sign-in to delete in Supabase's dashboard; a temporary password that was missed (reset again). In R36, say what a recovery link can do.
- [x] **Step 2: By hand against Supabase,** with `npm start` and the user's go-ahead, because it adds and removes a real sign-in. **The first `npm start` adds the `people` table to the shared data, and the older version on Render can't start again after that.** So tell the user first, take a copy of the data, and do Steps 2 to 4 in one sitting:
  - add a test rep, sign in as them in a private window, and choose a password; using the temporary one again is refused;
  - reset them with their page open: the page goes to the sign-in screen within 5 seconds, and the old sign-in can't be renewed;
  - check that a real token carries `amr`, and that a recovery email for the test rep is refused;
  - the stolen laptop: signed in as the rep, call Supabase's `PUT /auth/v1/user` directly with the browser's token and a new password but no current one. It must be refused. With the same token, call `POST /auth/v1/factors` to add an authenticator app (`{"factor_type": "totp"}`). It must be refused too, with `mfa_totp_enroll_not_enabled`. Then sign in as a manager and try a reset with a wrong password five times: signed out, and the browser's old refresh token no longer works;
  - remove them: their page signs out, and they can't sign in;
  - search everything the browser received for `sb_secret_`: nothing.

  Done on 2026-12-17 and 18. Adding an authenticator app worked at first, because the project's setting was still on. With it off, it's refused with `mfa_totp_enroll_not_enabled`. Two parts were checked less directly. The search for the secret key covered the built files the browser is sent. The test rep's page wasn't seen signing out at the removal: their sign-in was gone from Supabase, and a page had been refused after a reset.
- [x] **Step 3:** Run the backend tests on Postgres again. Then review the branch against `docs/REVIEW.md`, fix what it finds, then follow `docs/IMPROVE.md`. What the review found, now fixed:
  - An authenticator app added at Supabase blocks every change of password (above). Setup turns the setting off, and `insufficient_aal` gets its own message.
  - `docs/STATUS.md` has a way back in for the only manager, and a test covers the whole path.
  - Resetting someone whose sign-in is gone (`user_not_found`) says to remove them and add them again. For a removal it still counts as done.
  - The guide in `docs/STATUS.md` is in an order that's safe to follow, and names each dashboard's pages as they are today.
- [x] **Step 4: Deploy, only when the user says so.** **Before** merging, add `SUPABASE_SECRET_KEY` and `MANAGER_EMAIL` by hand in Render, under Environment, and choose "Save only". Render asks for `sync: false` settings only when a service is first made, so it won't ask for these. Without them the new version won't start.

## Success criteria and where they're met

| Criterion | Tasks |
| --- | --- |
| 1. A rep added without opening Supabase | 5, 6, 7, 8, checked in 9 |
| 2. Reps are refused | 3, 5, 8 |
| 3. A removal is immediate | 3, 5, checked in 9 |
| 4. A reset ends the old password and open pages | 3, 5, checked in 9 |
| 5. Always a manager | 3, 5 |
| 6. The secret key stays on the server | 2, 4, checked in 9 |
| 7. A signed-in laptop isn't enough | 4, 5, 6, checked in 9 |
| 8. The checks never touch Supabase | 3, 4 |
