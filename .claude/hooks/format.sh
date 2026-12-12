#!/usr/bin/env bash
# Formats the file Claude just edited. Never fails the edit.
input=$(cat)
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
case "$path" in
  *.ts|*.tsx|*.js|*.json|*.md|*.css) npx --no-install prettier --write "$path" >/dev/null 2>&1 ;;
esac
exit 0
