// Checks that `stop` and `status` trust a kept process id only while it is still our server.
// Each test gets its own state folder through UI_CHECK_APP_STATE_DIR, so the real
// .playwright-mcp/ and any app running there are left alone.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'

const SCRIPT = path.join(import.meta.dirname, 'ui-check-app.mjs')
const ROOT = path.resolve(import.meta.dirname, '..')
let stateDir

beforeEach(() => {
  stateDir = mkdtempSync(path.join(tmpdir(), 'ui-check-app-'))
})

afterEach(() => {
  // Only if a test went wrong and `start` really did start the app.
  runScript('stop')
  rmSync(stateDir, { recursive: true, force: true })
})

function runScript(command, settings = {}) {
  const env = { ...process.env, UI_CHECK_APP_STATE_DIR: stateDir, ...settings }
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

/** A made-up app that answers as the real one does, run from `folder` on a free port. */
async function startMadeUpApp(folder) {
  const code = `const server = require('node:http').createServer((_, res) => res.end('{}'))
    server.listen(0, 'localhost', () => console.log(server.address().port))`
  const app = spawn('node', ['-e', code], { cwd: folder, stdio: ['ignore', 'pipe', 'inherit'] })
  const [port] = await once(app.stdout, 'data')
  return { app, port: String(port).trim() }
}

test('start uses the app this folder is running, on the port it was moved to', async () => {
  const { app, port } = await startMadeUpApp(path.join(ROOT, 'frontend'))
  try {
    const { status, stdout } = runScript('start', { ACCOUNTABLE_WEB_PORT: port })
    assert.equal(status, 0)
    assert.match(stdout, new RegExp(`already running at http://localhost:${port}\\.`))
  } finally {
    app.kill()
  }
})

test("start and status say when the app is another folder's, such as another worktree", async () => {
  // The second is inside this one, as the worktrees Claude Code makes in .claude/worktrees/ are.
  for (const folder of [stateDir, path.join(ROOT, 'scripts')]) {
    const { app, port } = await startMadeUpApp(folder)
    try {
      const started = runScript('start', { ACCOUNTABLE_WEB_PORT: port })
      assert.equal(started.status, 1, `used the app in ${folder}`)
      assert.ok(started.stderr.includes(realpathSync(folder)), started.stderr)
      assert.match(started.stderr, /ACCOUNTABLE_WEB_PORT/)
      const { stdout } = runScript('status', { ACCOUNTABLE_WEB_PORT: port })
      assert.ok(stdout.includes(realpathSync(folder)), stdout)
    } finally {
      app.kill()
    }
  }
})
