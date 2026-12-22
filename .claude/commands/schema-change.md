---
description: Make one schema change (collection validator, indexes in schema.ts, pnpm db:setup, Vitest test) via db-builder
argument-hint: <snake_name> <what it should do>
---
Use the db-builder agent: change the schema for `$1` (edit `src/server/db/schema.ts`, then `pnpm db:setup`; no SQL or migrations) that does: $ARGUMENTS. Then report its summary.
