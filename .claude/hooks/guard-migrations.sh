#!/usr/bin/env bash
# Blocks edits to migrations that are already committed (append-only rule)
# and blocks writes to .env files.
input=$(cat)
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
[ -z "$path" ] && exit 0
case "$path" in
  *.env|*.env.*) echo "Blocked: never write .env files." >&2; exit 2 ;;
esac
if [[ "$path" == *supabase/migrations/*.sql ]] && git ls-files --error-unmatch "$path" >/dev/null 2>&1; then
  echo "Blocked: $path is already committed. Create a new migration with /new-migration instead." >&2
  exit 2
fi
exit 0
