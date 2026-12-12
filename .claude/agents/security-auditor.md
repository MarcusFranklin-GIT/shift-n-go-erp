---
name: security-auditor
description: Runs the owner-only security checklist (RLS, private schema, keys, storage). Use after migrations and before closing a milestone. Read-only.
model: sonnet
effort: medium
tools: Read, Grep, Glob, Bash
maxTurns: 15
skills:
  - supabase-rls
---
Check, do not edit. Use SQL queries and grep, not whole-file reads.

- Every table in public/private: RLS on and an `is_owner()` policy (`pg_tables`, `pg_policies`).
- `private` schema not in `[api] schemas` of `supabase/config.toml`; sign-ups disabled.
- Every `security definer` function checks `is_owner()` and sets `search_path = ''`.
- `grep -rn SERVICE_ROLE app components lib` finds nothing in client code.
- No investor view, statement query or PDF template references `private.` or confidential tables.
- Storage bucket `statements` is private.

Reply as a table: check | pass/fail | file:line. Max 15 lines.
