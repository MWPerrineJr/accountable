// Starts and stops the app for the ui-check subagent (.claude/agents/ui-check.md).
//   node scripts/ui-check-app.mjs start   use the running app, or start `npm run dev` and wait
//   node scripts/ui-check-app.mjs status  say whether the app answers
//   node scripts/ui-check-app.mjs stop    stop the app, only if `start` started it
// `start` keeps the server's process id and its log in the git-ignored .playwright-mcp/, so
// `stop` never touches a server someone else started. A kept id counts only while it is still
// that `npm run dev`: after a crash or reboot the same number can belong to anything.
// The app answers at port 5173, or the one in ACCOUNTABLE_WEB_PORT. An app there that another
// folder is running, such as another worktree, is refused: it would show the wrong code.
// UI_CHECK_APP_STATE_DIR moves that folder, so the tests never touch the real one.
import { spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const STATE_DIR = process.env.UI_CHECK_APP_STATE_DIR ?? path.join(ROOT, '.playwright-mcp')
const PID_FILE = path.join(STATE_DIR, 'app.pid')
const LOG_FILE = path.join(STATE_DIR, 'app.log')
const WEB_PORT = process.env.ACCOUNTABLE_WEB_PORT || '5173'
const APP_URL = `http://localhost:${WEB_PORT}`
// Through the Vite proxy, so an answer means both the app and the API are up.
const HEALTH_URL = `${APP_URL}/api/health`
const START_TIMEOUT_MS = 90_000
const STOP_TIMEOUT_MS = 15_000
const POLL_INTERVAL_MS = 1_000
const LOG_LINES_ON_FAILURE = 30
// npm names its process after the command it runs, so `ps` shows the server as this.
const SERVER_COMMAND = 'npm run dev'

async function isUp() {
  try {
    const response = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(2_000) })
    return response.ok
  } catch {
    return false
  }
}

// The folder the app on WEB_PORT is running from, or undefined if lsof can't say.
function appFolder() {
  const lsof = (...args) => spawnSync('lsof', args, { encoding: 'utf8' }).stdout ?? ''
  const pid = lsof('-nP', '-t', `-iTCP:${WEB_PORT}`, '-sTCP:LISTEN').split('\n')[0]
  if (!pid) return undefined
  // -F prints one field a line, each after its letter, and n is the name.
  const fields = lsof('-a', '-p', pid, '-d', 'cwd', '-Fn').split('\n')
  return fields.find((field) => field.startsWith('n'))?.slice(1)
}

// Why ui-check can't use the app that's running, or undefined if it's this folder's own.
function notOurs() {
  const folder = appFolder()
  // npm runs Vite in frontend/. Only that exact folder will do, because a worktree can be inside
  // this one, such as in .claude/worktrees/.
  if (folder === path.join(realpathSync(ROOT), 'frontend')) return undefined
  return folder
    ? `The app at ${APP_URL} is running from another folder: ${folder}.`
    : `Couldn't tell which folder the app at ${APP_URL} is running from.`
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

// The process id that `start` kept, if it is still our server, else undefined. A kept id that
// isn't is forgotten, so nothing ever signals a process that only reuses the number.
function savedServerPid() {
  if (!existsSync(PID_FILE)) return undefined
  const pid = Number(readFileSync(PID_FILE, 'utf8'))
  if (Number.isInteger(pid) && pid > 0 && isOurServer(pid)) return pid
  rmSync(PID_FILE, { force: true })
  return undefined
}

function isOurServer(pid) {
  const { stdout } = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  return stdout.trim() === SERVER_COMMAND && signalGroup(pid, 0)
}

// Resolves once npm is running, or rejects if it can't start, such as when npm isn't installed.
function spawnServer(log) {
  return new Promise((resolve, reject) => {
    // detached makes the server its own process group, so `stop` can end all of it, and lets it
    // outlive this script.
    const server = spawn('npm', ['run', 'dev'], {
      cwd: ROOT,
      detached: true,
      stdio: ['ignore', log, log],
    })
    server.once('error', reject)
    server.once('spawn', () => {
      server.unref()
      resolve(server)
    })
  })
}

function logTail() {
  if (!existsSync(LOG_FILE)) return ''
  return readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-LOG_LINES_ON_FAILURE).join('\n')
}

async function start() {
  const savedPid = savedServerPid()
  if (await isUp()) {
    const problem = notOurs()
    if (problem) {
      console.error(
        `${problem} Stop it, or start Claude Code in this folder with ACCOUNTABLE_WEB_PORT and ACCOUNTABLE_API_PORT set to free ports.`,
      )
      return 1
    }
    console.log(`The app is already running at ${APP_URL}. Using it as it is.`)
    return 0
  }
  // Ours but not answering, such as from a `start` that was cut short: start afresh.
  if (savedPid) await killGroup(savedPid)
  rmSync(PID_FILE, { force: true })
  mkdirSync(STATE_DIR, { recursive: true })
  let server
  try {
    server = await spawnServer(openSync(LOG_FILE, 'w'))
  } catch (error) {
    console.error(`Couldn't start ${SERVER_COMMAND}: ${error.message}`)
    return 1
  }
  // Kept before the app answers, so that `stop` can still end a `start` that is cut short.
  writeFileSync(PID_FILE, String(server.pid))
  if (await waitUntilUp()) {
    console.log(`Started the app at ${APP_URL}. Stop it with: node scripts/ui-check-app.mjs stop`)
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
  if (!(await isUp())) {
    console.log('The app is not running.')
    return 0
  }
  const owner = savedServerPid() ? ', started by ui-check' : ''
  console.log(notOurs() ?? `The app is running at ${APP_URL}${owner}.`)
  return 0
}

async function stop() {
  const pid = savedServerPid()
  if (!pid) {
    console.log("ui-check didn't start the app, so it is left as it is.")
    return 0
  }
  await killGroup(pid)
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
