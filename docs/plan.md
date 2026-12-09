# Plan: building the Accountable MVP

This plan builds what `docs/spec.md` describes, to meet the success criteria in `docs/intent.md`. Requirements are referred to by their numbers in the spec (R1–R24), and success criteria by theirs in the intent (SC1–SC11). Where this plan and the spec differ, the spec wins.

Nothing exists yet besides the docs, so every file below is new except `docs/STATUS.md`.

## Files that change

### Repo root

| File | What it holds |
| --- | --- |
| `package.json`, `package-lock.json` | npm workspace with `frontend/`. Scripts: `dev`, `seed`, `test`, plus `test:backend`, `test:frontend` and `test:e2e`, which `test` runs in that order. Dev dependencies: `concurrently`, `@playwright/test` |
| `pyproject.toml`, `uv.lock` | The backend's dependencies (FastAPI, Uvicorn, SQLAlchemy, Alembic, Pydantic, Faker) and dev dependencies (pytest, httpx, ruff), with ruff and pytest settings |
| `docs/STATUS.md` | How to install and run the app, and what's done |

### Backend, `backend/`

| File | What it holds |
| --- | --- |
| `__init__.py` | Empty, so `python -m backend.seed` works |
| `config.py` | The database path from `ACCOUNTABLE_DB_PATH`, defaulting to `data/accountable.db`, and the folder created if it's missing |
| `clock.py` | `today()` and `now()` in local time, in one place so tests can fix the date |
| `db.py` | The SQLAlchemy engine, foreign keys switched on for every SQLite connection, and a connection per request |
| `tables.py` | The five tables and their indexes, in SQLAlchemy Core |
| `stages.py` | Stage order, default probabilities, which stages are open, and the furthest-stage rule |
| `schemas.py` | Pydantic models for every request and response |
| `alembic.ini`, `migrations/env.py`, `migrations/script.py.mako`, `migrations/versions/0001_initial.py` | Alembic, in batch mode for SQLite, with the first migration creating every table |
| `main.py` | The FastAPI app. On start: run migrations, fill a new database with sample data, purge old deletes (R19). Mounts the routers under `/api`, plus `GET /api/health` for the test servers |
| `services/organizations.py`, `services/contacts.py`, `services/deals.py`, `services/activities.py` | Create, read, list, update. Deals hold R3's rules (probability, close date, furthest stage) and the move (stage, place, renumbering, stage-change entry) in one transaction |
| `services/deletions.py` | Delete preview, delete, restore (with the parent check from Concern 5) and purge |
| `services/dashboard.py`, `services/funnel.py` | The dashboard figures (R14) and the funnel rows (R15), worked out in SQL |
| `routers/organizations.py`, `routers/contacts.py`, `routers/deals.py`, `routers/activities.py`, `routers/deletions.py`, `routers/dashboard.py` | Thin HTTP layer over the services, matching the API table in the spec. `dashboard.py` also serves `/funnel` |
| `seed.py` | `python -m backend.seed`: asks for `yes` (or takes `--yes`), empties the database and fills it. `--size sample` (default, R22) or `--size year` (R23's year's worth), with a fixed Faker seed and dates relative to today |

### Backend tests, `tests/`

