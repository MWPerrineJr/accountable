# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

1. `docs/spec.md`: what Accountable is and does today. Read it first, before anything else. It's the authority on the product: where another document disagrees with it, the spec wins.
2. `docs/changes/<branch name>/`: the change in progress. Each change has a folder named after its branch, with its `intent.md` (why, and what it should achieve) and its `plan.md` (how it gets built). Read only the folder for the current branch (`git branch --show-current`). The other folders are the history of past changes: don't read them. If the current branch has no folder, there's no change in progress, so work from the spec.

Also:

- `docs/TECH_STACK.md`: the stack
- `docs/STANDARDS.md`: the coding standards every change follows
- `docs/STATUS.md`: what's done so far
- `docs/REVIEW.md`: the review policy every change is checked against

When a change alters what Accountable does, update `docs/spec.md` in the same change, so it still describes the product as it stands.

Update `docs/STATUS.md` when you finish a piece of work

## Testing

Run `npm test` before you call any change done, and fix failures until it passes. It runs every suite, even after one fails, and exits non-zero if any test failed:

1. Backend: pytest, every `tests/test_*.py`
2. Frontend unit: Vitest, every `frontend/src/**/*.test.ts(x)`
3. End-to-end: Playwright, every `e2e/*.spec.ts`, on its own database and ports (8100, 5174)

A stray `test.only` fails the run rather than skipping the other tests. To run one suite while you work, use `npm run test:backend`, `npm run test:frontend` or `npm run test:e2e`, but finish with the full `npm test`.
