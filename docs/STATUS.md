# Status

The MVP is built from `docs/changes/mvp/plan.md`, all nine phases, and merged into `main` (not pushed). `npm run check` passes: formatting, lint, complexity, types, secrets, 103 backend tests (96% coverage), 283 frontend unit tests (98% coverage) and 39 end-to-end tests. The dashboard and pipeline match mockup D side by side at 1504 px. The by-hand check under the plan's Proof section is still to do.

## Install

Once per machine: [Node.js](https://nodejs.org) 20 or later, [uv](https://docs.astral.sh/uv/) and [gitleaks](https://github.com/gitleaks/gitleaks) (`brew install gitleaks`). The end-to-end tests also use Google Chrome.

Then, in this folder:

```bash
npm install
uv sync
```

`npm install` also installs the git pre-commit hook (lefthook).

## Run

```bash
npm run dev     # backend on :8000, app on http://localhost:5173, with no sign-in needed
npm start       # the shared app on http://localhost:8000, as Render runs it (needs .env, below)
npm run seed    # empty the local database and fill it with sample data (asks first)
npm test        # pytest, then Vitest, then Playwright; all three run, and it fails if any test fails; -- --quick leaves out Playwright
npm run check   # every check, then every test; check:quick leaves out the end-to-end tests
npm run format  # fix the formatting (Prettier and ruff format)
```

The first `npm run dev` creates `data/accountable.db` and fills it with sample data: 60 organizations, 200 contacts, 150 deals and about 600 activities, dated around today. `npm run seed -- --size year` gives a year's worth instead (300 organizations, 1,000 contacts, 400 deals, 3,000 activities). The end-to-end tests use their own database, `data/test.db`, on ports 8100 and 5174, so they can run while `npm run dev` is open.

## The shared app

`npm start` and Render use Supabase for sign-in and the database. Nothing else here does.

**Set it up, once:**

1. In Supabase, create a project in US East, which is closest to Render's `virginia` region in `render.yaml`.
2. Under JWT signing keys, check the current key is ES256 or RS256, not the legacy shared secret. Accountable refuses tokens signed with that.
3. Under Authentication, turn off new user sign-ups and anonymous sign-ins. The publishable key is public, so otherwise anyone could make an account.
4. Copy `.env.example` to `.env` and fill in the three settings. It says where each one is. `uv run course/check_supabase.py` then checks them, and changes nothing.
5. Run `npm start`. The first start sets up the tables and fills them with the sample data. Later starts leave the data alone.

**Add a person:** in Supabase, under Authentication, Users, choose Add user, with a password and their email already confirmed. **Remove one** there too: a page they have open can keep working for up to an hour.

**Put it on Render:** push to your fork, check GitHub Actions is turned on there, then in Render choose New, Blueprint and pick the repo. Render reads `render.yaml` and asks for the three settings. After that it deploys each push to the branch once CI passes. On the free plan the app stops after 15 minutes with no visits, and the next visit waits about a minute.

**Keep the data safe.** Supabase's free plan has no backups. It also pauses a project that's hardly used for a week, and Accountable can't start until someone resumes it in Supabase's dashboard, within 90 days. To take a copy, use Supabase's command-line tool with the address from `.env`, and save it outside this folder, so that it's never committed:

```bash
supabase db dump --data-only --use-copy --schema public --remote="<DATABASE_URL>" -f ~/accountable-copy.sql
```

**Run the backend tests on Postgres.** CI runs them on SQLite. After a change to the database code, run them on a throwaway Postgres as well (needs Docker). The tests empty whatever database they're given, so they refuse one that isn't on this computer:

```bash
docker run --rm -d --name accountable-pg -e POSTGRES_PASSWORD=test -p 127.0.0.1:5433:5432 postgres:17
TEST_POSTGRES_URL=postgresql://postgres:test@localhost:5433/postgres uv run pytest -q
docker stop accountable-pg
```

## What's done

- **Backend** (`backend/`): FastAPI, SQLAlchemy Core and SQLite, with Alembic migrations run at start-up. Organizations, contacts, deals and activities with create, read, update and list; the deal rules (TCV, default probabilities by stage, close date set to today on Won or Lost, places on the board); the timeline with stage-change entries; deletes that take what goes with them, Undo, Recently deleted with restore and a 30-day purge; the dashboard and the sales funnel.
- **Frontend** (`frontend/`): React, Vite, Tailwind and shadcn/ui in the brand. Dashboard (tiles, revenue and deals-won charts, funnel with its period controls, open pipeline by stage, follow-ups, recent activity), pipeline board with drag and drop, the three tables, the three record pages with timelines, and Recently deleted.
- **Tests**: `tests/` (pytest), `frontend/src/**/*.test.ts(x)` (Vitest), `e2e/` (Playwright on the year-size data). Every end-to-end test fails on a console error or a request leaving localhost. The dashboard follow-up test waits for a follow-up group to load before it opens "Show N more", so it no longer fails now and then when the dashboard loads slowly.
- **Checked against mockup D**: Playwright screenshots of the dashboard and pipeline at 1504 px, compared with `docs/mockups/mockup-d.png`. The fixes: square follow-up checkboxes, tighter follow-up and timeline rows, follow-ups and recent activity ending level, round axis steps on the charts (`frontend/src/lib/ticks.ts`) and narrower Deals won bars. The pipeline already matched.
- **Docs reorganized for future changes** (`harness` branch): `docs/spec.md` describes the whole product as it stands and is the authority. Each change has its own folder, `docs/changes/<branch name>/`, with its `intent.md` and `plan.md`. The MVP's are in `docs/changes/mvp/`. `docs/REVIEW.md` is the review policy, and it flags code the spec doesn't describe.
- **Enforced standards** (`harness` branch): `npm run check` runs Prettier and ESLint (recommended TypeScript, React Hooks and accessibility rules) for the frontend, ruff format and ruff check for the backend, a complexity limit of 15 per function (ESLint `complexity`, ruff C901), tsc and ty, gitleaks over every branch's history and the files on disk (`.gitleaks.toml` allows only the git-ignored `.env`), and, last, `npm test` with at least 80% unit coverage for the backend and the frontend (`check:quick` runs `npm test -- --quick`, which leaves out the end-to-end tests). The frontend moved from TypeScript 7 to 6.0, because typescript-eslint needs TypeScript's JavaScript API, which 7 drops. To meet the checks: ty fixes in the backend (inserts return their id with RETURNING), `ContactForm` and `DealForm` split into smaller pieces, `autoFocus` removed (Radix still focuses the first field), the funnel's Rolling label tied to its switch, and frontend unit tests from 34 to 283. `course/` and `community_contributions/` are course material, so the code checks leave them out; gitleaks still scans them.
- **Hooks** (`harness` branch): a lefthook pre-commit hook (`lefthook.yml`, installed by `npm install` through the `prepare` script) formats the staged files with Prettier and ruff format and stages the fixes, then runs ESLint and ruff check, tsc and ty, and gitleaks on the staged changes, stopping at the first failure. It leaves out the tests, so it takes about 4 s. Two hooks for Claude Code, in `.claude/settings.json`: a Stop hook (`.claude/hooks/check-on-stop.sh`) runs `npm run check:quick` when the agent finishes a turn and sends any failures back to fix, blocking at most once in a row so it can't loop; and a PreToolUse hook (`.claude/hooks/block-env-edit.sh`) refuses edits to any file named `.env`, and any Bash command that mentions `.env`.
- **CI** (`harness` branch): `.github/workflows/ci.yml` has one job, `check`, on every push to any branch. It installs gitleaks and scans every branch's history and the files first, so a leaked secret fails the run straight away, then installs Node 26 and uv (`astral-sh/setup-uv@v10.4.2`, latest uv) and runs `npm run check:quick`. It uses no secrets.
- **Speed** (measured in `e2e/speed.spec.ts` on the year-size data): every action takes 5–150 ms against the 200 ms target, and the first load takes about 0.6 s.

## Dark mode (`dark-mode` branch): merged into `main`

From `docs/changes/dark-mode/`.

- **Done:**
  - `intent.md` and `plan.md` are agreed.
  - `docs/spec.md` already describes the product with dark mode: R25, Concerns 9 and 10, and the Colors table with light and dark values.
  - The light-mode baseline is taken: screenshots of the 9 routes in the git-ignored `tmp/dark-mode-baseline/`.
- **Review fixes to the docs:**
  - The spec names the places that fall short of 4.5:1 today and stay as they are (Concern 7). There were three at first; the build and the second review found more (below).
  - The Colors table's light figures are now on Page, as its heading says.
  - The plan adds the `@custom-variant dark` line, so shadcn/ui's `dark:` classes follow the toggle.
- **Review fix in the code, ahead of plan step 1:**
  - `frontend/src/styles/index.css` has the `@custom-variant dark` line.
  - Before it, a device set to dark turned light-mode form controls partly dark, such as the search boxes.
  - `e2e/theme.spec.ts` checks this, and light mode still matches the baseline pixel for pixel.
- **Harness improved early** (`docs/IMPROVE.md`, added on this branch), before the build rather than at Deploy:
  - two rules in `AGENTS.md`, for mistakes made more than once on this change: check a product-wide rule or figure against today's code and name its exceptions, and mark a plan step "Done" only when it exists in the branch;
  - `AGENTS.md` and `docs/REVIEW.md` now allow the spec to run ahead of the code on a change branch, until the merge.
  - Follow `docs/IMPROVE.md` again at Deploy, for what goes wrong during the build.
- **Built, all 9 plan steps:**
  - colors in `frontend/src/styles/index.css`, with one `.dark` block; the stages, components and charts use them;
  - the mode button in the top bar (`components/ThemeToggle.tsx`), with `lib/theme.ts` and the script in `index.html` that applies a saved dark choice before the first paint;
  - the toasts follow the mode;
  - at the checkpoint, the two faint chart fills were made stronger in dark mode.
- **Tests:** `lib/theme.test.ts`, `components/ThemeToggle.test.tsx`, `components/ui/sonner.test.tsx`, `styles/contrast.test.ts` (69 checks across both modes), and 7 tests in `e2e/theme.spec.ts`. `vite.config.ts` lets Vitest read `index.css` raw for the contrast test.
- **Checked:** `npm run check` passes. Light mode matches the baseline pixel for pixel on all 9 routes, with only the toggle hidden. Dark screenshots of every page are in the git-ignored `tmp/dark-mode-checkpoint/shots/`.
- **Found during the build:** a fourth light-mode contrast shortfall that predates this change, the initials on Negotiation cards (3.7:1). Concern 7 now lists it.
- **Second review, Important fixes:**
  - three more light-mode shortfalls that predate this change: Information text on the Alert tint (overdue follow-up links, 4.1:1), on a late Deals row (4.4:1) and on a table row under the mouse (4.3:1). Concern 7 lists them with the other Information text places, Concern 10 and R25 no longer give a count, and the contrast test holds them to 3:1 in light mode and 4.5:1 in dark mode;
  - the Colors section names the two fixed colors components still use: white text on the Cerulean, Raspberry and Late badge fills, and the dialogs' black backdrop.
- **Second review, the other findings and nits:**
  - `plan.md` and this file no longer have stale counts or "still to do" lines;
  - `e2e/theme.spec.ts` checks that the page opens light when storage can't be read, and that a second tab follows a switch;
  - other open tabs follow a switch (`lib/theme.ts` listens for the `storage` event), with unit tests;
  - in dark mode a card being dragged has a thin slate edge (the new `lift-edge` token), since its shadow hardly shows. Light mode still matches the baseline on all 9 routes;
  - the follow-up checkbox in dark mode shows shadcn/ui's faint slate rather than `bg-panel`. Kept, and the plan says why.
- **Checked by hand** in Chrome in dark mode, then merged into `main` with a fast-forward.
- **Harness improved at Deploy** (`docs/IMPROVE.md`):
  - `AGENTS.md`: a product-wide rule is checked everywhere it applies (for contrast, every background that holds text, tints and hover states included), and exceptions are named without a count. The earlier rule was there but was checked on Page and Panel only, so exceptions were found three times;
  - `AGENTS.md`: after updating `STATUS.md`, reread the work's lines in `plan.md` and `STATUS.md` and fix stale counts and "to do" wording (second time, so taken off "Seen once");
  - `AGENTS.md`: shadcn/ui's own `dark:` classes win over token classes, so form controls are checked in both modes (second time, after the device-setting problem, so taken off "Seen once");
  - `docs/IMPROVE.md`: run after each review round, look at what the by-hand check found, and sharpen any rule that didn't work.
- **Left for a later change:** the light-mode contrast exceptions in Concern 7.

## Subagents (`subagents` branch): in progress

Two project subagents, both on Sonnet. Harness only, so no change folder and no spec change. Each has its own hooks in its frontmatter, so they run only for that subagent. They load from the turn after the agent file changes: a subagent launched in the same turn runs without them. The project's own hooks also apply to both: `block-env-edit.sh` and the `Read(./.env)` deny. The `npm run check:quick` Stop hook doesn't, because a subagent ends with SubagentStop.

- **Done, reviewer** (`.claude/agents/reviewer.md`): reviews the branch against `docs/REVIEW.md` and reports Important findings and at most five Nits. It has Read, Grep, Glob and Bash, and no Edit or Write.
  - `.claude/hooks/reviewer-read-only.mjs` (PreToolUse, Bash) allows only read-only commands, such as `git diff`, `git log`, `git show`, `grep`, `cat` and `find`. It refuses redirects to files, command substitution, background jobs and options that write or run programs, such as `find -exec`, `sort -o` and `git diff --output`, also when shortened (`--outp`), since git and GNU tools accept any unambiguous start. It keeps `.env` unread through Bash too, which the `Read(./.env)` deny doesn't cover: it refuses any word naming a `.env` file after quotes are removed (so `.en''v` counts), any unquoted `$` or `$` in double quotes (`$'--output=x'` is `--output=x`), unquoted globs (`*`, `?`, `[`, `{`), and options that reach files git ignores: `grep -r`, `diff -r`, `rg --hidden`, `-u` or `--no-ignore`, any `rg -g` glob that doesn't start with `!` (a glob overrides rg's ignore rules), and `git --no-index`, `--untracked` or `--no-exclude-standard`. It honors quotes, and it refuses a command it can't check. A short option that takes a value ends its cluster, so `git log -SOrder` is allowed. Tested in `.claude/hooks/reviewer-read-only.test.mjs`: 20 commands it must allow and 46 it must refuse, including every bypass from the review of the first version, which let 34 of them through.
  - Edit, Write, MultiEdit and NotebookEdit are refused outright, as a backstop to the tools list.
  - Its Stop hook runs `report-headings-check.mjs` with `### Important` and `### Nits`.
  - Checked live: the hook refused `cat docs/REVIEW.md > /dev/stdout` and let `git branch --show-current` run.
- **Done, ui-check** (`.claude/agents/ui-check.md`): opens the 6 list pages and one deal, contact and organization page at 1504 px, in light and dark mode, saves a full-page screenshot of each as `.playwright-mcp/<page>-<mode>.png`, reads the console and failed requests, and reports Broken and Off brand findings against the brand skill and `docs/spec.md`. It has Read, Grep, Glob, Bash and the Playwright tools that only look, and no click, type, Edit or Write, so it changes neither code nor data.
  - `scripts/ui-check-app.mjs` starts the app for it. `start` uses the app if it answers at `localhost:5173/api/health`, or starts `npm run dev` in its own process group and waits for it. `stop` stops it only if `start` started it, and waits until its process group has exited (SIGKILL after 15 s). `status` says which. The process id and the app's log are kept in `.playwright-mcp/`. A kept id counts only while `ps` still shows that process as `npm run dev`; any other is forgotten, so a stale file after a crash or reboot never makes `stop` signal an unrelated process. If npm can't start, `start` says so and exits 1 rather than crashing. Tested in `scripts/ui-check-app.test.mjs` (4 tests, in a temporary state folder set by `UI_CHECK_APP_STATE_DIR`), and by hand: start, start again (reuses it), status, stop (ports 5173 and 8000 free), stop again (leaves it).
  - `.claude/hooks/ui-check-guard.mjs` (PreToolUse, Bash and every MCP tool) allows Bash only for the three launcher commands; the browser only at `localhost:5173` or `127.0.0.1:5173`; only the Playwright tools that look; any saved file only inside `.playwright-mcp/` (Playwright resolves a relative name against the repo root), with a name required for screenshots; and `browser_evaluate` only for the two functions that save the light or dark choice. It refuses anything it can't check. Tested in `.claude/hooks/ui-check-guard.test.mjs`: 7 calls it must allow and 14 it must refuse.
  - Edit, Write, MultiEdit and NotebookEdit are refused outright.
  - Its Stop hooks run `node scripts/ui-check-app.mjs stop` and `report-headings-check.mjs` with `### Broken` and `### Off brand`.
- **Done, shared:** `.claude/hooks/report-headings-check.mjs` (Stop, run as SubagentStop) sends a subagent back once if its report lacks the headings it is given. It reads the report from plain text or from the subagent's handback tool call. It was checked on sample transcripts and on a real reviewer transcript.
- **ui-check checked live:** it started the app, checked the 9 pages in both modes, saved 18 page screenshots and one hover screenshot in `.playwright-mcp/`, and found nothing broken. Its hook refused `git status` and `https://example.com`. It never ran `stop`, and the app was stopped afterwards, so its Stop hook ran. `git status` showed no new files. Its two small notes were not faults: thin outlines on dark-mode buttons and fields (the brand's no-outline rule is for panels), and an empty `href` on the Deals link, which is how Playwright's snapshot shows a link to the page it is on.
- **Tests:** `npm test` runs the hook and launcher tests as its Harness suite (`node --test`, 9 tests), after the frontend unit tests.
- **Known limits:** this build of Claude Code has no Grep or Glob tool, so the reviewer greps through Bash (`git grep` or `rg -t`, since `grep -r` is refused) and ui-check reads whole files. Prettier's check covers `frontend`, `e2e` and `scripts` only, so the hook files in `.claude/hooks/` aren't format-checked. Nothing pins Node, and the scripts need 20.11 or later for `import.meta.dirname`. ui-check can't click, so it doesn't check dialogs, dragging or chart point tooltips.

## Sign-in and a shared database (`multi-user` branch): in progress

From `docs/changes/multi-user/`.

- **Built, plan tasks 1 to 9:**
  - the two modes (`backend/settings.py`, `backend/run.py`), so a forgotten setting stops the app rather than opening it to everyone;
  - the token check on every `/api` request (`backend/auth.py`), and the sign-in screen and Sign out (`components/AuthGate.tsx`, `pages/SignIn.tsx`, `lib/auth.ts`);
  - Postgres as well as SQLite (`backend/db.py`), with row-level security on every table, so Supabase's own data API shows nothing;
  - dates that follow the browser's time zone, and activity times stored in UTC (`backend/clock.py`, migration `0002`);
  - every save counted and committed before it's answered (`db.record_change`), so open pages can see a teammate's change within 5 seconds (`lib/live.ts`);
  - an Edit form's save refused if someone else changed the record (`backend/edits.py`), with the typing kept (`forms/useOpenings.ts`);
  - the built frontend served by the backend, `npm start`, `.env.example` and `render.yaml`.
- **Checked on this computer:**
  - `npm run check` passes, and the backend tests also pass on Postgres 17;
  - Render's build command works in a fresh clone, and its start command stops with a clear message when the settings are missing;
  - the shared app was run for real against a throwaway Postgres over TLS, with a stand-in for Supabase's sign-in that made real ES256 tokens. Two people, in Los Angeles and Tokyo time, added, edited, moved, deleted and undid; a clashing save was refused; a second start changed nothing; 40 saves at once all landed; and it recovered when the database dropped its connections. The stand-in was a script outside the repo.
- **Fixed on the way:** typing you'd cancelled came back when you opened the same Edit form again.
- **Review fixes** (one independent review of the whole branch, which found nothing critical):
  - a page that failed to load in an outage loads by itself once the server is back (`lib/live.ts`);
  - the app won't start with any Supabase key but a publishable one, because every browser is sent it (`backend/settings.py`);
  - a database password with `@`, `/` and `?` in it can't leave part of itself in the log (`backend/db.py`);
  - Sign out is immediate with no connection, even when the token has run out (`lib/auth.ts`);
  - clearing an activity's When says "Required." instead of doing nothing (`components/Timeline.tsx`).
- **Checked by hand** in Chrome in local mode, in light and dark: adding, editing, a clashing save from a second tab, dragging, deleting, Undo, restoring, and signing out and in. The only console lines were for the saves refused on purpose.
- **Checked against Supabase** with `npm start`: the first start set up the tables and sample data, and a second changed nothing; signed out, pages show the sign-in screen and `/api` refuses; the publishable key reads and adds nothing, and sign-ups are refused; the security advisor has no errors (plan Task 10, step 2, has the details).
- **Fixed by that check:** `npm run check` failed once `npm start` had built the frontend, because a test in `tests/test_auth.py` counted on there being no build.
- **Known and left:**
  - a computer whose clock is more than about 100 seconds slow is signed out about once an hour, and loses unsaved typing;
  - on Postgres, a huge id in the address, or pasted text with a hidden NUL character, says "Something went wrong.";
  - a message under When in the Log activity form lifts that field a little above its neighbor.
- **To do:** the last part of the check against Supabase (plan Task 10, step 2), adding, editing, moving, deleting and undoing with two people signed in, which needs a second user; and putting it on Render, when the user says so.

## Seen once

Mistakes made once, kept so that `docs/IMPROVE.md` can tell when one happens a second time. When one does, turn it into a rule or a check and take it off this list.

- **dark-mode:** the first screenshot baseline used the real clock, so time fields changed between runs. Freeze the browser clock in any screenshot comparison.
- **dark-mode:** the dark checkpoint looked at still pages, so the dragged card's missing shadow was found later. At a visual checkpoint, also look at dragging, hover labels, dialogs and toasts.
- **multi-user:** new tests for the board and forms passed before the code existed, because a change to TanStack Query's cache reaches the page a tick later. Use `arrive()` from `frontend/src/test/render.tsx`, and see each test fail first.
- **multi-user:** a field's message from the server had nowhere to show, so a refused save looked like nothing happened. Give every `Field` an `error`.
- **multi-user:** a by-hand script waited for "Required." and matched hidden text instead. Look at the screenshot as well, or find the message by its id.
- **multi-user:** a test passed only because `frontend/dist` didn't exist on this computer. Point a test at its own folder, never at what a command may have left behind.
- **dark-mode:** the agent ran `python3` instead of `uv run` for a one-off doc edit, which the user's global instructions forbid.

## Where the build differs from the plan

- Files the plan didn't list: `frontend/src/forms/FormDialog.tsx` (the shared dialog, fields and save handling), `components/Segmented.tsx`, `components/DealList.tsx`, `lib/format.ts` and `lib/utils.ts`.
- `httpx2` instead of `httpx` for FastAPI's test client, as Starlette has deprecated httpx for it.
- The Deals table takes a stage filter (`/deals?stage=won`), so the board's "View all in Deals" link has somewhere to go.
- Recently deleted shows a refused restore's reason ("Restore Northwind Ltd first") up front, in place of its Restore button.
- At 1024 px the Deals table scrolls sideways inside its own panel; the page itself doesn't.
- The pipeline shows every card in a column, not the mockup's "10 more", so a card can be dropped at any place.
- When this month's revenue is low, the chart puts "In progress" beside its point rather than under it, clear of the month names.

## Next

- Push `main` and the `harness` branch, when you're ready.
- The by-hand check: use the app end to end in Chrome as a salesperson would, with the console open, including stopping and restarting `npm run dev` and running `npm run seed`.
- `oxlint` is still a frontend dev dependency, but nothing runs it now that ESLint is the lint. Remove it when you're ready.
