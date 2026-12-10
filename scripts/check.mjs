// Runs every check, even after one fails, then exits non-zero if any failed.
// `npm run check:quick` passes --quick, which leaves out the end-to-end tests.
import { spawnSync } from 'node:child_process'

const quick = process.argv.includes('--quick')

const CHECKS = [
  ['Prettier', 'npx prettier --check frontend e2e scripts'],
  ['ESLint', 'npm run lint -w frontend'],
  ['ruff format', 'uv run ruff format --check'],
  ['ruff check', 'uv run ruff check'],
  ['tsc', 'npm run typecheck -w frontend'],
  ['ty', 'uv run ty check'],
  // Every commit on every branch, then the files on disk. .gitleaks.toml allows only .env.
  ['gitleaks (history)', 'gitleaks git --log-opts="--all" --no-banner --redact'],
  ['gitleaks (files)', 'gitleaks dir . --no-banner --redact'],
  ['Backend tests, with coverage', 'npm run test:backend'],
  ['Frontend unit tests, with coverage', 'npm run test:frontend'],
  ...(quick ? [] : [['End-to-end tests', 'npm run test:e2e']]),
]

const results = CHECKS.map(([name, command]) => {
  console.log(`\n=== ${name}: ${command}\n`)
  // shell: true so the commands resolve the same way on macOS, Linux and Windows.
  const { status } = spawnSync(command, { stdio: 'inherit', shell: true })
  return { name, passed: status === 0 }
})

console.log('\n=== Summary')
for (const { name, passed } of results) console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}`)

const failed = results.filter((r) => !r.passed).length
console.log(failed ? `\n${failed} of ${results.length} checks failed.` : '\nAll checks passed.')
process.exit(failed ? 1 : 0)
