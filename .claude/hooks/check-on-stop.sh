#!/bin/sh
# Stop hook: runs `npm run check:quick` when the agent finishes a turn. On a failure it
# blocks the stop once and sends the failures back to fix. If the agent is already
# continuing because of this hook (stop_hook_active), it lets it stop, so it can't loop.
LINES_PER_FAILURE=40

input=$(cat)
if [ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
log=$(mktemp "${TMPDIR:-/tmp}/check-quick.XXXXXX")

if npm run check:quick >"$log" 2>&1; then
  rm -f "$log"
  exit 0
fi

# check.mjs heads each check's output with "=== <name>: <command>" and ends with a
# summary of PASS/FAIL lines. Its Tests step runs `npm test`, which does the same for each
# suite, so a failed suite has its own section. Send the final summary, then the end of
# each failed section.
summary=$(awk '/^=== Summary/ { buf = "" } { buf = buf $0 "\n" } END { printf "%s", buf }' "$log")
failures=$(sed -n 's/^FAIL  //p' "$log" | while IFS= read -r name; do
  printf '\n--- %s (last %s lines)\n' "$name" "$LINES_PER_FAILURE"
  awk -v head="=== $name:" 'index($0, head) == 1 { on = 1; next } /^=== / { on = 0 } on' "$log" |
    tail -n "$LINES_PER_FAILURE"
done)

reason=$(printf 'npm run check:quick failed. Fix these before finishing.\n\n%s\n%s\n\nFull log: %s\n' \
  "$summary" "$failures" "$log")

jq -n --arg reason "$reason" '{decision: "block", reason: $reason}'
