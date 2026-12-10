#!/bin/sh
# PreToolUse hook: refuses any change to a file named .env, which holds this computer's
# own keys. File tools are checked by path; Bash by any mention of .env as a whole word,
# since `echo x >> .env` or `sed -i` would otherwise get round it. .env.example and
# .env.test are other files and stay editable.
input=$(cat)

file_path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.notebook_path // empty')
command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')

block() {
  echo "Blocked: $1 .env holds this computer's own keys; ask the user to change it themselves." >&2
  exit 2
}

if [ -n "$file_path" ] && [ "$(basename "$file_path")" = ".env" ]; then
  block "editing $file_path is not allowed."
fi

# .env not preceded or followed by a filename character: matches `.env`, `./.env`,
# `frontend/.env`, but not `.env.example` or `foo.env`.
if [ -n "$command" ] && printf '%s' "$command" | grep -Eq '(^|[^A-Za-z0-9_.-])\.env($|[^A-Za-z0-9_.-])'; then
  block "Bash commands that mention .env are not allowed."
fi

exit 0
