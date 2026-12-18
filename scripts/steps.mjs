// Runs the steps of scripts/check.mjs and scripts/test.mjs, and sums them up at the end.
// The Stop hook (.claude/hooks/check-on-stop.sh) reads the headings and the summary.
import { spawn } from 'node:child_process'
import { shareComputer } from './test-runs.mjs'

const computer = shareComputer()

const sayWaiting = (reason) => () => console.log(`\nWaiting: ${reason}.`)

/** Runs one step, with its output as it comes. `ports` are for the servers it starts, if any. */
export function run({ name, command }, ports = {}) {
  console.log(`\n=== ${name}: ${command.join(' ')}\n`)
  const [program, ...args] = command
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      stdio: 'inherit',
      // Windows finds npm and npx only through a shell.
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        ACCOUNTABLE_TEST_API_PORT: ports.api,
        ACCOUNTABLE_TEST_WEB_PORT: ports.web,
      },
    })
    child.once('error', (error) => {
      console.error(error.message)
      resolve({ name, passed: false })
    })
    child.once('close', (code) => resolve({ name, passed: code === 0 }))
  })
}

/** Runs a step that can share the computer with other test runs, such as another worktree's. */
export async function runBeside(step) {
  const slot = await computer.startBusy(
    sayWaiting('another test run on this computer is running its speed tests'),
  )
  const result = await run(step, slot)
  slot.release()
  return result
}

/** Runs steps one after another while no other test run is busy, for tests that time the app. */
export async function runAlone(steps) {
  const slot = await computer.startAlone(
    sayWaiting('the speed tests need the other test runs on this computer to pause'),
  )
  const results = []
  for (const step of steps) results.push(await run(step, slot))
  slot.release()
  return results
}

/** Prints the summary and ends the process, non-zero if anything failed. */
export function finish(results, noun) {
  console.log('\n=== Summary')
  for (const { name, passed } of results) console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}`)
  const failed = results.filter((result) => !result.passed).length
  console.log(failed ? `\n${failed} of ${results.length} ${noun} failed.` : `\nAll ${noun} passed.`)
  process.exit(failed ? 1 : 0)
}