`conftest.py` (a temporary database per test, a fixed `today`, factories for each record, a FastAPI test client) and the test files listed under [Proof](#proof).

### Frontend, `frontend/`

| File | What it holds |
| --- | --- |
| `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `components.json` | Vite with React and TypeScript, Tailwind through `@tailwindcss/vite`, the `/api` proxy to the port in `ACCOUNTABLE_API_PORT` (8000 by default), Vitest settings, and shadcn/ui's config |
| `src/main.tsx`, `src/App.tsx` | The router, TanStack Query's client and Sonner's toaster |
| `src/styles/index.css` | Tailwind, the brand tokens from the spec's Colors table, and the three `@fontsource` fonts |
| `src/lib/api.ts` | A `fetch` wrapper that turns 422 responses into field errors and other failures into one message |
| `src/lib/money.ts` | `$48,000` and `$1.2M` formatting |
| `src/lib/periods.ts` | Funnel periods: month, quarter, half-year, year, stepping back and forward, rolling ranges, and the period in words |
| `src/lib/stages.ts` | Stage labels, colors and default probabilities for display |
| `src/lib/pipeline.ts` | Board and column totals from a list of deals, and moving a deal within that list (used for the optimistic update) |
| `src/lib/deleteSummary.ts` | The confirm dialog's wording from a delete preview |
| `src/api/*.ts` | One file per resource with its TanStack Query hooks and mutations, including the optimistic move, follow-up done and Undo |
| `src/components/ui/*` | shadcn/ui components: button, input, textarea, label, dialog, alert-dialog, dropdown-menu, popover, command, select, switch, toggle-group, checkbox, sonner |
| `src/components/TopBar.tsx`, `PageHeader.tsx`, `DataTable.tsx`, `StageBadge.tsx`, `LateBadge.tsx`, `EmptyState.tsx`, `RecordCombobox.tsx`, `DeleteDialog.tsx`, `Timeline.tsx`, `ActivityForm.tsx` | Shared pieces. `DataTable` wraps TanStack Table with search, sort and 50-row pages. `DeleteDialog` shows the preview, deletes, and raises the Undo toast |
| `src/forms/OrganizationForm.tsx`, `ContactForm.tsx`, `DealForm.tsx` | Add and Edit dialogs with React Hook Form and Zod |
| `src/pages/Dashboard.tsx`, `Pipeline.tsx`, `Organizations.tsx`, `OrganizationPage.tsx`, `Contacts.tsx`, `ContactPage.tsx`, `Deals.tsx`, `DealPage.tsx`, `RecentlyDeleted.tsx` | One file per route |
| `src/dashboard/Tiles.tsx`, `RevenueChart.tsx`, `DealsWonChart.tsx`, `OpenPipelineChart.tsx`, `Funnel.tsx`, `FunnelControls.tsx`, `FollowUps.tsx`, `RecentActivity.tsx` | The dashboard's panels, in Recharts where there's a chart |
| `src/pipeline/Board.tsx`, `Column.tsx`, `DealCard.tsx` | The board, with dnd-kit |
| `src/test/setup.ts` and `src/**/*.test.ts(x)` | Vitest and Testing Library setup, and the tests listed under [Proof](#proof) |

### End-to-end tests, `e2e/`

| File | What it holds |
| --- | --- |
| `playwright.config.ts` | Chrome through `channel: 'chrome'`, one worker. Two projects, each with its own backend, frontend and database: `app` (ports 8100 and 5174, sample data) and `speed` (ports 8101 and 5175, the year's worth) |
| `global-setup.ts` | Reseeds both test databases with `--yes` before the run |
| `fixtures.ts` | A `page` that fails the test on any console error or any request leaving `localhost` |
| `helpers.ts` | Dragging a card with the mouse in small steps, unique names for new records, and starting and stopping a separate app for the restart test |
| `*.spec.ts` | The specs listed under [Proof](#proof) |

## Order of work

Each phase ends with `npm test` passing, so the build can stop after any phase and still work. Unit tests are written with the code in each phase, and end-to-end specs with the screen they test.

### Phase 1: Scaffold

1. Root `package.json` with the `frontend` workspace and the scripts. `pyproject.toml` with the dependencies, then `uv sync`.
2. The Vite app in `frontend/` with Tailwind, shadcn/ui, the fonts and the brand tokens. `vite.config.ts` proxies `/api`.
3. `backend/main.py` with only `/api/health`, and `config.py`.
4. `npm run dev` runs Uvicorn on 8000 and Vite on 5173 together through `concurrently`.
5. Vitest, pytest and the Playwright config, each with one placeholder test that's replaced later.

**Done when** `npm run dev` shows an empty page in the brand's fonts and `npm test` runs all three test layers and passes.

### Phase 2: Database and records

1. `tables.py`, the first Alembic migration, `db.py` with foreign keys on, and migrations run at startup.
2. `stages.py` and `clock.py`.
3. Services and routers for organizations, contacts, deals and activities: list, read, create, update. Lists return every record with the counts the tables need (R6). Reads include the linked records and timelines (R7). Every query leaves out soft-deleted rows.
4. Validation (R2, R3): required fields, the contact's organization, the deal's main contact working at the deal's organization, term 1–120, probability 0–100, value 0 or more.
5. R3's stage rules in one function that both `PATCH /deals/{id}` and `POST /deals/{id}/move` use: probability back to the stage default, close date to today on Won or Lost if it's in the future, furthest stage never going down, and a stage-change entry.
6. The move: `{stage, index}` puts the deal at that place in the column and renumbers the column.
7. Activities (R4, R8): log on a contact or deal, edit, delete, mark done. Stage-change entries refuse edit and delete. A contact's timeline includes the activities on deals where they're the main contact.

**Done when** the backend tests for records, rules, the move and timelines pass.

### Phase 3: Deleting and restoring

1. `GET /deletions/preview/{type}/{id}` lists what a delete takes, with counts and the first few names (R16). For an organization, it also says when the delete is blocked: one of its contacts is still the main contact on a deal at another organization.
2. Delete creates one `deletions` row and stamps it on every record it takes, following R16's cascade. Records already deleted keep their own stamp. A blocked organization delete returns 409 with the message from R16, and nothing is deleted.
3. Restore clears the stamp, and puts deals back at their old places. It's refused with 409 and "Restore Northwind Ltd first" when a parent was deleted since (Concern 5).
4. Purge removes deletes older than 30 days, at startup and on `GET /deletions` (R19).

**Done when** the deletion tests pass, including the check that nothing deleted shows in any list, count, total, dashboard figure or funnel row.

### Phase 4: Dashboard, funnel and sample data

1. `GET /dashboard` (R14): the six tiles, revenue and deals won for each of the last 12 months with the current month flagged, open pipeline by stage, follow-ups split into Overdue and Upcoming (14 days), and the 10 newest activities.
2. `GET /funnel?from=&to=` (R15): for deals created in the range, a row per stage with the count and ACV of deals whose furthest stage is that stage or later, the share that went on, and the lost deals' count and ACV.
3. `seed.py` with the sample size (R22) and the year size (R23). A new database is filled on first start (R21). `npm run seed` asks for `yes`.
4. A first speed check: the backend speed test on the year's worth of data. Fix slow queries now, before the screens are built on them.

**Done when** the dashboard, funnel and seed tests pass, every API call takes under 50 ms on the year's worth, and `npm run dev` on a fresh checkout starts with sample data.

### Phase 5: Frontend shell

1. React Router with every route, and the top bar from mockup D: wordmark, the menu pill with the current page filled Midnight, and the Recently deleted link.
2. `api.ts` and the query hooks for each resource.
3. `money.ts`, `periods.ts`, `stages.ts`, `pipeline.ts` and `deleteSummary.ts`, with their Vitest tests.
4. Shared pieces: `PageHeader`, `StageBadge`, `LateBadge`, `EmptyState`.

**Done when** each route shows its title and the frontend unit tests pass.

### Phase 6: Tables, record pages and deleting

1. `DataTable`, then the Organizations, Contacts and Deals pages (R5, R6), with the status filter on Contacts and the Late badge on Deals.
2. The three forms in dialogs, with searchable organization and contact comboboxes, and the contact list limited to the chosen organization. Field errors from the API show under their fields.
3. The three record pages (R7), with the timeline and Log activity form on contacts and deals (R8).
4. `DeleteDialog` with the preview, the 8-second Undo toast (R17), and the Recently deleted page (R18).
5. End-to-end specs: `tables`, `record-pages`, `activities`, `deletes`.

**Done when** those specs pass.

### Phase 7: Pipeline

1. The board with six columns, headers in their stage colors, column figures, Add deal buttons, cards as in mockup D, and Won and Lost limited to the last 90 days with a "View all in Deals" link (R9, R12, R13).
2. Dragging with dnd-kit between and within columns. On drop, the cached deals change at once (stage, probability, place), so every total moves before the save. On an error, the cache rolls back and a message says so (R10, R11).
3. Board header totals and late cards in Raspberry.
4. End-to-end spec: `pipeline`.

**Done when** that spec passes, including the one that holds the save back and checks the totals already changed.

### Phase 8: Dashboard

1. The six tiles.
2. Revenue won as a Midnight line with the in-progress month hollow and dashed. Deals won as bars with the current month hatched.
3. The funnel with its period controls (segmented control, Previous and Next, the Rolling switch), the share line between rows, and the lost-deals line. Open pipeline by stage beside it, ending level with the funnel.
4. Follow-ups with checkboxes that mark done at once, and recent activity as a timeline.
5. End-to-end specs: `dashboard`, `funnel`.

**Done when** those specs pass and the dashboard matches mockup D side by side at 1504 px wide.

### Phase 9: Finish

1. End-to-end specs: `start`, `persistence`, `layout`, `speed`.
2. A screenshot of every screen with Playwright, compared by eye with mockup D and the brand.
3. Run `uv run ruff check --fix` and `uv run ruff format`, then ESLint for the frontend.
4. `docs/STATUS.md`: how to install (Node.js and uv once, then `npm install` and `uv sync`), how to run, and what's done.

**Done when** `npm test` passes in full and the checklist under [Proof](#proof) is done by hand.

## Risks

1. **Dragging in Playwright.** dnd-kit's pointer sensor needs real pointer moves, and `locator.dragTo` often misses it. *Answer:* a helper that presses, moves in several small steps and releases. dnd-kit's keyboard sensor is switched on too, which also helps people who use a keyboard.
2. **Where an index points when Won and Lost are cut to 90 days.** The board doesn't show every closed deal, so an index from the board could mean a different place on the server. *Answer:* the index counts only the deals the board shows in that column, and the server renumbers those and keeps hidden closed deals after them.
3. **Optimistic updates going wrong.** Two quick drags, or a refresh in the middle of one, could leave the cache out of step with the server. *Answer:* each mutation cancels the deals query in flight, keeps a snapshot to roll back to, and refreshes the deals when it settles. All totals are worked out from the cached deals, never kept separately.
4. **Deleted records leaking.** Every query must leave out soft-deleted rows, and one missed query shows deleted data. *Answer:* the services build their queries from one helper that adds the filter, and a test deletes one of each record and checks every endpoint.
5. **Dates and "today".** Periods, late deals and overdue follow-ups all depend on today in local time, and tests running near midnight could fail. *Answer:* the backend reads the date only through `clock.py`, which tests fix to a set date. Frontend tests fix the clock with `vi.setSystemTime`. End-to-end tests compare the screen with the API rather than with fixed numbers.
6. **Speed.** 200 ms for every action with 1,000 contacts and 3,000 activities. *Answer:* tables page 50 rows at a time, dashboard and funnel figures are sums in SQL on indexed columns, and speed is measured in Phase 4, not at the end. If a list response is too slow, the fix is to trim its fields before anything else.
7. **The restart test.** Playwright's own servers can't be restarted mid-test. *Answer:* the persistence spec starts a separate backend and frontend on ports 8102 and 5176 with a copy of the test database, makes changes, stops and starts the backend, and checks the changes are still there.
8. **End-to-end tests affecting each other.** They share one database per project. *Answer:* one worker, records with unique names, and no test relies on a count that another test can change. Running in parallel is an optional step after the build, as the course suggests.
9. **Commands on Windows.** `VAR=value command` doesn't work in Windows shells. *Answer:* environment variables are set in Playwright's `webServer.env` and in Node, never in a script line, and `npm run dev` relies on the default database path.
10. **Mockup details Recharts doesn't do out of the box.** The dashed in-progress segment, the hollow point and the hatched bar. *Answer:* the last two months drawn as a second dashed series, a custom dot, and an SVG pattern in a custom bar shape.
11. **Alembic and SQLite.** SQLite can't alter most columns in place. *Answer:* Alembic's batch mode is on from the first migration.
12. **Size.** This is a large MVP. *Answer:* each phase ends working and tested, so a limit or a break between sessions loses at most one phase.

### Small choices the spec leaves open

These follow the spec's intent, and the student can change any of them before the build:

- A deal created straight into Lost has New as its furthest stage. One created into Won has Won.
- Changing a deal's stage in its Edit form follows the same rules as a drag and puts the deal at the top of its new column.
- A new database is filled with sample data only when the file didn't exist, so deleting every record never brings the sample data back by surprise.
- The 14-day window for Upcoming follow-ups includes today.

## Proof

### Backend unit tests (pytest, `tests/`)

| File | Checks |
| --- | --- |
| `test_stages.py` | Default probability for each stage; furthest stage goes up and never down; Lost and moving back leave it as it is; which stages are open |
| `test_records.py` | Create, read, update and list for each record type; list counts and open pipeline per organization (R6); TCV is ACV × term ÷ 12 (R3) |
| `test_validation.py` | 422 with field messages for a contact with no organization, a deal with no organization or main contact, a main contact at another organization, term outside 1–120, probability outside 0–100, negative value |
| `test_deal_rules.py` | A new deal takes its stage's probability; a stage change resets a hand-set probability; Won or Lost with a future close date gets today, and a past one is kept; late is open with a close date before today; one stage-change entry per change, Won and Lost included |
| `test_move.py` | Moving within a column and between columns puts the deal at the index given and renumbers without gaps; the move is one transaction; the index counts only the last 90 days in Won and Lost |
| `test_activities.py` | Log on a contact or a deal, never both or neither; a deal's activities show on its main contact's timeline and follow a new main contact; newest first; marking done; stage-change entries refuse edit and delete |
| `test_deletions.py` | The preview for each record type, with counts and names; each delete takes exactly what R16 says; an organization delete never takes another organization's deals, and is refused with 409 and the contact's name when one of its contacts is the main contact on a deal elsewhere; restore brings back everything with its links, stage history and board places; restore after a parent delete is refused with the parent's name; records deleted earlier keep their own delete; purge removes only deletes older than 30 days |
| `test_deleted_hidden.py` | After deleting one of each record, nothing deleted shows in any list, read, count, total, timeline, dashboard figure or funnel row |
| `test_dashboard.py` | Each tile on known data; revenue and deals won per month land in the month of the close date; the current month is flagged; open pipeline and expected revenue by stage; Overdue and Upcoming follow-ups split on today and 14 days, with done ones left out; recent activity is the 10 newest |
| `test_funnel.py` | Only deals created in the range; a deal counts at every stage up to its furthest; lost deals count up to their furthest stage and in the lost line; counts, ACV and shares on a hand-built set; an empty range gives zeros without dividing by zero |
| `test_seed.py` | The sample has the sizes in R22 and every stage and status; the same seed gives the same data; dates are relative, so seeding with two different "todays" keeps the same late deals and overdue follow-ups; reseeding empties Recently deleted |
| `test_startup.py` | A new database is migrated and filled; an existing one is left as it is; old deletes are purged at startup; data written through one engine is read back by a new one |
| `test_speed.py` | On the year's worth, every endpoint answers within 50 ms |

### Frontend unit tests (Vitest, next to the code)

| File | Checks |
| --- | --- |
| `lib/money.test.ts` | Full dollars with commas; short forms such as `$950`, `$48K`, `$1.2M`; zero |
| `lib/periods.test.ts` | The quarter, month, half-year and year containing a date; stepping back across a year end; Next stops at the current period; rolling 30, 90, 180 and 365 days end today; the period in words, such as "1 October – 31 December 2026" |
| `lib/pipeline.test.ts` | Board and column totals and expected revenue; moving a deal within a list changes stage, probability and place; Won and Lost left out of the open totals |
| `lib/deleteSummary.test.ts` | "Also deletes 4 contacts, 2 deals and 31 activities", singular and plural, and nothing extra for an activity |
| `components/DeleteDialog.test.tsx` | Shows the preview, deletes on confirm, and offers Undo; a blocked delete shows its message and no Delete button |
| `dashboard/FunnelControls.test.tsx` | The Rolling switch changes the choices and hides Previous and Next |

### End-to-end tests (Playwright, `e2e/`)

Every test uses the fixture that fails on a console error or a request leaving `localhost` (SC11, and fonts that ship with the app).

| Spec | Checks | Criteria |
| --- | --- | --- |
| `start.spec.ts` | The app opens on the dashboard; every screen shows sample data | SC1 |
| `tables.spec.ts` | In each table: add, search, sort both ways, edit and delete; 50 rows a page; a contact can't be saved without an organization, nor a deal without an organization and main contact; the contact picker only offers the deal organization's contacts; the Contacts status filter; Deals shows TCV and the Late badge | SC2, SC4, SC6 |
| `record-pages.spec.ts` | Each record's page shows its linked records; the deal page shows ACV, TCV, probability and close date | SC4, SC6 |
| `persistence.spec.ts` | Changes are still there after a refresh, and after the backend restarts; `seed --yes` brings back the sample data and empties Recently deleted | SC2, SC3 |
| `deletes.spec.ts` | The dialog names what goes with an organization, a contact and a deal; an organization whose contact is the main contact on another organization's deal shows the blocking message, has no Delete button, and the other deal is untouched; Undo brings it all back; Recently deleted restores with linked records; a restore whose parent is gone is refused with its message | SC3 |
| `activities.spec.ts` | Log a note, call and email on a contact and a deal; newest first; one logged on a deal shows on its main contact; a stage change adds its entry with no Edit or Delete; edit and delete an activity | SC7 |
| `pipeline.spec.ts` | Drag between columns changes stage and probability, and the Deals table shows both; drag within a column keeps its place after a refresh; with the save held back, the board and column totals have already changed; a failed save puts the card back with a message; Add deal in a column starts at that stage, at the top; late cards stand out; Won with a future date gets today | SC5 |
| `dashboard.spec.ts` | Tiles match `/api/dashboard`; marking a deal Won changes revenue won and the tiles; a new follow-up shows under Upcoming and an old one under Overdue; ticking one removes it; the charts and the pipeline visual are there | SC7, SC8, SC10 |
| `funnel.spec.ts` | Opens on the current quarter; month, half-year, year, Previous and Next, and rolling 30, 90, 180 and 365 days each match `/api/funnel` for the dates shown; shares read correctly | SC8 |
| `layout.spec.ts` | At 1280 px and 1024 px no page scrolls sideways except the board | R24 |
| `speed.spec.ts` (the `speed` project, on the year's worth) | Moving between pages, searching, sorting, saving, deleting, undoing and dragging each finish within 200 ms; first load under 1 second | SC9 |

### By hand

`npm test` passing isn't enough (SC11). Someone uses the app end to end in Chrome as a salesperson would: every section and action above, each screen checked by eye against mockup D and the brand, with the console open and empty.
