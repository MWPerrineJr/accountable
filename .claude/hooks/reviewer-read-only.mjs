#!/usr/bin/env node
// PreToolUse hook for the reviewer subagent (.claude/agents/reviewer.md): lets Bash run only
// commands that read. It splits the command into its piped and chained parts, honoring
// quotes so that `grep -E 'a|b'` stays one part, and checks each part against an allowlist.
// Anything that could write, run another command or reach outside is refused: redirects to a
// file, command substitution, background jobs, and options such as `find -exec`.
// It also keeps .env unread: any word naming it is refused, and so is anything that could reach
// it unnamed, such as an unquoted glob or $, `grep -r`, `diff -r` or `rg --hidden`.
// Exit 2 blocks the call and sends stderr back to the reviewer. Any error in this hook also
// exits 2, so a command it can't check is refused rather than let through.
import { readFileSync } from 'node:fs'

const READ_COMMANDS = new Set([
  'git',
  'grep',
  'rg',
  'ls',
  'cat',
  'head',
  'tail',
  'wc',
  'sort',
  'uniq',
  'cut',
  'diff',
  'pwd',
  'find',
])
const READ_GIT_SUBCOMMANDS = new Set([
  'diff',
  'log',
  'show',
  'status',
  'rev-parse',
  'merge-base',
  'blame',
  'ls-files',
  'ls-tree',
  'shortlog',
  'grep',
  'cat-file',
  'describe',
  'rev-list',
  'branch',
])
// Options that write a file, run another program or read files that git ignores, such as .env.
// `long` names match exactly or shortened, since git and GNU tools accept any unambiguous
// start (`--outp` for `--output`), with or without `=value`. `prefixes` match the start of a
// word, for find's `-exec` and `-execdir`. `letters` are short options, caught in a cluster
// such as `-ro`; `valueLetters` take a value, so the rest of the cluster is that value
// (`git log -SOrder` searches for "Order") and is not read as options.
const BLOCKED_OPTIONS = {
  git: {
    long: [
      '--output',
      '--ext-diff',
      '--open-files-in-pager',
      '--no-index',
      '--untracked',
      '--no-exclude-standard',
    ],
    letters: 'O',
    valueLetters: 'SGL',
  },
  sort: { long: ['--output', '--compress-program'], letters: 'o', valueLetters: 'kStT' },
  rg: {
    long: ['--pre', '--search-zip', '--hidden', '--no-ignore', '--unrestricted'],
    letters: 'z.u',
    valueLetters: 'efgmABCtTEMjrd',
  },
  grep: {
    long: ['--recursive', '--dereference-recursive', '--directories'],
    letters: 'rRd',
    valueLetters: 'efmABCD',
  },
  diff: { long: ['--recursive'], letters: 'r', valueLetters: 'CUFILSWxX' },
  find: { prefixes: ['-exec', '-ok', '-delete', '-fprint', '-fls'] },
}
// Shortest shortened long option that counts, so a bare `--` (end of options) never does.
const MIN_LONG_OPTION_LENGTH = 3
// .env, .env.local, ./.env, --file=.env, but not process.env.
const ENV_FILE = /(^|[^\w])\.env/
// Unquoted, these expand to file names the hook never sees, such as .e?v or .{e,x}nv.
const GLOB_CHARACTERS = '*?[{'
// `git branch` lists branches with these; anything else creates, renames or deletes one.
const BRANCH_LIST_OPTIONS = /^(--show-current|--list|-l|-a|--all|-r|--remotes|-v|-vv|--verbose)$/
const SAFE_REDIRECT_TARGETS = new Set(['/dev/null', '&1', '&2'])

class Refusal extends Error {}

// Splits a shell command into parts (each a list of words) at unquoted |, ||, &&, ; and
// newlines. Throws a Refusal for anything that isn't a plain read.
function splitCommand(command) {
  const scan = { command, i: 0, word: '', parts: [[]] }
  for (; scan.i < command.length; scan.i++) {
    const char = command[scan.i]
    refuseSubstitution(command, scan.i)
    if (char === "'" || char === '"') readQuoted(scan, char)
    else readUnquoted(scan, char)
  }
  endWord(scan)
  return scan.parts.filter((part) => part.length > 0)
}

