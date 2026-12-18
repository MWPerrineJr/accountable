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
npm start       # the shared app on http://localhost:8000, as Render runs it (needs five settings in .env, below)
npm run seed    # empty the local database and fill it with sample data (asks first)
npm test        # every suite, then the speed tests on their own; it fails if any test fails; -- --quick leaves out Playwright
npm run check   # every check, then every test; check:quick leaves out the end-to-end tests
npm run format  # fix the formatting (Prettier and ruff format)
```

The first `npm run dev` creates `data/accountable.db` and fills it with sample data: 60 organizations, 200 contacts, 150 deals and about 600 activities, dated around today. `npm run seed -- --size year` gives a year's worth instead (300 organizations, 1,000 contacts, 400 deals, 3,000 activities). The end-to-end tests use their own database, `data/test.db`, and ports of their own, so they can run while `npm run dev` is open.

`npm run check` can run in several worktrees at once, with nothing to set. To run the app itself in a second worktree, give it two free ports, and start Claude Code there the same way so that ui-check finds the app:

```bash
ACCOUNTABLE_WEB_PORT=5183 ACCOUNTABLE_API_PORT=8010 npm run dev
ACCOUNTABLE_WEB_PORT=5183 ACCOUNTABLE_API_PORT=8010 claude
```

## The shared app

`npm start` and Render use Supabase for sign-in and the database. Nothing else here does.

**Already set up, from before managers could add people?** Skip this list, apart from its step 4. Then follow "Put this version on Render" below. Read its "There's no going back" before you run `npm start`, which also needs `SUPABASE_SECRET_KEY` and `MANAGER_EMAIL` in your `.env`.

**Set it up, once:**

1. In Supabase, create a project in US East, which is closest to Render's `virginia` region in `render.yaml`.
2. Under JWT signing keys, check the current key is ES256 or RS256, not the legacy shared secret. Accountable refuses tokens signed with that.
3. Under Authentication, turn off new user sign-ups and anonymous sign-ins. The publishable key is public, so otherwise anyone could make an account.
4. Under Authentication, set these four. Their names and places may differ a little.

   In the Email sign-in settings:
   - **Turn on "Require current password when changing password".** Without it, someone at a laptop that's still signed in could set a new password by asking Supabase directly, and never go through Accountable.
   - **Turn on "Secure email change".** Without it, they could move the sign-in to an email address of their own, with nobody asked at the old one.
   - **Leave "Require reauthentication when changing password" off.** It's beside the first one and looks like it. It asks for a code that Accountable can't send, so changing a password more than 24 hours after signing in would fail.

   In the multi-factor settings:
   - **Turn off the authenticator app (TOTP).** Every project starts with it on. With it on, someone at a laptop that's still signed in could add an authenticator app of their own to your sign-in. Supabase would then refuse to change your password, so you couldn't cut the laptop off that way.
5. Under Authentication, Users, choose Add user. Add the first manager, with a password and their email already confirmed. This is the only person you add in Supabase.
6. Copy `.env.example` to `.env` and fill in the five settings. It says where each one is. Take care with these:
   - `SUPABASE_PUBLISHABLE_KEY` starts with `sb_publishable_`. Every browser is sent it.
   - `SUPABASE_SECRET_KEY` starts with `sb_secret_`. Only the server may have it.
   - `MANAGER_EMAIL` is the email from step 5. Don't leave the example one there: the app would start, but nobody would be a manager.
7. Run `uv run course/check_supabase.py`. It checks the first three settings and changes nothing. The app looks at all five each time it starts. If one is missing or plainly wrong, it stops and says which.
8. Run `npm start`. The first start sets up the tables and fills them with the sample data. Later starts leave the data alone.
9. Open `http://localhost:8000` and sign in as the first manager. You should see People at the top right. If you don't see People, check `MANAGER_EMAIL` and start again: stop `npm start` with Ctrl and C, put the email from step 5 in `.env`, and run `npm start` once more.
10. Add a second manager: open People, choose Add person, and choose the role Manager. Each of you can then reset the other's password. With only one manager, a forgotten password has to be put right by hand in Supabase ("If the only manager is locked out", below).

