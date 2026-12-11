// Runs every test suite, even after one fails, then exits non-zero if any failed.
// `a && b && c` would stop at the first failure and leave the later suites unrun.
// `npm test -- --quick` leaves out the end-to-end tests, for `npm run check:quick`.
import { spawnSync } from 'node:child_process'

const quick = process.argv.includes('--quick')

const SUITES = [
  ['Backend (pytest)', 'npm run test:backend'],
  ['Frontend unit (Vitest)', 'npm run test:frontend'],
  // Node expands the globs itself, so they work the same in every shell.
  ['Harness (node --test)', 'node --test ".claude/hooks/*.test.mjs" "scripts/*.test.mjs"'],
  ...(quick ? [] : [['End-to-end (Playwright)', 'npm run test:e2e']]),
]

const results = SUITES.map(([name, command]) => {
  console.log(`\n=== ${name}: ${command}\n`)
  // shell: true so the npm command resolves the same way on macOS, Linux and Windows.
  const { status } = spawnSync(command, { stdio: 'inherit', shell: true })
  return { name, passed: status === 0 }
})

console.log('\n=== Summary')
for (const { name, passed } of results) console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}`)

const failed = results.filter((r) => !r.passed).length
console.log(failed ? `\n${failed} of ${results.length} suites failed.` : '\nAll suites passed.')
process.exit(failed ? 1 : 0)