// $(...) and backticks run a command, even inside double quotes.
function refuseSubstitution(command, i) {
  if (command[i] === '`' || (command[i] === '$' && command[i + 1] === '(')) {
    throw new Refusal('command substitution ($(...) or backticks) runs another command.')
  }
}

// Adds a quoted string to the current word and leaves scan.i on its closing quote.
function readQuoted(scan, quote) {
  const { command } = scan
  for (scan.i++; scan.i < command.length; scan.i++) {
    const char = command[scan.i]
    if (char === quote) return
    if (quote === '"') refuseSubstitution(command, scan.i)
    if (quote === '"' && char === '$') refuseExpansion()
    if (quote === '"' && char === '\\' && scan.i + 1 < command.length) scan.i++
    scan.word += command[scan.i]
  }
  throw new Refusal('the command has an unclosed quote.')
}

// $VAR, ${VAR} and $'...' turn into text the hook never sees: $'--output=x' is --output=x.
function refuseExpansion() {
  throw new Refusal("$ expands text the hook can't check. Put the text in single quotes.")
}

function readUnquoted(scan, char) {
  const next = scan.command[scan.i + 1]
  if (char === '$') refuseExpansion()
  if (GLOB_CHARACTERS.includes(char)) {
    throw new Refusal(`an unquoted ${char} expands to file names. Put it in single quotes.`)
  }
  if (char === '\\' && next !== undefined) {
    scan.word += next
    scan.i++
  } else if (char === ' ' || char === '\t') {
    endWord(scan)
  } else if (char === '>' || (char === '&' && next === '>')) {
    skipRedirect(scan)
  } else if (char === '<' && next === '(') {
    throw new Refusal('process substitution runs another command.')
  } else if ('|;&\n'.includes(char)) {
    endPart(scan, char, next)
  } else {
    scan.word += char
  }
}

function endWord(scan) {
  if (scan.word !== '') scan.parts[scan.parts.length - 1].push(scan.word)
  scan.word = ''
}

function endPart(scan, char, next) {
  if (char === '&' && next !== '&') {
    throw new Refusal('a lone & runs a command in the background.')
  }
  if ((char === '&' || char === '|') && next === char) scan.i++
  endWord(scan)
  scan.parts.push([])
}

// Reads past a redirect such as `2>/dev/null` or `2>&1` and leaves scan.i on its last
// character. Only redirects to /dev/null or to another output stream are allowed.
function skipRedirect(scan) {
  const { command } = scan
  if (scan.word !== '' && !/^\d+$/.test(scan.word)) {
    throw new Refusal(`"${scan.word}>" redirects output to a file.`)
  }
  let i = scan.i
  if (command[i] === '&') i++
  i++ // the >
  if (command[i] === '>') i++
  if (command[i] === '(') throw new Refusal('process substitution runs another command.')
  while (command[i] === ' ') i++
  let target = ''
  while (i < command.length && !' \t|;\n'.includes(command[i])) target += command[i++]
  if (!SAFE_REDIRECT_TARGETS.has(target)) {
    throw new Refusal(`redirecting output to "${target || '(nothing)'}" would write a file.`)
  }
  scan.i = i - 1
  scan.word = ''
}

function isBlockedOption(word, { long = [], prefixes = [], letters = '', valueLetters = '' }) {
  if (word.startsWith('--')) return isBlockedLongOption(word, long)
  if (prefixes.some((prefix) => word.startsWith(prefix))) return true
  return word.startsWith('-') && isBlockedCluster(word.slice(1), letters, valueLetters)
}

function isBlockedLongOption(word, long) {
  const name = word.split('=')[0]
  return name.length >= MIN_LONG_OPTION_LENGTH && long.some((option) => option.startsWith(name))
}

function isBlockedCluster(cluster, letters, valueLetters) {
  for (const letter of cluster) {
    if (letters.includes(letter)) return true
    if (valueLetters.includes(letter)) return false
  }
  return false
}

