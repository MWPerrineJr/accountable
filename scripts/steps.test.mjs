// Checks how scripts/check.mjs and scripts/test.mjs run their steps. The Stop hook
// (.claude/hooks/check-on-stop.sh) finds a failed step's output by its heading.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const STEPS = path.join(import.meta.dirname, 'steps.mjs')

/** Runs code that uses steps.mjs in a process of its own, as check.mjs and test.mjs do. */
function runWithSteps(code) {
  const script = `import { run, finish } from ${JSON.stringify(STEPS)}\n${code}`
  return spawnSync('node', ['--input-type=module', '-e', script], { encoding: 'utf8' })
}

test('a step gets its arguments as they were typed, and the ports as settings', () => {
  const print =
    'console.log(process.argv[1], process.env.ACCOUNTABLE_TEST_API_PORT, process.env.ACCOUNTABLE_TEST_WEB_PORT)'
  const { stdout } = runWithSteps(`
    const step = { name: 'Print', command: ['node', '-e', ${JSON.stringify(print)}, 'a "b" $HOME'] }
    await run(step, { api: 1, web: 2 })`)
  assert.match(stdout, /^=== Print: node /m)
  assert.match(stdout, /^a "b" \$HOME 1 2$/m)
})

test('one failure fails the run, and the steps after it still run', () => {
  const { status, stdout } = runWithSteps(`
    const results = []
    for (const [name, code] of [['Good', 0], ['Bad', 3], ['Later', 0]])
      results.push(await run({ name, command: ['node', '-e', 'process.exit(' + code + ')'] }))
    finish(results, 'checks')`)
  assert.equal(status, 1)
  assert.match(
    stdout,
    /=== Summary\nPASS {2}Good\nFAIL {2}Bad\nPASS {2}Later\n\n1 of 3 checks failed/,
  )
})

test('a run with no failures passes', () => {
  const { status, stdout } = runWithSteps(`
    finish([await run({ name: 'Good', command: ['node', '-e', '0'] })], 'suites')`)
  assert.equal(status, 0)
  assert.match(stdout, /All suites passed/)
})

test('a program that is not installed is a failure that names it', () => {
  const { status, stdout, stderr } = runWithSteps(`
    finish([await run({ name: 'Missing', command: ['no-such-program'] })], 'checks')`)
  assert.equal(status, 1)
  assert.match(stderr, /no-such-program/)
  assert.match(stdout, /FAIL {2}Missing/)
})
