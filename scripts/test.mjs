// Runs every test suite, even after one fails, then exits non-zero if any failed.
//   node scripts/test.mjs                  every suite (`npm test`)
//   node scripts/test.mjs --quick          without the tests that need a browser
//   node scripts/test.mjs <suite> [args]   one suite, such as `npm run test:e2e -- theme.spec.ts`
// The speed tests come last and run while no other test run on this computer is busy, such as
// one in another worktree. scripts/test-runs.mjs says how.
import { finish, runAlone, runBeside } from './steps.mjs'

const PLAYWRIGHT = ['npx', 'playwright', 'test', '-c', 'e2e/playwright.config.ts']

const SUITES = {
  backend: {
    name: 'Backend (pytest)',
    command: [
      ...['uv', 'run', 'pytest', '--ignore=tests/test_speed.py'],
      ...['--cov', '--cov-report=term'],
    ],
  },
  frontend: {
    name: 'Frontend unit (Vitest)',
    command: ['npm', 'run', 'test', '-w', 'frontend', '--'],
  },
  harness: {
    name: 'Harness (node --test)',
    // Node expands the globs itself, so they work the same in every shell.
    command: ['node', '--test', '.claude/hooks/*.test.mjs', 'scripts/*.test.mjs'],
  },
  e2e: { name: 'End-to-end (Playwright)', command: [...PLAYWRIGHT, '--project=main'] },
}
const BACKEND_SPEED = {
  name: 'Backend speed (pytest)',
  command: ['uv', 'run', 'pytest', 'tests/test_speed.py'],
}
const BROWSER_SPEED = {
  name: 'Browser speed (Playwright)',
  command: [...PLAYWRIGHT, '--project=speed'],
}

async function runEverySuite({ quick }) {
  const { e2e, ...quickSuites } = SUITES
  const results = []
  for (const suite of [...Object.values(quickSuites), ...(quick ? [] : [e2e])]) {
    results.push(await runBeside(suite))
  }
  return [...results, ...(await runAlone([BACKEND_SPEED, ...(quick ? [] : [BROWSER_SPEED])]))]
}

async function runOneSuite(suite, args) {
  if (suite === 'speed') return runAlone([BACKEND_SPEED, BROWSER_SPEED])
  const { name, command } = SUITES[suite]
  return [await runBeside({ name, command: [...command, ...args] })]
}

const [first, ...args] = process.argv.slice(2)
const isSuite = first === 'speed' || Object.hasOwn(SUITES, first ?? '')
if (first && first !== '--quick' && !isSuite) {
  console.error(
    `Usage: node scripts/test.mjs [--quick | ${Object.keys(SUITES).join(' | ')} | speed]`,
  )
  process.exit(2)
}
const results = isSuite
  ? await runOneSuite(first, args)
  : await runEverySuite({ quick: first === '--quick' })
finish(results, 'suites')