`npm start` won't start without all five settings. `npm run dev` needs none of them.

**Who is a manager.** `MANAGER_EMAIL` only names the first one. Once there's a manager it does nothing, and roles change on the People page only. Anyone else who already has a sign-in in Supabase becomes a sales rep the first time they open Accountable.

**Add a person:** a manager opens People and chooses Add person, gives a name, an email and a role, and types their own password. Accountable then shows a temporary password, once. Pass it on yourself, because no email is sent. The new person signs in with it and chooses their own. **Remove one** there too: they're cut off at once, and the records they worked on stay. Don't add or remove people in Supabase any more, unless "If something goes wrong" or "If the only manager is locked out" says to: someone deleted there is still listed in Accountable.

### Put this version on Render

Done on 2026-12-18: the service follows `main` and runs this version. The steps stay here for a copy that still follows the older `multi-user` branch.

**There's no going back to the older version.** The first time the new version starts, it adds a table to the shared data. After that the older version won't start: it stops with "Can't locate revision identified by '0005'". Deploying this version clears that. So:

- take a copy of the data first ("Keep the data safe", below);
- do the steps in order, in one sitting;
- `npm start` on this computer counts too. Once you've run this branch against the shared data, the app on Render won't start again after its next sleep until you've done these steps.

The steps:

1. **Add the two new settings.** In Render, open the service, then Environment, and choose Add variable for each:
   - `SUPABASE_SECRET_KEY`. In Supabase it's under Settings, API Keys, Secret keys. Check that it starts with `sb_secret_`. The publishable key is a different one, which starts with `sb_publishable_` and stays in `SUPABASE_PUBLISHABLE_KEY`. The two have been mixed up before.
   - `MANAGER_EMAIL`, the first manager's email. That person needs a sign-in in Supabase already.

   Then open the save menu and choose **"Save only"**, which saves them without deploying. The other choices would deploy the older version again. Render won't ask for these two, because it asks for settings only when a service is first made, and the new version won't start without them.
2. In Supabase, check the four settings in step 4 of "Set it up": the first two on, the other two off.
3. Merge `manager-controls` into `main`, push `main` to your fork, and wait for GitHub Actions to pass.
4. In Render, change the branch from `multi-user` to `main`. There may be two places:
   - the service's Settings;
   - the Blueprint's Settings, if the service was made from a Blueprint, which has a branch of its own. If it names `multi-user`, change it there too, or its next sync could undo your change to the service. Render's guide doesn't say exactly where this is.

   Then check that the service still says `main`.
5. Deploy. If Render hasn't started by itself, choose Manual Deploy, then "Deploy latest commit".
6. Open the app, sign in as the first manager, and check that you see People. If you don't, correct `MANAGER_EMAIL` under Environment and choose "Save and deploy".
7. If there's only one manager, add a second (step 10 of "Set it up").

If it doesn't start, open Logs in Render: the message says which setting to fix. If it's "Can't locate revision identified by '0005'", Render is still running the older version, so go back to step 4.

**To make a new service on Render** instead: do "Set it up" first. Then push `main` to your fork, check GitHub Actions is turned on there, and in Render choose New, Blueprint and pick the repo and `main`. Render reads `render.yaml` and asks for the five settings.

Either way, Render then deploys each push to the branch once CI passes. On the free plan the app stops after 15 minutes with no visits, and the next visit waits about a minute.

### If a laptop is lost

Do these at once, from another device:

