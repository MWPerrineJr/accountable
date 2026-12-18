# Record Who: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every record says who added it and who last changed it, and every delete says who made it.

**Architecture:** Each record table gets `created_by_id` and `updated_by_id`, and `deletions` gets `deleted_by_id`, all pointing at `people`. A small shared file makes the stamps, so a time is never saved without its person. Each route passes on the signed-in person. Names are looked up when a record is read, so they're always current. One shared component shows the line.

**Tech stack:** FastAPI, SQLAlchemy Core, Alembic, React, TypeScript.

**Spec:** `docs/changes/record-who/intent.md`, and `docs/spec.md` once Task 1 has updated it.

**Status:** Approved on 2026-12-18. Built and reviewed. Only the deploy is left (Task 5, Step 5).

## Global constraints

- The branch is `record-who`, made from `main` once `prepare` was merged.
- No new dependencies.
- The person always comes from `auth.current_person`, never from what was sent.
- A person is shown as their name, or their email if they have none. With no person stored, the name is left out.
- Shared code never imports `crm/`. The layout tests check it.
- Tests first: see each one fail for the right reason.
- Follow `docs/STANDARDS.md`. Colors come only from the tokens. Load the `brand` skill before Task 4.
- Each task ends with the suites it touches passing. Task 5 runs everything.
- The user has approved committing on this branch after each task. Pushing, merging and anything that reaches Supabase still need asking.

## Review focus

Each has a test in the task named.

1. **A database that already has records:** upgrading it keeps every row and link (Task 2).
2. **Deals pushed down by a dropped card:** not marked as changed (Task 3).
3. **Someone removed, or with no name yet:** still shown, by name or email (Task 3).
4. **A browser whose clock is a little behind the server's:** "Last changed just now", not a date and time in the future (Task 4). However far ahead the server is, it says "just now".
5. **Undo after a delete:** the record still shows who last changed it, not who pressed Undo (Task 3).

## Files

| File | What it's for |
| --- | --- |
| `docs/spec.md` | Updated first (Task 1) |
| `backend/tables.py`, `backend/migrations/versions/0006_who.py` (new) | The columns (Task 2) |
| `backend/who.py` (new), `backend/auth.py` | The stamps, the name lookup and `CurrentPerson` (Task 3) |
| `backend/crm/`: `organizations.py`, `contacts.py`, `deals.py`, `activities.py`, `deletions.py`, `schemas.py` | Saving and returning who (Task 3) |
| `frontend/src/components/WhoLine.tsx` (new), `frontend/src/lib/format.ts` | The line (Task 4) |
| `frontend/src/crm/`: `api.ts`, the three record pages, `components/Timeline.tsx`, `pages/RecentlyDeleted.tsx` | Showing it (Task 4) |
| `tests/test_who.py` (new), `e2e/record-pages.spec.ts` | The main tests (Tasks 2 to 4) |
| `docs/STATUS.md` | What's done, and the deploy steps (Task 5) |

---

### Task 1: Update the spec

**Files:** modify `docs/spec.md`.

- [x] **Step 1:** Add **R37. Who added and last changed a record**, with the intent's outcome and "What counts as a change".
- [x] **Step 2:** Update what it touches: R7 (the line), R8 (who logged each entry), R18 (Deleted by), the data model's columns, "How the code is laid out" (`who.py` and `WhoLine`), Record pages and Recently deleted under Screens, and the Testing table. In Indexes, say the new columns have none, because nothing searches by them and a person's row is never deleted.
- [x] **Step 3:** In "Not in Accountable yet", change "a record of who did what" to "a history of every change".

### Task 2: The columns

**Files:** modify `backend/tables.py`. Create `backend/migrations/versions/0006_who.py` and `tests/test_who.py`.

**Produces:** `created_by_id` and `updated_by_id` on every table that uses `bookkeeping_columns()`, and `deletions.deleted_by_id`. Each is an Integer that may be empty, with a foreign key to `people.id`.

- [x] **Step 1: Write the failing test,** `test_upgrading_keeps_every_record_and_link`. Migrate a blank database to `0005`. Add an organization, a contact at it, a deal, an activity and a deletion. Migrate to head: every row is there with the same values, the new columns are empty, and on SQLite `PRAGMA foreign_key_check` returns nothing. Downgrade to `0005`: the rows are still there.
- [x] **Step 2:** Run `uv run pytest tests/test_who.py`. It fails, because the columns don't exist.
- [x] **Step 3:** Write the migration as plain SQL, the same for both databases: `ALTER TABLE <table> ADD COLUMN <column> INTEGER REFERENCES people (id)`, and `DROP COLUMN` to undo it. Don't use Alembic's `add_column` or batch mode. Both were tried on a copy of the sample data: `add_column` can't add a link on SQLite, and batch mode rebuilds the table, which fails with "FOREIGN KEY constraint failed". The plain SQL kept every row.
- [x] **Step 4:** Add the columns to `tables.py`. All backend tests pass, `test_clock.py`'s downgrade to `0001` included.

