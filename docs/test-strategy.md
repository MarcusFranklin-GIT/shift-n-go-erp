# Test strategy

The profit engine is tested first and hardest, because a wrong split is the most expensive bug.

| Layer | Tool | Covers | When |
| --- | --- | --- | --- |
| Profit engine (SQL) | pgTAP on local Supabase | Every example in `worked-examples.md`; payouts sum to sale price; no negative investor balance; re-run after % edit | Every pull request |
| Security (SQL) | pgTAP | Non-owner sees 0 rows everywhere; RLS on for every table; `private` schema unreachable via API; no confidential rows in investor views | Every pull request |
| Helpers (TS) | Vitest | Rupee formatting, % validation (must total 100), Park & Sell income | Every pull request |
| Screens | Playwright | Login, add car with two investors, record sale, approve statement, download PDF | Before each milestone closes |
| PDF | Snapshot test | Statement totals match the ledger for a fixed fixture | From M7 |

Not yet true: there is no PDF snapshot test, Playwright is not run in CI, and `e2e/full-flow.spec.ts` does not match the UI.

Rule: new money rule -> worked example in the docs -> failing test -> code.

## Test isolation

- Every pgTAP file starts with the clean-slate block (copy it from any file in `supabase/tests/`; search for `clean slate:`), right after `select plan(n);` and before any insert.
- It must run inside `begin ... rollback`. A test must not depend on data outside its own transaction.
- A new business table must be added to the TRUNCATE list in every file.
- Never run `supabase test db --linked`: the block would lock and truncate the remote tables inside the test transaction.
- CI also runs the suite on a seeded DB (`scripts/db/seed-sample-data.sql`, dev and CI only; it needs an empty DB).
