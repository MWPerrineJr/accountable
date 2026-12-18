# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

1. `docs/spec.md`: what Accountable is and does. On `main` that's the product today. On a change branch the spec is updated first, so it can describe the change before the code catches up, and they must match by the merge. Read it first, before anything else. It's the authority on the product: where another document disagrees with it, the spec wins.
2. `docs/changes/<branch name>/`: the change in progress. Each change has a folder named after its branch, with its `intent.md` (why, and what it should achieve) and its `plan.md` (how it gets built). Read only the folder for the current branch (`git branch --show-current`). The other folders are the history of past changes: don't read them. If the current branch has no folder, there's no change in progress, so work from the spec.

Also:

- `docs/TECH_STACK.md`: the stack
- `docs/STANDARDS.md`: the coding standards every change follows
- `docs/STATUS.md`: what's done so far
- `docs/REVIEW.md`: the review policy every change is checked against
- `docs/IMPROVE.md`: how to improve the harness. Follow it at Deploy, after the review fixes and before the merge

When a change alters what Accountable does, update `docs/spec.md` in the same change, so it still describes the product as it stands.

Before you write a rule or figure for the whole product into the spec or a plan, such as a contrast floor or a time limit, check it against today's code. Say what it's measured on (contrast on Page or on Panel, for example), and name any place that falls short as an exception. Check every place the rule covers, not only the usual ones: for contrast, every background that holds text, including tints, see-through fills and hover states (`grep` the `bg-` classes to list them). Name the exceptions one by one and don't give a count, which goes stale when another is found.

Mark a plan step "Done" only when what it describes exists in the branch. Write anything not built yet as a to-do, and say where anything kept out of the branch lives, such as a git-ignored file.

Update `docs/STATUS.md` when you finish a piece of work. Then reread that work's lines in `plan.md` and `STATUS.md` and fix what it made out of date, such as "to do" wording, counts and test totals.

Colors come only from the tokens in `frontend/src/styles/index.css`. The shadcn/ui files in `components/ui/` keep their own `dark:` classes, which follow the `dark` class and win over a token class passed to the component, so check any form control you change in both modes.

## Checks

Run `npm run check` before you call any change done, and fix failures until it passes. It runs every check, even after one fails, and exits non-zero if any failed:

1. Formatting: Prettier for `frontend/`, `e2e/` and `scripts/`, and `ruff format` for the backend
2. Lint: ESLint for the frontend (recommended TypeScript, React Hooks and accessibility rules), and `ruff check` for the backend
3. Complexity: at most 15 per function, through ESLint's `complexity` rule and ruff's C901
4. Types: `tsc` for the frontend, and `ty` for the backend and its tests
5. Secrets: gitleaks across every commit on every branch and the files on disk. `.gitleaks.toml` allows only the git-ignored `.env`
6. Tests: `npm test`, with unit test coverage of at least 80% for the backend and for the frontend

`npm run check:quick` runs the same checks without the end-to-end tests: its last step is `npm test -- --quick`. `npm run format` fixes the formatting. Fix what a check finds: don't weaken a rule, lower a threshold or add a disable comment without asking first.

## Testing

Give every fallback the spec states a test, such as what happens with no connection or when storage can't be read. Test it in each state it can start from, not only the easy one: "Sign out works without a connection" was tested with a good token, and failed with one that had run out.

See each new test fail for the right reason before you write the code. If the code came first, break it and see the test fail. Tests that could never fail got through twice, such as one that passed only because a folder was missing.

Use one clock in a test. If the app's clock is stopped, stamp everything the test makes, such as tokens, from that clock and not the real one, and freeze the browser's clock in a screenshot comparison. Otherwise the test fails only now and then.

After a change to the database code or its tests, run the backend tests on Postgres too. `docs/STATUS.md` has the commands. SQLite ignores a column's length, for one, and hides faults that Postgres refuses.

Always run Python with `uv run`, never `python3`, for one-off edits and scripts too. Say so in the instructions you give a subagent.

`npm test` runs every suite, even after one fails, and exits non-zero if any test failed:

1. Backend: pytest, every `tests/test_*.py`, with coverage of `backend/`
2. Frontend unit: Vitest, every `frontend/src/**/*.test.ts(x)`, with coverage of `frontend/src/`
3. Harness: `node --test`, every `scripts/*.test.mjs` and `.claude/hooks/*.test.mjs`
4. End-to-end: Playwright, every `e2e/*.spec.ts` but the speed tests, on its own database and ports
5. Speed: `tests/test_speed.py` and `e2e/speed.spec.ts`, on their own at the end

Test runs in several worktrees can go at the same time, with nothing to set. Each run takes ports no other run is using, and the speed tests wait until the other runs pause, so "Waiting:" in the output is normal. `scripts/test-runs.mjs` says how. Start tests through the npm scripts, not `npx playwright`, so they get their ports and their turn. Don't run two checks at once in the same worktree: they share its test database.

`npm run dev` isn't part of this. It uses ports 5173 and 8000 unless `ACCOUNTABLE_WEB_PORT` and `ACCOUNTABLE_API_PORT` say otherwise, so a second worktree's app needs both set.

A stray `test.only` fails the run rather than skipping the other tests. To run one suite while you work, use `npm run test:backend`, `test:frontend`, `test:harness`, `test:e2e` or `test:speed`, and put a suite's own options after `--`, such as `npm run test:e2e -- theme.spec.ts`. Finish with the full `npm run check`.
