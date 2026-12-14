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
