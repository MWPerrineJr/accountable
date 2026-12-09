# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/intent.md`: what we're building
- `docs/TECH_STACK.md`: the stack
- `docs/STATUS.md`: what's done so far

Update `docs/STATUS.md` when you finish a piece of work

## Testing

Run `npm test` before you call any change done, and fix failures until it passes. It runs every suite, even after one fails, and exits non-zero if any test failed:

1. Backend: pytest, every `tests/test_*.py`
2. Frontend unit: Vitest, every `frontend/src/**/*.test.ts(x)`
3. End-to-end: Playwright, every `e2e/*.spec.ts`, on its own database and ports (8100, 5174)

A stray `test.only` fails the run rather than skipping the other tests. To run one suite while you work, use `npm run test:backend`, `npm run test:frontend` or `npm run test:e2e`, but finish with the full `npm test`.
