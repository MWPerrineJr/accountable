// Starts and stops the app for the ui-check subagent (.claude/agents/ui-check.md).
//   node scripts/ui-check-app.mjs start   use the running app, or start `npm run dev` and wait
//   node scripts/ui-check-app.mjs status  say whether the app answers
//   node scripts/ui-check-app.mjs stop    stop the app, only if `start` started it
// `start` keeps the server's process id and its log in the git-ignored .playwright-mcp/, so
// `stop` never touches a server someone else started.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const STATE_DIR = path.join(ROOT, '.playwright-mcp')
const PID_FILE = path.join(STATE_DIR, 'app.pid')
const LOG_FILE = path.join(STATE_DIR, 'app.log')
// Through the Vite proxy, so an answer means both the app (5173) and the API (8000) are up.
const HEALTH_URL = 'http://localhost:5173/api/health'
const START_TIMEOUT_MS = 90_000
const STOP_TIMEOUT_MS = 15_000
const POLL_INTERVAL_MS = 1_000
const LOG_LINES_ON_FAILURE = 30

async function isUp() {
  try {
    const response = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(2_000) })
    return response.ok
  } catch {
    return false
  }
}

async function waitUntilUp() {
  const deadline = Date.now() + START_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (await isUp()) return true
    await sleep(POLL_INTERVAL_MS)
  }
  return false
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Sends a signal to the whole process group. False if the group is gone.
function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal)
    return true
  } catch {
    return false
  }
}

// Stops the whole process group, so npm, concurrently, uvicorn and Vite all go, and waits
// until they have. uvicorn's reloader takes a few seconds to shut down cleanly, so it gets
// STOP_TIMEOUT_MS before anything left is killed.
async function killGroup(pid) {
  if (!signalGroup(pid, 'SIGTERM')) return
  const deadline = Date.now() + STOP_TIMEOUT_MS
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS)
    if (!signalGroup(pid, 0)) return
  }
  signalGroup(pid, 'SIGKILL')
}

function logTail() {
  if (!existsSync(LOG_FILE)) return ''
  return readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-LOG_LINES_ON_FAILURE).join('\n')
}

async function start() {
  if (await isUp()) {
    console.log('The app is already running at http://localhost:5173. Using it as it is.')
    return 0
  }
  mkdirSync(STATE_DIR, { recursive: true })
  const log = openSync(LOG_FILE, 'w')
  // detached makes the server its own process group, so `stop` can end all of it, and lets it
  // outlive this script.
  const server = spawn('npm', ['run', 'dev'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', log, log],
  })
  server.unref()
  writeFileSync(PID_FILE, String(server.pid))
  if (await waitUntilUp()) {
    console.log(
      'Started the app at http://localhost:5173. Stop it with: node scripts/ui-check-app.mjs stop',
    )
    return 0
  }
  await killGroup(server.pid)
  rmSync(PID_FILE, { force: true })
  console.error(
    `The app didn't answer within ${START_TIMEOUT_MS / 1000} s. End of its log:\n${logTail()}`,
  )
  return 1
}

async function status() {
  const up = await isUp()
  const owner = existsSync(PID_FILE) ? ', started by ui-check' : ''
  console.log(
    up ? `The app is running at http://localhost:5173${owner}.` : 'The app is not running.',
  )
  return 0
}

async function stop() {
  if (!existsSync(PID_FILE)) {
    console.log("ui-check didn't start the app, so it is left as it is.")
    return 0
  }
  await killGroup(Number(readFileSync(PID_FILE, 'utf8')))
  rmSync(PID_FILE, { force: true })
  console.log('Stopped the app that ui-check started.')
  return 0
}

const COMMANDS = { start, status, stop }
const command = COMMANDS[process.argv[2]]
if (!command) {
  console.error('Usage: node scripts/ui-check-app.mjs start|status|stop')
  process.exit(2)
}
process.exit(await command())
