// Runs ui-check-guard.mjs as Claude Code does, with the tool call as JSON on stdin, and checks
// it allows (exit 0) or blocks (exit 2) each sample call.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const HOOK = path.join(import.meta.dirname, 'ui-check-guard.mjs')
const browser = (tool, input = {}) => [`mcp__playwright__${tool}`, input]
const bash = (command) => ['Bash', { command }]

function runHook([toolName, toolInput]) {
  const input = JSON.stringify({ tool_name: toolName, tool_input: toolInput })
  return spawnSync('node', [HOOK], { input, encoding: 'utf8' })
}

const ALLOWED = [
  bash('node scripts/ui-check-app.mjs start'),
  bash('  node  scripts/ui-check-app.mjs   stop '),
  browser('browser_navigate', { url: 'http://localhost:5173/' }),
  browser('browser_navigate', { url: 'http://127.0.0.1:5173/deals/3' }),
  browser('browser_take_screenshot', { filename: '.playwright-mcp/dashboard-light.png' }),
  browser('browser_snapshot'),
  browser('browser_evaluate', {
    function: "() => localStorage.setItem('accountable-theme', 'dark')",
  }),
]

const BLOCKED = [
  bash('git status'),
  bash('node scripts/ui-check-app.mjs start; rm -rf data'),
  browser('browser_navigate', { url: 'https://example.com' }),
  browser('browser_navigate', { url: 'http://localhost:8000/api/deals' }),
  browser('browser_navigate', { url: 'http://localhost:5173@example.com/' }),
  browser('browser_navigate', { url: '/deals' }),
  browser('browser_click', { ref: 'e1' }),
  browser('browser_type', { ref: 'e1', text: 'x' }),
  browser('browser_take_screenshot', {}),
  browser('browser_take_screenshot', { filename: 'shot.png' }),
  browser('browser_take_screenshot', { filename: '.playwright-mcp/../shot.png' }),
  browser('browser_take_screenshot', { filename: '/tmp/shot.png' }),
  browser('browser_evaluate', { function: '() => fetch("/api/deals", { method: "DELETE" })' }),
  ['Read', { file_path: 'docs/spec.md' }],
]

// Each lists every call with the wrong answer, not just the first.
test('allows the launcher and looking at the app', () => {
  assert.deepEqual(
    ALLOWED.filter((call) => runHook(call).status !== 0),
    [],
  )
})

test('blocks everything else', () => {
  assert.deepEqual(
    BLOCKED.filter((call) => runHook(call).status !== 2),
    [],
  )
})