// The value of short option `letter` in a cluster such as `-ig*.ts`, or the next word.
function shortOptionValue(word, letter, valueLetters, nextWord) {
  if (!word.startsWith('-') || word.startsWith('--')) return undefined
  for (let i = 1; i < word.length; i++) {
    if (word[i] === letter) return word.slice(i + 1) || (nextWord ?? '')
    if (valueLetters.includes(word[i])) return undefined
  }
  return undefined
}

function rgGlob(word, nextWord) {
  const long = word.match(/^--i?glob(=(.*))?$/)
  if (long) return long[1] ? long[2] : (nextWord ?? '')
  return shortOptionValue(word, 'g', BLOCKED_OPTIONS.rg.valueLetters, nextWord)
}

// A glob given to rg overrides .gitignore and the hidden-file rule, so `rg -g '.e?v'` would
// read .env. A glob that excludes (starts with !) only narrows the search, so it's fine.
function checkRg(args) {
  args.forEach((word, i) => {
    const glob = rgGlob(word, args[i + 1])
    if (glob !== undefined && !glob.startsWith('!')) {
      throw new Refusal(
        `"rg ${word}" can search files git ignores, such as .env. ` +
          `Use rg -t <type>, or git grep <pattern> -- '<glob>'.`,
      )
    }
  })
}

function checkNoEnvFile(words) {
  const named = words.find((word) => ENV_FILE.test(word))
  if (named) throw new Refusal(`"${named}" names a .env file, which holds secrets.`)
}

function checkOptions(program, words, label = program) {
  const rule = BLOCKED_OPTIONS[program]
  const blocked = rule && words.find((word) => isBlockedOption(word, rule))
  if (blocked) {
    throw new Refusal(`"${label} ${blocked}" can write files or run other programs.`)
  }
}

function checkGit(args) {
  let i = 0
  while (args[i] === '--no-pager' || args[i] === '-C') i += args[i] === '-C' ? 2 : 1
  const subcommand = args[i]
  if (!READ_GIT_SUBCOMMANDS.has(subcommand)) {
    throw new Refusal(`"git ${subcommand ?? ''}" is not a read-only git command here.`)
  }
  const rest = args.slice(i + 1)
  checkOptions('git', rest, `git ${subcommand}`)
  if (subcommand === 'branch') checkGitBranch(rest)
}

function checkGitBranch(args) {
  const lists = args.some((arg) => arg === '--list' || arg === '-l')
  for (const arg of args) {
    if (BRANCH_LIST_OPTIONS.test(arg) || (lists && !arg.startsWith('-'))) continue
    throw new Refusal(`"git branch ${arg}" changes branches; only listing them is allowed.`)
  }
}

// `uniq in out` writes out. Numbers are values of options such as `-f 1`, not files.
function checkUniq(args) {
  const files = args.filter((arg) => !arg.startsWith('-') && !/^\d+$/.test(arg))
  if (files.length > 1) throw new Refusal('"uniq" with an output file would write it.')
}

function checkPart([program, ...args]) {
  if (!READ_COMMANDS.has(program)) {
    throw new Refusal(`"${program}" is not on the reviewer's list of read-only commands.`)
  }
  checkNoEnvFile(args)
  if (program === 'git') return checkGit(args)
  if (program === 'uniq') checkUniq(args)
  if (program === 'rg') checkRg(args)
  checkOptions(program, args)
}

function block(reason) {
  process.stderr.write(
    `Blocked: ${reason} The reviewer only reads. Bash may run ` +
      `${[...READ_COMMANDS].join(', ')}; git only with ` +
      `${[...READ_GIT_SUBCOMMANDS].join(', ')}. Use the Read, Grep and Glob tools for files.\n`,
  )
  process.exit(2)
}

function main() {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'))
    splitCommand(input.tool_input?.command ?? '').forEach(checkPart)
  } catch (error) {
    block(error instanceof Refusal ? error.message : `the hook couldn't check it (${error}).`)
  }
}

main()