1. **A sales rep's laptop:** a manager opens People and chooses Reset password for that person. The laptop's open pages stop working within seconds. Give them the temporary password in person or by phone, not by email: the laptop may have their mailbox open.
2. **A manager's own laptop:** sign in on another device, open People and choose Change password. That signs out every other device. Or ask another manager to reset you. If Change password says an authenticator app was added, the laptop is still signed in: do "An authenticator app was added" under "If something goes wrong", below, then come back here for step 3.
3. **Sign out of these on every device.** Each is a way round Accountable:
   - the mailbox and the Supabase dashboard, because a recovery email from Supabase, or the dashboard itself, can change a password;
   - Render's dashboard, because it holds the secret key;
   - GitHub, because Render deploys every push to its branch, so a laptop signed in to GitHub can publish code that reads the secret key. In GitHub's settings, revoke its access tokens and SSH keys too, because they work without signing in. Do the same for any access tokens or API keys you made in Supabase or Render.

   Then turn on two-step verification for GitHub and Render, if it isn't on already.
4. **If this project was on the laptop, or the laptop was signed in to Supabase, Render or GitHub,** someone may have the secret key and the database password. First check that the latest commits on GitHub are yours, because Render would give the new key to whatever code is there. Your `.env` holds both. In Supabase, make a new secret key, delete the old one, and reset the database password. Then put the new ones in your own `.env` and in Render, where you choose "Save and deploy".

Until the reset or the change of password, whoever has the laptop can see and edit records. They can't change people or passwords, because each change asks for the password again, and five wrong ones sign the laptop out.

To be ready for it:

- Keep the four settings in step 4 of "Set it up" as they are there.
- Turn on two-step verification for the mailbox, Supabase, GitHub and Render.
- Don't save your Accountable password in a laptop's browser. Accountable asks the browser not to fill it in, but the browser may still offer.
- Before you add an email service (SMTP) to Supabase, look at recovery links again. One sets a new password without asking for the current one. Today Supabase emails them only to members of the project's Supabase organization, so the owner can be sent one and a sales rep can't. With an email service, anyone could be.

### If something goes wrong

- **You forgot your password.** A manager opens People and chooses Reset password for you. If you're the only manager, see "If the only manager is locked out", below.
- **You changed your password and got no answer.** The new one may already work, so try it first. Where Accountable asks for the current or temporary password, give the new one there too. Five wrong ones in a row sign you out.
- **A reset or a removal says "Couldn't reach the sign-in service."** Do it again until it works. Until then the person isn't cut off, even if their password has already stopped working.
- **A reset says "This person's sign-in is gone."** Someone deleted it in Supabase, so trying again won't help. On the People page, choose Remove for that person. Then add them again with the same email and role.
- **An add failed, and trying again says the email already has a sign-in.** If the person isn't listed on the People page, the first try left half of it behind. In Supabase, under Authentication, Users, delete that email. Then add them again.
- **You missed a temporary password.** Choose Reset password for that person. It gives a new one.
- **An authenticator app was added.** The message says "An authenticator app was added to this sign-in, so the password can't be changed." Supabase refuses every change of password on that sign-in from now on, so it needs replacing. If its owner didn't add the app, someone with a laptop that's still signed in may have. Do these in order:
  1. **A manager who sees this in Change password:** cut the laptop off first. Type a wrong current password, and any new password of 8 characters or more, twice, and choose Save. Each try should say "Wrong password." If it says anything else, it didn't count. The fifth in a row signs you out everywhere, the laptop included. Your password stays the same, so you can sign in again. **Someone who sees this in Choose your password** can skip this: their reset already cut the laptop off.
  2. In Supabase, check that the authenticator app is turned off (step 4 of "Set it up"), so that it can't happen again. That doesn't take away the one already there.
  3. A manager opens People, chooses Remove for that person, then adds them again with the same email and role. The form starts on Sales rep, so change it for a manager. The new sign-in has no authenticator app. You can't remove yourself, so if it's your own, ask another manager. If you're the only manager, do "If the only manager is locked out" instead.

### If the only manager is locked out

