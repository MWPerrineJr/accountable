// Runs reviewer-read-only.mjs as Claude Code does, with the tool call as JSON on stdin, and
// checks it allows (exit 0) or blocks (exit 2) each sample command.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const HOOK = path.join(import.meta.dirname, 'reviewer-read-only.mjs')

function runHook(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } })
  return spawnSync('node', [HOOK], { input, encoding: 'utf8' })
}

const ALLOWED = [
  'git diff main...HEAD',
  'git show --stat HEAD',
  'git log --oneline -5',
  'git log -SOrder --oneline',
  'git diff --output-indicator-new=+ HEAD~1',
  'git branch --show-current',
  'git --no-pager diff HEAD~1 -- frontend',
  "git grep -n 'useState' -- '*.tsx'",
  "grep -n 'process.env' backend/main.py",
  "grep -nE 'foo|bar' docs/spec.md",
  "grep -ie 'r' docs/spec.md",
  'cat docs/REVIEW.md',
  'head -n 20 docs/spec.md | wc -l',
  "find frontend/src -name '*.test.tsx'",
  "rg -n 'useState' frontend/src",
  "rg -t ts 'useState'",
  "rg -g '!*.test.ts' 'useState'",
  'sort -t o -k 2 docs/STATUS.md',
  "grep -c 'x' docs/spec.md 2>/dev/null",
  "grep 'end$' docs/spec.md",
]

const BLOCKED = [
  // Writes a file or runs a program.
  'git diff --output=/tmp/x HEAD~1',
  'git diff --outp=/tmp/x HEAD~1',
  'git diff --ext HEAD~1',
  'sort -o /tmp/x docs/spec.md',
  'sort --outp=/tmp/x docs/spec.md',
  'find . -delete',
  'find . -execdir ls ;',
  'rg -nz foo',
  'git grep -O foo',
  'cat docs/spec.md > /tmp/x',
  'cat $(ls)',
  'git status &',
  'git commit -m x',
  'git branch -D main',
  'uniq docs/a docs/b',
  // Bash quoting the hook used not to see.
  "git diff $'--output=/tmp/x' HEAD~1",
  "sort $'-o/tmp/x' docs/spec.md",
  "find . $'-delete'",
  "find . $'-exec' ls ;",
  'cat "$HOME/x"',
  'cat $FILE',
  // Reads .env, named or not.
  'cat .env',
  "cat .en''v",
  'cat .en\\v',
  'cat ./.env.local',
  'cat .e?v',
  'cat .e*',
  'cat .[e]nv',
  'cat .{e,x}nv',
  'grep -r SECRET .',
  'grep -rn SECRET .',
  'grep --recursive SECRET .',
  'grep --rec SECRET .',
  'grep -d recurse SECRET .',
  'diff -r . /tmp',
  'rg --hidden SECRET',
  'rg -uu SECRET',
  'rg --no-ignore SECRET',
  "rg -g '.e?v' SECRET",
  "rg --glob='.e?v' SECRET",
  "rg --iglob '*' SECRET",
  "rg -ig'.e?v' SECRET",
  'git grep --untracked SECRET',
  'git grep --untr SECRET',
  'git grep --no-exclude-standard SECRET',
  'git diff --no-index a b',
]

// Each lists every command with the wrong answer, not just the first.
test('allows commands that only read', () => {
  assert.deepEqual(
    ALLOWED.filter((command) => runHook(command).status !== 0),
    [],
  )
})

test('blocks commands that write, run programs or reach .env', () => {
  assert.deepEqual(
    BLOCKED.filter((command) => runHook(command).status !== 2),
    [],
  )
})

test('blocks input it cannot read', () => {
  const { status } = spawnSync('node', [HOOK], { input: 'not json', encoding: 'utf8' })
  assert.equal(status, 2)
})
