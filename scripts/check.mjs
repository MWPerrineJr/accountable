// Runs every check, even after one fails, then exits non-zero if any failed.
// `npm run check:quick` passes --quick, which leaves out the end-to-end tests.
import { finish, run, runBeside } from './steps.mjs'

const quick = process.argv.includes('--quick')

const CHECKS = [
  { name: 'Prettier', command: ['npx', 'prettier', '--check', 'frontend', 'e2e', 'scripts'] },
  { name: 'ESLint', command: ['npm', 'run', 'lint', '-w', 'frontend'] },
  { name: 'ruff format', command: ['uv', 'run', 'ruff', 'format', '--check'] },
  { name: 'ruff check', command: ['uv', 'run', 'ruff', 'check'] },
  { name: 'tsc', command: ['npm', 'run', 'typecheck', '-w', 'frontend'] },
  { name: 'ty', command: ['uv', 'run', 'ty', 'check'] },
  // Every commit on every branch, then the files on disk. .gitleaks.toml allows only .env.
  {
    name: 'gitleaks (history)',
    command: ['gitleaks', 'git', '--log-opts=--all', '--no-banner', '--redact'],
  },
  { name: 'gitleaks (files)', command: ['gitleaks', 'dir', '.', '--no-banner', '--redact'] },
]
const TESTS = { name: 'Tests', command: ['npm', 'test', ...(quick ? ['--', '--quick'] : [])] }

const results = []
for (const check of CHECKS) results.push(await runBeside(check))
// Last, as the slowest. Its own summary says which suite failed. It holds no slot of its own,
// because each suite takes one, and its speed tests wait until nobody has any.
results.push(await run(TESTS))
finish(results, 'checks')
