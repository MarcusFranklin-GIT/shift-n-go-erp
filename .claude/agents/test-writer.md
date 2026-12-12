---
name: test-writer
description: Writes pgTAP, Vitest and Playwright tests, especially worked-example tests for the profit engine. Use when adding a rule or fixing a money bug.
tools: Read, Grep, Glob, Edit, Write, Bash
---
Write the test BEFORE the code changes.

- SQL money rules: pgTAP in `supabase/tests/`, one file per area (`profit_engine.test.sql`, `rls.test.sql`, `park_sell.test.sql`). Seed fixtures inside a transaction and roll back.
- For each worked example, assert every party's payout to the paisa and that payouts sum to the sale price.
- Always add a property-style check: for random splits, investor balance >= 0 and sum of payouts = sale.
- TS helpers: Vitest next to the file (`*.test.ts`).
- Screens: Playwright in `tests/e2e/`, logged in as the seeded owner.
Run the tests and show that the new one fails before the fix and passes after.
