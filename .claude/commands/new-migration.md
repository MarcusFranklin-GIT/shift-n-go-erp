---
description: Create a new Supabase migration with RLS, audit trigger and a pgTAP test
argument-hint: <short_snake_name> <what it should do>
---
Use the db-architect agent to create a new migration named `$1` that does: $ARGUMENTS

Steps:
1. `supabase migration new $1`
2. Write the SQL following CLAUDE.md golden rules (RLS + `is_owner()` policy, audit trigger, numeric(14,2)).
3. Add/extend a pgTAP test.
4. `supabase db reset && supabase test db`
5. Summarise tables/functions added and test results.
