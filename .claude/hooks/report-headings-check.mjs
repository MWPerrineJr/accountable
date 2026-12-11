#!/usr/bin/env node
// Stop hook for subagents, run as SubagentStop: checks that the final report has the headings
// given as arguments, such as `"### Important" "### Nits"` for the reviewer. If one is missing
// it sends the subagent back once to fix the format. If the subagent is already continuing
// because of this hook (stop_hook_active), or the report can't be found, it lets it stop, so it
// can't loop or block the work.
import { readFileSync } from 'node:fs'

const REQUIRED_HEADINGS = process.argv.slice(2)

// A subagent hands its report back either as plain text or through a SubagentHandback tool
// call, whose `message` holds the report.
function reportText(content) {
  if (!Array.isArray(content)) return ''
  return content
    .map((block) => {
      if (block.type === 'text') return block.text
      if (block.type === 'tool_use' && block.name === 'SubagentHandback') {
        return block.input?.message ?? ''
      }
      return ''
    })
    .join('\n')
    .trim()
}

// The report in the last assistant message that has one, or '' if there is none.
function lastReport(transcriptPath) {
  let lines
  try {
    lines = readFileSync(transcriptPath, 'utf8').trim().split('\n')
  } catch {
    return ''
  }
  for (const line of lines.reverse()) {
    let entry
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const report = entry.type === 'assistant' ? reportText(entry.message?.content) : ''
    if (report) return report
  }
  return ''
}

function main() {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  if (input.stop_hook_active || REQUIRED_HEADINGS.length === 0) return
  const report = input.last_assistant_message || lastReport(input.agent_transcript_path)
  if (!report) return
  const missing = REQUIRED_HEADINGS.filter((heading) => !report.includes(heading))
  if (missing.length === 0) return
  const reason =
    `Your report is missing ${missing.join(' and ')}. Give the final report again with the ` +
    `headings ${REQUIRED_HEADINGS.join(', ')}, as your instructions say, writing "None" under ` +
    "a heading with no findings. Don't run anything else."
  process.stdout.write(JSON.stringify({ decision: 'block', reason }))
}

main()
