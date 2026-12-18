#!/usr/bin/env node
// PreToolUse hook for the ui-check subagent (.claude/agents/ui-check.md). It keeps ui-check to
// looking at the app:
// - Bash runs only the app launcher: node scripts/ui-check-app.mjs start|status|stop.
// - The browser goes only to the app at localhost:5173, or the port in ACCOUNTABLE_WEB_PORT if
//   Claude Code was started with it, and only the Playwright tools that look are allowed.
//   Clicking and typing are not, so it can't change any data.
// - Any file a browser tool saves goes inside the git-ignored .playwright-mcp/ folder.
//   Playwright resolves a relative name against the repo root, so `x.png` would land there.
// - JavaScript in the page may only save the light or dark choice.
// Exit 2 blocks the call and sends stderr back to ui-check. Any error in this hook also exits 2.
import { readFileSync } from 'node:fs'
import path from 'node:path'

const APP_COMMANDS = new Set(
  ['start', 'status', 'stop'].map((c) => `node scripts/ui-check-app.mjs ${c}`),
)
const LOOKING_TOOLS = new Set([
  'browser_navigate',
  'browser_navigate_back',
  'browser_snapshot',
  'browser_take_screenshot',
  'browser_resize',
  'browser_hover',
  'browser_wait_for',
  'browser_console_messages',
  'browser_network_requests',
  'browser_evaluate',
  'browser_close',
])
const APP_HOSTS = new Set(['localhost', '127.0.0.1'])
const APP_PORT = process.env.ACCOUNTABLE_WEB_PORT || '5173'
const SCREENSHOT_DIR = '.playwright-mcp'
// The key matches THEME_STORAGE_KEY in frontend/src/lib/theme.ts.
const THEME_FUNCTIONS = new Set(
  ['dark', 'light'].map((mode) => `() => localStorage.setItem('accountable-theme', '${mode}')`),
)

class Refusal extends Error {}

const collapseSpaces = (text) => text.trim().replace(/\s+/g, ' ')

function checkBash({ command = '' }) {
  if (!APP_COMMANDS.has(collapseSpaces(command))) {
    throw new Refusal(
      `ui-check may only run ${[...APP_COMMANDS].join(', ')}. Use Read, Grep and Glob for files.`,
    )
  }
}

function checkFilename(filename) {
  const normal = path.posix.normalize(filename.replaceAll('\\', '/'))
  if (path.posix.isAbsolute(normal) || !normal.startsWith(`${SCREENSHOT_DIR}/`)) {
    throw new Refusal(
      `"${filename}" is outside ${SCREENSHOT_DIR}/. Save files as ${SCREENSHOT_DIR}/<name>, ` +
        `such as ${SCREENSHOT_DIR}/dashboard-light.png.`,
    )
  }
}

function checkUrl(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Refusal(`"${url}" is not a full URL. Use http://localhost:${APP_PORT}/<page>.`)
  }
  if (parsed.protocol !== 'http:' || !APP_HOSTS.has(parsed.hostname) || parsed.port !== APP_PORT) {
    throw new Refusal(`"${url}" is not the app. ui-check only opens http://localhost:${APP_PORT}.`)
  }
}

function checkBrowser(tool, input) {
  if (!LOOKING_TOOLS.has(tool)) {
    throw new Refusal(`${tool} can change the page or its data; ui-check only looks.`)
  }
  if (input.filename !== undefined) checkFilename(input.filename)
  if (tool === 'browser_take_screenshot' && !input.filename) {
    throw new Refusal(`name the screenshot: filename ${SCREENSHOT_DIR}/<page>-<mode>.png.`)
  }
  if (tool === 'browser_navigate') checkUrl(input.url ?? '')
  if (tool === 'browser_evaluate' && !THEME_FUNCTIONS.has(collapseSpaces(input.function ?? ''))) {
    throw new Refusal(`browser_evaluate may only run one of: ${[...THEME_FUNCTIONS].join(' or ')}.`)
  }
}

function main() {
  try {
    const { tool_name: toolName = '', tool_input: input = {} } = JSON.parse(readFileSync(0, 'utf8'))
    if (toolName === 'Bash') return checkBash(input)
    const browserTool = toolName.match(/^mcp__playwright__(.+)$/)?.[1]
    if (browserTool) return checkBrowser(browserTool, input)
    throw new Refusal(`${toolName} is not one of ui-check's tools.`)
  } catch (error) {
    const reason =
      error instanceof Refusal ? error.message : `the hook couldn't check it (${error}).`
    process.stderr.write(`Blocked: ${reason}\n`)
    process.exit(2)
  }
}

main()