### Task 3: Save and return who

**Files:** create `backend/who.py`. Modify `backend/auth.py`, the six files in `backend/crm/`, `tests/conftest.py` and the tests that call the changed functions. Test: `tests/test_who.py`.

**Produces:**
- `who.added(person_id: int) -> dict`: `created_at` and `updated_at` (the same moment), `created_by_id` and `updated_by_id`.
- `who.changed(person_id: int) -> dict`: `updated_at` and `updated_by_id`.
- `who.name_of(column) -> ScalarSelect`: the person's name, or their email if it's blank, or nothing.
- `who.who_and_when(conn, table, record_id) -> dict`: both times and both names, for a record's own page. The Organizations, Contacts and Deals lists don't show names, so they don't look them up.
- `auth.CurrentPerson = Annotated[Person, Depends(current_person)]`.
- The functions that create, update, move or delete a record, and `add_stage_change`, take a required `person_id: int`.
- `created_at`, `created_by` and `updated_by` (a name or nothing) on the organization, contact and deal pages' answers. `created_by` on each activity. `deleted_by` on each deletion. The table lists stay as they are.

- [x] **Step 1: Write the failing tests,** as Mia and Sam in shared mode. For each kind of record, Mia adds and Sam changes:
  - `test_adding_names_the_person`: `created_by` and `updated_by` are both "Mia Cole", and `created_at == updated_at`.
  - `test_changing_names_the_second_person`: `created_by` stays "Mia Cole", and `updated_by` is "Sam Ortiz".
  - `test_what_is_sent_cannot_name_someone_else`: `created_by_id` in the body never changes who is stored.
  - `test_moving_stage_names_the_mover`: on the deal and on its stage-change entry, both from the board and from the Edit form.
  - `test_moving_within_a_column_changes_nobody`: neither the moved deal nor the ones it passes.
  - `test_a_delete_names_the_person`, and `test_undo_leaves_who_changed_it_alone`.
  - `test_a_removed_person_keeps_their_name`, and `test_no_name_shows_the_email`.
  - `test_an_old_record_has_no_names`: with the columns empty, the answers have `null` and nothing fails.
- [x] **Step 2:** Run them. They fail.
- [x] **Step 3:** Implement. In `conftest.py`, the record makers save as local mode's made-up user, adding their row if it isn't there.
- [x] **Step 4:** The sample data stays without names. In the shared database it's made before anyone has signed in, and made-up people would appear on the People page.
- [x] **Step 5:** All backend tests pass, the speed tests included.

### Task 4: Show it

**Files:** create `frontend/src/components/WhoLine.tsx` and its test. Modify `lib/format.ts`, `crm/api.ts`, the three record pages, `Timeline.tsx`, `RecentlyDeleted.tsx`, their tests and `e2e/record-pages.spec.ts`.

**Produces:** `WhoLine({ record: { created_at, created_by, updated_at, updated_by } })`, small Muted text at the foot of the Details panel.

- [x] **Step 1: Write the failing tests.**
  - `WhoLine`, with the clock stopped: both halves as in the intent; only "Added" when the two times are equal; "Added 3 Dec 2026 · Last changed yesterday" with no names; "just now" when the time is ahead of the browser's.
  - Each record page shows the line.
  - A timeline entry shows "Call · Sam Ortiz", and "Call" alone with no name.
  - Recently deleted shows "Deleted by", and "–" with no name.
- [x] **Step 2:** Run them. They fail.
- [x] **Step 3:** Implement. Take "Created" off the deal page's details, because the line now says it.
- [x] **Step 4:** One browser test: add an organization, see "Added" with the person, edit it, and see "Last changed just now".
- [x] **Step 5:** Look at the four changed pages in light and dark mode, at 1280 and 1024 px, with a long name.

### Task 5: Check and finish

- [x] **Step 1:** `npm run check` passes.
- [x] **Step 2:** The backend tests pass on Postgres 17 (`docs/STATUS.md` has the commands). It needs Docker.
- [x] **Step 3:** Review the branch against `docs/REVIEW.md`, and fix what's found.
- [x] **Step 4:** Update `docs/STATUS.md`: this change, its to-do line and the `prepare` section, which still says "not merged yet". Then follow `docs/IMPROVE.md`.
- [ ] **Step 5: Deploy, with the user's approval.** The user takes a copy of the shared data first, because the version before this one can't start once the database has changed. Then merge, push and watch Render start. Check that an old record shows its dates without names, and that editing it names the person.
