# Plan: building the Accountable MVP

This plan builds what `docs/spec.md` describes, to meet the success criteria in `docs/intent.md`. Requirements are referred to by their numbers in the spec (R1–R24), and success criteria by theirs in the intent (SC1–SC11). Where this plan and the spec differ, the spec wins.

Nothing exists yet besides the docs, so every file below is new except `docs/STATUS.md`.

**Keep it simple.** One file per feature, not one per layer. No wrapper, helper or abstraction until a second piece of code needs it. A file is split only when it grows past about 400 lines. Validation lives in one place, the backend.

## Files that change

### Repo root

| File | What it holds |
| --- | --- |
| `package.json`, `package-lock.json` | npm workspace with `frontend/`. Scripts: `dev`, `seed`, `test`, plus `test:backend`, `test:frontend` and `test:e2e`, which `test` runs in that order and stops at the first failure. Dev dependencies: `concurrently`, `@playwright/test` |
| `pyproject.toml`, `uv.lock` | The backend's dependencies (FastAPI, Uvicorn, SQLAlchemy, Alembic, Pydantic, Faker) and dev dependencies (pytest, httpx, ruff), with ruff and pytest settings |
| `docs/STATUS.md` | How to install and run the app, and what's done |

### Backend, `backend/` (13 files, plus Alembic's 4)

| File | What it holds |
| --- | --- |
| `__init__.py` | Empty, so `python -m backend.seed` works |
| `db.py` | The database path from `ACCOUNTABLE_DB_PATH` (default `data/accountable.db`), the engine with foreign keys on, a connection per request, `today()` in local time, and `live(table)`, which leaves out soft-deleted rows |
| `tables.py` | The five tables and their indexes, in SQLAlchemy Core |
| `stages.py` | Stage order, default probabilities, which stages are open, and the furthest-stage rule, as plain functions |
| `schemas.py` | Pydantic models for every request and response |
| `main.py` | The FastAPI app. On start: run migrations, fill a new database with sample data, purge old deletes (R19). Includes each feature's router under `/api`, plus `GET /api/health` |
| `organizations.py`, `contacts.py`, `deals.py`, `activities.py` | One file per feature: its routes, and plain functions for its rules that take a connection. `deals.py` holds R3's rules and the move (stage, place, renumbering, stage-change entry) in one transaction |
| `deletions.py` | Delete preview, delete, the blocked organization delete, restore (with the parent check from Concern 5) and purge |
| `reports.py` | `/dashboard` (R14) and `/funnel` (R15), worked out in SQL |
| `seed.py` | `python -m backend.seed`: asks for `yes` (or takes `--yes`), empties the database and fills it. `--size sample` (default, R22) or `--size year` (R23's year's worth), with a fixed Faker seed and dates relative to today |
| `alembic.ini`, `migrations/env.py`, `migrations/script.py.mako`, `migrations/versions/0001_initial.py` | Alembic in batch mode for SQLite, mostly generated. The first migration creates every table |

Rule functions take `today` as an argument, and the routes pass `db.today()`. Tests pass a fixed date instead, with no patching.

### Backend tests, `tests/`