This is for the only manager, if you forgot your password or an authenticator app was added. Nobody else can reset you, so you make your sign-in again in Supabase. The organizations, deals and other records stay. Do these in order, in one sitting:

1. Check that `MANAGER_EMAIL` is the email you sign in with. On Render it's under Environment. If it isn't, correct it and choose "Save and deploy". If you use `npm start`, check it in `.env` too.
2. In Supabase, under Authentication, Users, delete your own sign-in.
3. In the same place, choose Add user. Give the same email and a new password, with the email already confirmed.
4. In Supabase, open the Table Editor, then the `people` table. Find the one row with your email, the role `manager` and an empty `removed_at`. Set its `removed_at` to the current time, written like `2026-12-17 09:30:00`, and save. Don't change or delete anything else. That row is your old sign-in. Until it's marked as removed, Accountable still counts it as a manager, so you'd come back as a sales rep. The exact time doesn't matter, only that there is one. This also cuts off any laptop that's still signed in as you.
5. Open Accountable and sign in with the new password. You should see People. If you'd already signed in, reload the page.
6. Add a second manager, so that you don't need this again.

### Looking after the data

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
  - `scripts/ui-check-app.mjs` starts the app for it. `start` uses the app if it answers at `localhost:5173/api/health` (or the port in `ACCOUNTABLE_WEB_PORT`) and is running from this folder, refuses one from another folder, such as another worktree, or starts `npm run dev` in its own process group and waits for it. `stop` stops it only if `start` started it, and waits until its process group has exited (SIGKILL after 15 s). `status` says which. The process id and the app's log are kept in `.playwright-mcp/`. A kept id counts only while `ps` still shows that process as `npm run dev`; any other is forgotten, so a stale file after a crash or reboot never makes `stop` signal an unrelated process. If npm can't start, `start` says so and exits 1 rather than crashing. Tested in `scripts/ui-check-app.test.mjs` (6 tests, in a temporary state folder set by `UI_CHECK_APP_STATE_DIR`), and by hand: start, start again (reuses it), status, stop (ports 5173 and 8000 free), stop again (leaves it).
  - `.claude/hooks/ui-check-guard.mjs` (PreToolUse, Bash and every MCP tool) allows Bash only for the three launcher commands; the browser only at `localhost` or `127.0.0.1`, on port 5173 or the one in `ACCOUNTABLE_WEB_PORT`; only the Playwright tools that look; any saved file only inside `.playwright-mcp/` (Playwright resolves a relative name against the repo root), with a name required for screenshots; and `browser_evaluate` only for the two functions that save the light or dark choice. It refuses anything it can't check. Tested in `.claude/hooks/ui-check-guard.test.mjs`: 7 calls it must allow and 14 it must refuse, then the same address on a moved port.
  - Edit, Write, MultiEdit and NotebookEdit are refused outright.
  - Its Stop hooks run `node scripts/ui-check-app.mjs stop` and `report-headings-check.mjs` with `### Broken` and `### Off brand`.
