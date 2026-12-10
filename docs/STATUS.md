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
npm run dev     # backend on :8000, app on http://localhost:5173
npm run seed    # empty the database and fill it with sample data (asks first)
npm test        # pytest, then Vitest, then Playwright; all three run, and it fails if any test fails; -- --quick leaves out Playwright
npm run check   # every check, then every test; check:quick leaves out the end-to-end tests
npm run format  # fix the formatting (Prettier and ruff format)
```

The first `npm run dev` creates `data/accountable.db` and fills it with sample data: 60 organizations, 200 contacts, 150 deals and about 600 activities, dated around today. `npm run seed -- --size year` gives a year's worth instead (300 organizations, 1,000 contacts, 400 deals, 3,000 activities). The end-to-end tests use their own database, `data/test.db`, on ports 8100 and 5174, so they can run while `npm run dev` is open.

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

## Dark mode (`dark-mode` branch): built, not merged

From `docs/changes/dark-mode/`.

- **Done:**
  - `intent.md` and `plan.md` are agreed.
  - `docs/spec.md` already describes the product with dark mode: R25, Concerns 9 and 10, and the Colors table with light and dark values.
  - The light-mode baseline is taken: screenshots of the 9 routes in the git-ignored `tmp/dark-mode-baseline/`.
- **Review fixes to the docs:**
  - The spec names three places that fall short of 4.5:1 today and stay as they are (Concern 7).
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
- **Tests:** `lib/theme.test.ts`, `components/ThemeToggle.test.tsx`, `components/ui/sonner.test.tsx`, `styles/contrast.test.ts` (62 pairs in both modes), and 5 tests in `e2e/theme.spec.ts`. `vite.config.ts` lets Vitest read `index.css` raw for the contrast test.
- **Checked:** `npm run check` passes. Light mode matches the baseline pixel for pixel on all 9 routes, with only the toggle hidden. Dark screenshots of every page are in the git-ignored `tmp/dark-mode-checkpoint/shots/`.
- **Found during the build:** a fourth light-mode contrast shortfall that predates this change, the initials on Negotiation cards (3.7:1). Concern 7 now lists it.
- **Next:** the by-hand check in dark mode (dialogs, toasts, dragging on the board, chart hover labels), the review, then `docs/IMPROVE.md` at Deploy, then the merge.

## Seen once

Mistakes made once, kept so that `docs/IMPROVE.md` can tell when one happens a second time. When one does, turn it into a rule or a check and take it off this list.

- **dark-mode:** the first screenshot baseline used the real clock, so time fields changed between runs. Freeze the browser clock in any screenshot comparison.
- **dark-mode:** Tailwind v4's `dark:` follows the device setting unless `@custom-variant dark` ties it to a class.
- **dark-mode:** `docs/STATUS.md` wasn't updated after a finished phase. `AGENTS.md` already asks for it.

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
