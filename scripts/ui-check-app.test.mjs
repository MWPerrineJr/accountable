// Checks that `stop` and `status` trust a kept process id only while it is still our server.
// Each test gets its own state folder through UI_CHECK_APP_STATE_DIR, so the real
// .playwright-mcp/ and any app running there are left alone.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'

const SCRIPT = path.join(import.meta.dirname, 'ui-check-app.mjs')
let stateDir

beforeEach(() => {
  stateDir = mkdtempSync(path.join(tmpdir(), 'ui-check-app-'))
})

afterEach(() => {
  rmSync(stateDir, { recursive: true, force: true })
})

function runScript(command) {
  const env = { ...process.env, UI_CHECK_APP_STATE_DIR: stateDir }
  return spawnSync('node', [SCRIPT, command], { env, encoding: 'utf8' })
}

const pidFile = () => path.join(stateDir, 'app.pid')

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test('stop leaves the app alone when ui-check did not start it', () => {
  const { status, stdout } = runScript('stop')
  assert.equal(status, 0)
  assert.match(stdout, /didn't start the app/)
})

test('stop never signals a process that only reuses the kept id', () => {
  // Its own process group, like the server, so a wrong `stop` would kill it.
  const stranger = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' })
  try {
    writeFileSync(pidFile(), String(stranger.pid))
    const { status, stdout } = runScript('stop')
    assert.equal(status, 0)
    assert.match(stdout, /didn't start the app/)
    assert.ok(isAlive(stranger.pid), 'the unrelated process was killed')
    assert.ok(!existsSync(pidFile()), 'the stale id was kept')
  } finally {
    stranger.kill()
  }
})

test('a kept id that is not a number is forgotten', () => {
  writeFileSync(pidFile(), 'undefined')
  assert.equal(runScript('stop').status, 0)
  assert.ok(!existsSync(pidFile()))
})

test('status does not claim an app started by someone else', () => {
  writeFileSync(pidFile(), String(process.pid))
  const { stdout } = runScript('status')
  assert.doesNotMatch(stdout, /started by ui-check/)
})
