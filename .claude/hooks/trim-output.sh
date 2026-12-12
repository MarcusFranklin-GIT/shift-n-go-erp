#!/usr/bin/env bash
# Saves tokens: noisy commands (tests, lint, build, install) only return their last 60 lines.
input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
case "$cmd" in
  *"| tail"*|*"| head"*|*"| grep"*) echo '{}'; exit 0 ;;
esac
pattern='^(pnpm (test|lint|typecheck|build|e2e|install|i)|npm (test|run|install|ci)|npx (vitest|playwright|tsc|next)|supabase (test|db reset|start))'
if [[ "$cmd" =~ $pattern ]]; then
  printf '%s' "$input" | jq --arg c "$cmd 2>&1 | tail -n 60" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", updatedInput: (.tool_input + {command: $c})}}'
else
  echo '{}'
fi