`conftest.py` (a fresh database file per test, a fixed `today` of 9 December 2026, a short function to make each kind of record, and FastAPI's test client) and the 9 test files listed under [Proof](#proof).

### Frontend, `frontend/` (about 40 files, plus shadcn/ui's)

| File | What it holds |
| --- | --- |
| `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `components.json` | Vite with React and TypeScript, Tailwind through `@tailwindcss/vite`, the `/api` proxy to the port in `ACCOUNTABLE_API_PORT` (8000 by default), Vitest settings, and shadcn/ui's config |
| `src/main.tsx`, `src/App.tsx` | The router, TanStack Query's client and Sonner's toaster |
| `src/styles/index.css` | Tailwind, the brand tokens from the spec's Colors table, and the three `@fontsource` fonts |
| `src/api.ts` | The `fetch` wrapper (422 responses become field errors, other failures one message), a typed function per endpoint, and the three mutations that update the screen before the save: move a deal, mark a follow-up done, and Undo |
| `src/lib/money.ts`, `periods.ts`, `stages.ts`, `pipeline.ts` | Money formatting; funnel periods; stage labels and colors; board and column totals and moving a deal within a list |
| `src/components/TopBar.tsx`, `PageHeader.tsx`, `DataTable.tsx`, `Badges.tsx`, `EmptyState.tsx`, `RecordCombobox.tsx`, `DeleteDialog.tsx`, `Timeline.tsx` | Shared pieces. `DataTable` wraps TanStack Table with search, sort and 50-row pages. `DeleteDialog` shows the preview or the blocking message, deletes, and raises the Undo toast. `Timeline` includes the Log activity form |
| `src/components/ui/*` | shadcn/ui components, each added when a screen first needs it |
| `src/forms/OrganizationForm.tsx`, `ContactForm.tsx`, `DealForm.tsx` | Add and Edit dialogs with React Hook Form. Required fields are checked in the form; every other rule comes back from the backend and shows under its field |
| `src/pages/Dashboard.tsx`, `Pipeline.tsx`, `Organizations.tsx`, `OrganizationPage.tsx`, `Contacts.tsx`, `ContactPage.tsx`, `Deals.tsx`, `DealPage.tsx`, `RecentlyDeleted.tsx` | One file per route. Pages call `useQuery` with the functions in `api.ts`. `Pipeline.tsx` holds the board |
| `src/dashboard/Tiles.tsx`, `Charts.tsx`, `Funnel.tsx`, `FollowUps.tsx`, `RecentActivity.tsx` | The dashboard's panels. `Charts.tsx` has the three Recharts charts, and `Funnel.tsx` its period controls |
| `src/pipeline/Column.tsx`, `DealCard.tsx` | A board column and a card, with dnd-kit |
| `src/test/setup.ts` and the `*.test.ts(x)` files | Vitest and Testing Library setup, and the tests listed under [Proof](#proof) |

### End-to-end tests, `e2e/`

| File | What it holds |
| --- | --- |
| `playwright.config.ts` | Chrome through `channel: 'chrome'`, one worker. One backend on port 8100 and one frontend on 5174, using `data/test.db`. The backend's start command first reseeds that database with `--size year --yes`, so every run starts from the same full-size data |
| `fixtures.ts` | A `page` that fails the test on any console error or any request leaving `localhost` |
| `helpers.ts` | Dragging a card with the mouse in small steps, and unique names for new records |
| `*.spec.ts` | The specs listed under [Proof](#proof) |

## Order of work

Each phase ends with `npm test` passing, so the build can stop after any phase and still work. Unit tests are written with the code in each phase, and end-to-end specs with the screen they test.

### Phase 1: Scaffold

1. Root `package.json` with the `frontend` workspace and the scripts. `pyproject.toml` with the dependencies, then `uv sync`.
2. The Vite app in `frontend/` with Tailwind, shadcn/ui, the fonts and the brand tokens. `vite.config.ts` proxies `/api`.
3. `backend/main.py` with only `/api/health`, and `db.py`'s database path.
4. `npm run dev` runs Uvicorn on 8000 and Vite on 5173 together through `concurrently`.
5. Vitest, pytest and the Playwright config, each with one placeholder test that's replaced later.

**Done when** `npm run dev` shows an empty page in the brand's fonts and `npm test` runs all three test layers and passes.

### Phase 2: Database and records

1. `tables.py`, the first Alembic migration, the rest of `db.py`, and migrations run at startup.
2. `stages.py`.
3. `organizations.py`, `contacts.py`, `deals.py` and `activities.py`: list, read, create, update. Lists return every record with the counts the tables need (R6). Reads include the linked records and timelines (R7). Every query starts from `live(table)`.
4. Validation (R2, R3): required fields, the contact's organization, the deal's main contact working at the deal's organization, term 1–120, probability 0–100, value 0 or more.
5. R3's stage rules in one function that both `PATCH /deals/{id}` and `POST /deals/{id}/move` use: probability back to the stage default, close date to today on Won or Lost if it's in the future, furthest stage never going down, and a stage-change entry.
6. The move: `{stage, index}` puts the deal at that place in the column and renumbers the column.
7. Activities (R4, R8): log on a contact or deal, edit, delete, mark done. Stage-change entries refuse edit and delete. A contact's timeline includes the activities on deals where they're the main contact.

**Done when** `test_records.py`, `test_deal_rules.py` and `test_activities.py` pass.

### Phase 3: Deleting and restoring

1. `GET /deletions/preview/{type}/{id}` lists what a delete takes, with counts and the first few names (R16). For an organization, it also says when the delete is blocked: one of its contacts is still the main contact on a deal at another organization.
2. Delete creates one `deletions` row and stamps it on every record it takes, following R16's cascade. Records already deleted keep their own stamp. A blocked organization delete returns 409 with the message from R16, and nothing is deleted.
3. Restore clears the stamp, and puts deals back at their old places. It's refused with 409 and "Restore Northwind Ltd first" when a parent was deleted since (Concern 5).
4. Purge removes deletes older than 30 days, at startup and on `GET /deletions` (R19).

**Done when** `test_deletions.py` passes, including the check that nothing deleted shows in any list, count, total, dashboard figure or funnel row.

### Phase 4: Dashboard, funnel and sample data

1. `GET /dashboard` (R14): the six tiles, revenue and deals won for each of the last 12 months with the current month flagged, open pipeline by stage, follow-ups split into Overdue and Upcoming (14 days), and the 10 newest activities.
2. `GET /funnel?from=&to=` (R15): for deals created in the range, a row per stage with the count and ACV of deals whose furthest stage is that stage or later, the share that went on, and the lost deals' count and ACV.
3. `seed.py` with the sample size (R22) and the year size (R23). A new database is filled on first start (R21). `npm run seed` asks for `yes`.
4. A first speed check: `test_speed.py` on the year's worth of data. Fix slow queries now, before the screens are built on them.

**Done when** the backend tests all pass, every API call takes under 50 ms on the year's worth, and `npm run dev` on a fresh checkout starts with sample data.

### Phase 5: Frontend shell

1. React Router with every route, and the top bar from mockup D: wordmark, the menu pill with the current page filled Midnight, and the Recently deleted link.
2. `api.ts`.
3. `money.ts`, `periods.ts`, `stages.ts` and `pipeline.ts`, with their Vitest tests.
4. `PageHeader`, `Badges` and `EmptyState`.

**Done when** each route shows its title and the frontend unit tests pass.

### Phase 6: Tables, record pages and deleting

1. `DataTable`, then the Organizations, Contacts and Deals pages (R5, R6), with the status filter on Contacts and the Late badge on Deals.
2. The three forms in dialogs, with searchable organization and contact comboboxes, and the contact list limited to the chosen organization. Field errors from the API show under their fields.
3. The three record pages (R7), with the timeline and Log activity form on contacts and deals (R8).
4. `DeleteDialog` with the preview, the blocking message, the 8-second Undo toast (R17), and the Recently deleted page (R18).
5. End-to-end specs: `tables`, `record-pages`, `persistence`, `activities`, `deletes`.

**Done when** those specs pass.

### Phase 7: Pipeline

1. The board with six columns, headers in their stage colors, column figures, Add deal buttons, cards as in mockup D, and Won and Lost limited to the last 90 days with a "View all in Deals" link (R9, R12, R13).
2. Dragging with dnd-kit between and within columns. On drop, the cached deals change at once (stage, probability, place), so every total moves before the save. On an error, the cache rolls back and a message says so (R10, R11).
3. Board header totals and late cards in Raspberry.
4. End-to-end spec: `pipeline`.

**Done when** that spec passes, including the test that holds the save back and checks the totals already changed.

### Phase 8: Dashboard

1. The six tiles.
2. Revenue won as a Midnight line with the in-progress month hollow and dashed. Deals won as bars with the current month hatched.
3. The funnel with its period controls (segmented control, Previous and Next, the Rolling switch), the share line between rows, and the lost-deals line. Open pipeline by stage beside it, ending level with the funnel.
4. Follow-ups with checkboxes that mark done at once, and recent activity as a timeline.
5. End-to-end specs: `dashboard`, `funnel`.

**Done when** those specs pass and the dashboard matches mockup D side by side at 1504 px wide.

### Phase 9: Finish

1. End-to-end specs: `start`, `layout`, `speed`.
2. A screenshot of every screen with Playwright, compared by eye with mockup D and the brand.
3. Run `uv run ruff check --fix` and `uv run ruff format`, then ESLint for the frontend.
4. `docs/STATUS.md`: how to install (Node.js and uv once, then `npm install` and `uv sync`), how to run, and what's done.

**Done when** `npm test` passes in full and the checklist under [Proof](#proof) is done by hand.

## Risks

1. **Dragging in Playwright.** dnd-kit's pointer sensor needs real pointer moves, and `locator.dragTo` often misses it. *Answer:* a helper that presses, moves in several small steps and releases. dnd-kit's keyboard sensor is switched on too, which also helps people who use a keyboard.
2. **Where an index points when Won and Lost are cut to 90 days.** The board doesn't show every closed deal, so an index from the board could mean a different place on the server. *Answer:* the index counts only the deals the board shows in that column, and the server renumbers those and keeps hidden closed deals after them.
3. **Updating the screen before the save.** Two quick drags, or a refresh in the middle of one, could leave the screen out of step with the server. *Answer:* each of the three mutations in `api.ts` cancels the query in flight, keeps a snapshot to roll back to, and refreshes when it settles. All totals are worked out from the cached deals, never kept separately.
4. **Deleted records leaking.** One query that forgets the soft-delete filter shows deleted data. *Answer:* every query starts from `live(table)`, and a test deletes one of each record and checks every endpoint.
5. **Dates and "today".** Periods, late deals and overdue follow-ups all depend on today, and tests running near midnight could fail. *Answer:* rule functions take `today` as an argument, and tests pass a fixed date. Frontend tests fix the clock with `vi.setSystemTime`. End-to-end tests compare the screen with the API rather than with fixed numbers.
6. **Speed.** 200 ms for every action with 1,000 contacts and 3,000 activities. *Answer:* tables page 50 rows at a time, dashboard and funnel figures are sums in SQL on indexed columns, and speed is measured in Phase 4, not at the end. If a list response is too slow, the fix is to trim its fields before anything else.
7. **The first load on Vite's development server.** Playwright tests the app the way `npm run dev` runs it, and the development server sends the code in many small pieces, so the very first load can go over 1 second. *Answer:* if `speed.spec.ts` fails on the first load for that reason, the test frontend is built first and served with `vite preview`, which adds about 10 seconds to each run.
8. **End-to-end tests affecting each other.** They share one database. *Answer:* one worker, records with unique names, and no test relies on a count that another test can change. Running in parallel is an optional step after the build, as the course suggests.
9. **Commands on Windows.** `VAR=value command` doesn't work in Windows shells. *Answer:* environment variables are set in Playwright's `webServer.env` and in Node, never in a script line, and `npm run dev` relies on the default database path.
10. **Mockup details Recharts doesn't do out of the box.** The dashed in-progress segment, the hollow point and the hatched bar. *Answer:* the last two months drawn as a second dashed series, a custom dot, and an SVG pattern in a custom bar shape.
11. **Alembic and SQLite.** SQLite can't alter most columns in place. *Answer:* Alembic's batch mode is on from the first migration.
12. **Moving to Supabase later.** The database will become Postgres. *Answer:* no SQL that only works in SQLite. Months are grouped with SQLAlchemy's portable date functions or in Python, never with SQLite's `strftime`.
13. **"Today" once the app is online.** Today comes from the computer's clock, which is right while the app runs on your machine. On Render the server runs on UTC, so late and overdue could be a day out. *Answer:* nothing to do in the MVP. The deploy will need the browser to send its date or time zone.
14. **Size.** This is a large MVP. *Answer:* each phase ends working and tested, so a limit or a break between sessions loses at most one phase.

### Small choices the spec leaves open

These follow the spec's intent, and the student agreed to them before the build:

- A deal created straight into Lost has New as its furthest stage. One created into Won has Won.
- Changing a deal's stage in its Edit form follows the same rules as a drag and puts the deal at the top of its new column.
- A new database is filled with sample data only when the file didn't exist, so deleting every record never brings the sample data back by surprise.
- The 14-day window for Upcoming follow-ups includes today.

## Proof

`npm test` runs pytest, then Vitest, then Playwright, and stops at the first failure. None of them touches `data/accountable.db`, and they use their own ports, so they can run while `npm run dev` is open.

### Backend unit tests (pytest, `tests/`)

Each test gets a fresh database file and a fixed today, 9 December 2026. Rules are tested by calling their functions directly; status codes and field errors through FastAPI's test client.

| File | Checks |
| --- | --- |
| `test_records.py` | Create, read, update and list for each record type; list counts and open pipeline per organization (R6); TCV is ACV × term ÷ 12 (R3); 422 with field messages for a contact with no organization, a deal with no organization or main contact, a main contact at another organization, term outside 1–120, probability outside 0–100, negative value |
| `test_deal_rules.py` | Default probability for each stage; a stage change resets a hand-set probability; Won or Lost with a future close date gets today, and a past one is kept; furthest stage goes up and never down, and Lost or moving back leaves it; late is open with a close date before today; one stage-change entry per change, Won and Lost included; moving within and between columns puts the deal at the index given and renumbers without gaps; the index counts only the last 90 days in Won and Lost |
| `test_activities.py` | Log on a contact or a deal, never both or neither; a deal's activities show on its main contact's timeline and follow a new main contact; newest first; marking done; stage-change entries refuse edit and delete |
| `test_deletions.py` | The preview for each record type, with counts and names; each delete takes exactly what R16 says; an organization delete never takes another organization's deals, and is refused with 409 and the contact's name when one of its contacts is the main contact on a deal elsewhere; restore brings back everything with its links, stage history and board places; restore after a parent delete is refused with the parent's name; records deleted earlier keep their own delete; purge removes only deletes older than 30 days; after deleting one of each record, nothing deleted shows in any list, read, count, total, timeline, dashboard figure or funnel row |
| `test_dashboard.py` | Each tile on a small set of deals built by hand; revenue and deals won land in the month of the close date; the current month is flagged; open pipeline and expected revenue by stage; Overdue and Upcoming follow-ups split on today and 14 days, with done ones left out; recent activity is the 10 newest |
| `test_funnel.py` | Only deals created in the range; a deal counts at every stage up to its furthest; lost deals count up to their furthest stage and in the lost line; counts, ACV and shares on a hand-built set; an empty range gives zeros without dividing by zero |
| `test_seed.py` | The sample has the sizes in R22 and every stage and status; the same seed gives the same data; dates are relative, so seeding on two different days gives the same late deals and overdue follow-ups; reseeding empties Recently deleted |
| `test_startup.py` | The restart test: data written, the database opened again from scratch, and the data read back. A new database is migrated and filled; an existing one is left as it is; old deletes are purged at startup |
| `test_speed.py` | Every endpoint answers within 50 ms on the year's worth of data, built once and shared by these tests |

### Frontend unit tests (Vitest, next to the code)

The clock is fixed with `vi.setSystemTime`. Component tests use a fake API, so no server is needed.

| File | Checks |
| --- | --- |
| `lib/money.test.ts` | Full dollars with commas; short forms such as `$950`, `$48K`, `$1.2M`; zero |
| `lib/periods.test.ts` | The quarter, month, half-year and year containing a date; stepping back across a year end; Next stops at the current period; rolling 30, 90, 180 and 365 days end today; the period in words, such as "1 October – 31 December 2026" |
| `lib/pipeline.test.ts` | Board and column totals and expected revenue; moving a deal within a list changes stage, probability and place; Won and Lost left out of the open totals |
| `components/DeleteDialog.test.tsx` | The wording, such as "Also deletes 4 contacts, 2 deals and 31 activities", singular and plural; deletes on confirm and offers Undo; a blocked delete shows its message and no Delete button |
| `dashboard/Funnel.test.tsx` | The Rolling switch changes the choices and hides Previous and Next |

### End-to-end tests (Playwright, `e2e/`)

One backend and one frontend, started by Playwright on a test database filled with the year's worth of data (300 organizations, 1,000 contacts, 400 deals, 3,000 activities), so every run tests the screens at full size. Tests run one at a time, make their own records with unique names, and compare dashboard and funnel figures with the API rather than with fixed numbers. Every test fails on a console error or a request leaving `localhost` (SC11, and fonts that ship with the app).

| Spec | Checks | Criteria |
| --- | --- | --- |
| `start.spec.ts` | The app opens on the dashboard; every screen shows data | SC1 |
| `tables.spec.ts` | In each table: add, search, sort both ways, edit and delete; 50 rows a page; a contact can't be saved without an organization, nor a deal without an organization and main contact; the contact picker only offers the deal organization's contacts; the Contacts status filter; Deals shows TCV and the Late badge | SC2, SC4, SC6 |
| `record-pages.spec.ts` | Each record's page shows its linked records; the deal page shows ACV, TCV, probability and close date | SC4, SC6 |
| `persistence.spec.ts` | An added, edited and deleted record are each as they were left after a refresh. A restart is tested in `test_startup.py` | SC2 |
| `deletes.spec.ts` | The dialog names what goes with an organization, a contact and a deal; an organization whose contact is the main contact on another organization's deal shows the blocking message, has no Delete button, and the other deal is untouched; Undo brings it all back; Recently deleted restores with linked records; a restore whose parent is gone is refused with its message | SC3 |
| `activities.spec.ts` | Log a note, call and email on a contact and a deal; newest first; one logged on a deal shows on its main contact; a stage change adds its entry with no Edit or Delete; edit and delete an activity | SC7 |
| `pipeline.spec.ts` | Drag between columns changes stage and probability, and the Deals table shows both; drag within a column keeps its place after a refresh; with the save held back, the board and column totals have already changed; a failed save puts the card back with a message; Add deal in a column starts at that stage, at the top; late cards stand out; Won with a future date gets today | SC5 |
| `dashboard.spec.ts` | Tiles match `/api/dashboard`; marking a deal Won changes revenue won and the tiles; a new follow-up shows under Upcoming and an old one under Overdue; ticking one removes it; the charts and the pipeline visual are there | SC7, SC8, SC10 |
| `funnel.spec.ts` | Opens on the current quarter; month, half-year, year, Previous and Next, and rolling 30, 90, 180 and 365 days each match `/api/funnel` for the dates shown; shares read correctly | SC8 |
| `layout.spec.ts` | At 1280 px and 1024 px no page scrolls sideways except the board | R24 |
| `speed.spec.ts` | Moving between pages, searching, sorting, saving, deleting, undoing and dragging each finish within 200 ms, timed from the action to the finished screen; first load under 1 second | SC9 |

The reset command (`npm run seed`) is tested in `test_seed.py`, not end to end, because reseeding mid-run would change the data the other specs use.

### By hand

`npm test` passing isn't enough (SC11). A screenshot of every screen is compared by eye with mockup D and the brand. Then someone uses the app end to end in Chrome as a salesperson would: every section and action above, including stopping and restarting `npm run dev` and running `npm run seed`, with the console open and empty.