- **Done, shared:** `.claude/hooks/report-headings-check.mjs` (Stop, run as SubagentStop) sends a subagent back once if its report lacks the headings it is given. It reads the report from plain text or from the subagent's handback tool call. It was checked on sample transcripts and on a real reviewer transcript.
- **ui-check checked live:** it started the app, checked the 9 pages in both modes, saved 18 page screenshots and one hover screenshot in `.playwright-mcp/`, and found nothing broken. Its hook refused `git status` and `https://example.com`. It never ran `stop`, and the app was stopped afterwards, so its Stop hook ran. `git status` showed no new files. Its two small notes were not faults: thin outlines on dark-mode buttons and fields (the brand's no-outline rule is for panels), and an empty `href` on the Deals link, which is how Playwright's snapshot shows a link to the page it is on.
- **Tests:** `npm test` runs the hook and launcher tests as its Harness suite (`node --test`, 28 tests since the `agents` branch), after the frontend unit tests.
- **Known limits:** this build of Claude Code has no Grep or Glob tool, so the reviewer greps through Bash (`git grep` or `rg -t`, since `grep -r` is refused) and ui-check reads whole files. Prettier's check covers `frontend`, `e2e` and `scripts` only, so the hook files in `.claude/hooks/` aren't format-checked. Nothing pins Node, and the scripts need 20.11 or later for `import.meta.dirname`. ui-check can't click, so it doesn't check dialogs, dragging or chart point tooltips.

## Sign-in and a shared database (`multi-user` branch): merged into `main`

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
  - clearing an activity's When says "Required." instead of doing nothing (`crm/components/Timeline.tsx`).
- **Checked by hand** in Chrome in local mode, in light and dark: adding, editing, a clashing save from a second tab, dragging, deleting, Undo, restoring, and signing out and in. The only console lines were for the saves refused on purpose.
- **Checked against Supabase** with `npm start`: the first start set up the tables and sample data, and a second changed nothing; signed out, pages show the sign-in screen and `/api` refuses; the publishable key reads and adds nothing, and sign-ups are refused; the security advisor has no errors (plan Task 10, step 2, has the details).
- **Fixed by that check:** `npm run check` failed once `npm start` had built the frontend, because a test in `tests/test_auth.py` counted on there being no build.
- **Known and left:**
  - a computer whose clock is more than about 100 seconds slow is signed out about once an hour, and loses unsaved typing;
  - on Postgres, a huge id in the address, or pasted text with a hidden NUL character, says "Something went wrong.";
  - a message under When in the Log activity form lifts that field a little above its neighbor.
- **To do:** the last part of the check against Supabase (plan Task 10, step 2), adding, editing, moving, deleting and undoing with two people signed in, which needs a second user.

## Managers add people (`manager-controls` branch): merged into `main` and deployed

From `docs/changes/manager-controls/`.

- **Built, plan tasks 1 to 8:**
  - two roles, manager and sales rep, in a `people` table (migration `0005`). Each request looks the person up, so a removal, a reset or a new role counts on their next one (`backend/auth.py`);
  - the only file that calls Supabase's Auth API, with a stand-in for local mode (`backend/sign_ins.py`);
  - adding, editing, resetting and removing people (`backend/people.py`). Each asks for the manager's own password, and five wrong ones in a row sign that person out everywhere;
  - the Choose your password screen for someone added or reset (`components/MeGate.tsx`, `pages/ChoosePassword.tsx`), and Change password for a manager;
  - a reset or removal refuses the pages already open, and a sign-in renewed from before it;
  - the People page (`pages/People.tsx`), where a temporary password stays up until Done and Back can't lose it;
  - two new settings, `SUPABASE_SECRET_KEY` and `MANAGER_EMAIL`. The app won't start without them.
- **Leftovers from the reviews, closed** (plan Task 9, step 0):
  - a new password over 72 bytes is refused with a message of its own, before it's sent to Supabase;
  - if Supabase says the current password is wrong, so does the message, under its field;
  - a removal counts as done only if Supabase deleted the sign-in, or says the person is already gone;
  - a sign-in whose time isn't a number is refused, rather than failing;
  - the app won't start if `MANAGER_EMAIL` isn't an email address or `SUPABASE_URL` isn't `https://`;
  - Back is blocked from the moment Save is pressed.
- **Final review's findings, fixed** (plan Task 9, step 3):
  - an authenticator app added to a sign-in blocks every change of password, so the setup turns that setting off, and the app says what happened and what to do;
  - the only manager has a way back in if they forget their password ("If the only manager is locked out", above), with a test of the whole path;
  - resetting someone whose sign-in was deleted in Supabase says to remove them and add them again;
  - the guide above can be followed in order: what can't be undone comes first, GitHub is in "If a laptop is lost", and the names match Supabase's and Render's pages as they are today.
- **Checked on this computer:**
  - `npm run check` passes: 553 backend tests (97% coverage), 514 frontend unit tests (98% coverage), 9 harness tests and 69 end-to-end tests. The backend tests also pass on Postgres 17;
  - the People page, its dialogs and the Choose your password screen were looked at in light and dark mode;
  - Supabase's own Auth server (v2.197.0) was tried in throwaway containers, not against your project. A renewed sign-in keeps the time of the first one, which is how Accountable tells it's old. A reset ends every sign-in the person has. With "Require current password when changing password" on, a change without the current password is refused, and so is one with a wrong one. A recovery link isn't asked for it. A browser that's signed in can add an authenticator app with no password, and can't once that setting is off.
- **Checked by hand against Supabase** on 2026-12-17 and 18, with `npm start`'s server and a test rep, since removed (plan Task 9, Step 2, has the details). The first try found the authenticator app setting still on in the project. It's off now, and adding one is refused.
- **Deployed** to Render from `main` on 2026-12-18. The manager signed in there and saw People.
- **Known and left:**
  - if Supabase's clock is ahead of the server's, a sign-in from the last moments before a reset can keep working until it runs out, up to an hour;
  - if someone has Choose your password open in two windows side by side and chooses in one, saving in the other costs one wrong guess, and then the app opens;
  - a recovery link from Supabase sets a new password without the current one ("If a laptop is lost", above);
  - a browser may still offer to fill in a saved password, though it's asked not to;
  - Chrome may suggest a new password under "Your password". Using it there counts as a wrong guess;
  - a password manager may save a new password without the email it goes with;
  - if Supabase does what was asked but its answer is lost, Accountable saves nothing and says to try again ("If something goes wrong", above);
  - if Supabase is slow, a change to a person can take about 15 seconds to give up;
  - when a change to a person fails, the message shows in the dialog and as a toast, as in the other forms.

## Shared code out of the CRM (`prepare` branch): merged into `main` and deployed

Gets the code ready for business areas beside the CRM, such as products and company settings. It has no change folder, because the app does just what it did before.

- **Moved:** the CRM's code is in `backend/crm/` and `frontend/src/crm/`. What any area needs stays at the top level ("How the code is laid out" in the spec).
- **Split in two:** `schemas.py` and `tables.py` in the backend, and `api.ts` and its tests in the frontend. The CRM's calls to the API are now `crmApi`. `backend/seed.py` is still the command, and the CRM's sample data is in `backend/crm/sample_data.py`.
- **New tests:** `tests/test_layout.py` and `frontend/src/layout.test.ts` fail if shared code, or another area, imports an area. Each also tries wrong imports on made-up files, to show that it finds them.
- **Checked that nothing changed:** the API's description, the tables and the built styles are identical to before.
- **Checks:** every check in `npm run check` passes: 565 backend tests (97% coverage), 524 frontend unit tests (98% coverage), 9 harness tests and 69 end-to-end tests. The backend tests also pass on Postgres 17.

## Who added and changed a record (`record-who` branch): merged into `main`, not deployed yet

The intent and plan are in `docs/changes/record-who/`. It was built before products and company settings, because both need it.

- **What's new:** organization, contact and deal pages say who added the record and who last changed it, timelines say who logged each entry, and Recently deleted has a "Deleted by" column (R37).
- **For a new area:** its tables get the columns from `bookkeeping_columns()`, its saves stamp them with `who.added` and `who.changed` (`backend/who.py`), its record pages read them with `who.who_and_when`, and the page shows them with `components/WhoLine.tsx`. Its migration has to add the columns itself.
- **Migration `0006`** adds the columns as plain SQL. Alembic's `add_column` and batch mode both fail on SQLite for a column that links to another table. The migration's own note says why.
- **Checks:** every check in `npm run check` passes: 602 backend tests (97% coverage), 530 frontend unit tests (98% coverage), 9 harness tests and 70 end-to-end tests. The backend tests also pass on Postgres 17.
- **Not known for older records:** they show their dates without a name, and so does the sample data.
- **Someone with no name shows by their email,** to sales reps too. Give people names on the People page first.
- **To do, to deploy:**
  1. Take a copy of the shared data ("Keep the data safe", above). The version before this one can't start once the database has the new columns.
  2. Push `main`. Render adds the columns as it starts.
  3. Check that an old record shows its dates without a name, and that editing it names the person.

## Tests that run side by side (`agents` branch): done, not committed yet

Lets two worktrees run `npm run check` at the same time, for the two areas built next. No change folder, because the app does just what it did before.

- **Ports:** each step of a run takes a numbered slot, which gives it ports no other run is using. "Testing" in the spec says how, and the code is `scripts/test-runs.mjs`.
- **Speed tests:** the 10 backend and 4 browser speed tests are now a step of their own at the end, while no other test run is busy. The limits are the same. The backend ones no longer run under the coverage tool, which slowed them down, so they time the app alone.
- **`npm run dev`:** `ACCOUNTABLE_WEB_PORT` and `ACCOUNTABLE_API_PORT` move it. It now stops if 5173 is taken, where Vite used to move to the next port by itself.
- **ui-check** refuses an app that is running from another folder, so it can't check the wrong worktree's code. It needs `lsof` to tell, which Macs have.
- **Checks:** `npm run check` passed in two worktrees at once, twice: 594 backend tests (98% coverage; 3 more need Postgres), 10 backend speed tests, 530 frontend unit tests (98% coverage), 28 harness tests, 66 end-to-end tests and 4 browser speed tests in each. Started together, they took about 3 minutes 40 seconds. In the second go one started a minute late, and the first one's speed tests waited 64 seconds for it.
- **Known limits:** two checks at once in the *same* worktree still share its test database. `npm install` in any worktree rewrites the git pre-commit hook they all share, which is harmless: it uses the lefthook of the folder you commit from if the other is gone.

## Seen once

Mistakes made once, kept so that `docs/IMPROVE.md` can tell when one happens a second time. When one does, turn it into a rule or a check and take it off this list.

- **dark-mode:** the dark checkpoint looked at still pages, so the dragged card's missing shadow was found later. At a visual checkpoint, also look at dragging, hover labels, dialogs and toasts.
- **multi-user:** new tests for the board and forms passed before the code existed, because a change to TanStack Query's cache reaches the page a tick later. Use `arrive()` from `frontend/src/test/render.tsx`, and see each test fail first.
- **multi-user:** a field's message from the server had nowhere to show, so a refused save looked like nothing happened. Give every `Field` an `error`.
- **multi-user:** a by-hand script waited for "Required." and matched hidden text instead. Look at the screenshot as well, or find the message by its id.
- **manager-controls:** the plan listed the Supabase settings that had to be on, but not the one that had to be off: anyone signed in could add an authenticator app. For an outside service, list what a signed-in browser's own token can do there, and which settings start on.
- **manager-controls:** the docs didn't say how Supabase's Auth server behaves, so the plan guessed until late. Its own server runs in a throwaway container: try it before writing the plan.
- **manager-controls:** setup steps named dashboard pages from memory, and two names were wrong. Look them up in the service's docs, and say which the docs don't confirm.
- **record-who:** a test moved the stopped clock forward, and the app refused its sign-ins as coming from the future. Start the clock back instead, then move it on.
- **record-who:** a name added to a query that a page and its list share made the list look up names it never shows. Only an older test that counts queries caught it. Look up what only one page shows in that page's own route.

## Where the build differs from the plan

- Files the plan didn't list: `frontend/src/forms/FormDialog.tsx` (the shared dialog, fields and save handling), `components/Segmented.tsx`, `crm/components/DealList.tsx`, `lib/format.ts` and `lib/utils.ts`.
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
