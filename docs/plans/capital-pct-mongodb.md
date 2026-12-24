# capital-pct-mongodb: bring the company position and percentage badges to the MongoDB version

**Goal:** the work in db6c8ea, 709cd48 and merge 7e6577f (`ui/brand-refresh`), with the same behaviour and numbers, on `feature/mongodb-migration`. Original plan: `docs/plans/capital-pct.md` (arrives with the merge).
**Done when:** CP1-CP9 pass in Vitest; on `/capital` Cash + Bank = Free balance and Free balance + In cars = Total capital; badges show on `/capital`, `/investors` and `/investors/[id]`; "Use full balance" fills the whole balance; no `supabase/` folder; lint, typecheck and tests pass; both reviewers clean; screens checked in a browser; feature docs updated.
**Not in scope:** new rules, schema changes, any write path.

**Verified by reading:** both versions of every screen, service, SQL function and test named here. **Not verified** (planner has no git or shell): the conflict list, that `ui/brand-refresh` holds only these commits, and that pgTAP 00018 ever passed (`capital-pct.md` ticks it; `docs/progress.md:21` in the main checkout says "not yet run").

## 1. What the SQL returns, and the MongoDB equivalent
Both functions are owner-only, read-only and return one row. The later definition (20261228) is the one to port.

`company_capital_position()`, rupees:
| Field | SQL today | MongoDB, in paise |
| --- | --- | --- |
| free_balance | `_capital_total()`: log + active confidential | `total` of `totals()`, `capital/service.ts:121` |
| bank / cash | `_capital_bank_total()` / free - bank | `bank` of `totals()` / total - bank |
| in_cars | company contributions + expenses, live rows, live cars not Sold | `carSums`, `investors/service.ts:182` |
| total_capital, net_value | free + in_cars (always equal) | same |
| deposited | signed sum of effective category `deposit` | new log aggregation |
| withdrawn | -(signed sum of `withdrawal`) | same aggregation |
| profit | company ledger `profit_share` + log `commission` + `park_sell` | `ledgerSums` (`investors/service.ts:149`) + aggregation |
| loss | -(ledger `loss_share` + `loss_absorbed`) - log `office_expense` | same |

Effective category: a `reversal` row counts under the category of the row in `corrects_entry_id`; every other row under its own (replacement rows set that field too). Receivables, payables, car rows and transfers are not counted. Profit is **not** clamped at 0: a Park & Sell sale below the owner's price lowers it.

`investor_totals()`: `deposited, profit, loss, net_return`, summed over `investor_positions()` (live investors; profit and loss clamped per investor as in `positionsOf`); zeros with no investors.

**New code (reads only: no action, lock, schema or index)**
- `src/server/capital/position.ts`: `position(reader): Promise<CompanyCapitalPosition>`. A separate file, so `capital/service.ts` does not import the investor service (which already reaches it through the write gateway).
- `capital/service.ts`: export the existing `totals` (paise). `accounts` stays; Home uses it.
- `investors/service.ts`: `sums(reader, partyId)` = signed paise `{ profit, loss, inCars }` of any party, from `ledgerSums` + `carSums`; `totals(reader): Promise<InvestorTotals>`, added in paise before `toRupees`.
- Company id from `cars.company(reader)`. Write negations as `0 - x`: `-x` gives `-0`, which fails `toEqual(0)`.
- Pages call these inside `ownerRead`. Types `CompanyCapitalPosition` and `InvestorTotals` go in `src/lib/types.ts`.

## 2. Confidential profit: the source design does not fully hold
- Allowed (golden rule 3): it is inside free balance, total capital, net value, cash and bank. No field names it, and Profit leaves it out (CP8).
- **Breach by subtraction:** Total capital - (Deposited - Withdrawn + Net return) = confidential profit + net settled receivables/payables. All of these are cards on one page (main checkout `capital-view.tsx:102-140`), and settled amounts are on `/receivables-payables`. With none settled, the gap is the exact figure.
- Before this change it could already be worked out, but only by adding up the whole log. `capital-pct.md` asked the owner about this (its question 3); no answer is recorded. **Question 1 must be answered before step 5.**

## 3. How to integrate: git merge, after the services exist
**Recommended:** build and commit the server part (steps 1-3), then merge `ui/brand-refresh`, resolve, and drop `supabase/`. The UI files arrive exactly as built, git records the commits as merged (the next brand-refresh merge will not raise them again), and the merge commit builds. A manual port would copy about 10 clean files by hand and conflict again later.

| Files | Expected |
| --- | --- |
| `supabase/migrations/20261227*`, `20261228*`, `supabase/tests/00018*` | **Added silently, no conflict.** Must be removed by hand |
| `capital/page.tsx`, `investors/page.tsx` | Conflict: keep this branch's `ownerRead` loading, load the new data |
| `investors/investors-list.tsx`, `cars/add-car-form.tsx` | Conflict in imports only. Keep the server actions; in add-car do not bring back `toRupeeString` |
| `capital-view.tsx`, `investor-detail.tsx`, `car-detail.tsx`, `dashboard-view.tsx`, `stat-card.tsx`, `percent-badge.tsx`, `index.ts`, `paise.ts`, `paise.test.ts` | Clean, usable unchanged |
| `types.ts`, `worked-examples.md`, `fix-plan.md` | Clean if steps 1 and 3 copy the text exactly |
| `docs/features/{capital,investors,investor-detail,add-car,car-detail,home}.md`, `docs/data-model.md`, `docs/progress.md` | Likely conflicts: keep the MongoDB wording, add the new behaviour |

## 4. Tests to add first
- `src/server/capital/position.test.ts`: CP1-CP9 as one running story through the real services, ported from `supabase/tests/00018_company_position.test.sql` (main checkout). After every step compare the whole 10-field object and check both identities; port the sale payout checks (company + investor = sale price). Also: all zeros at the start; exactly these 10 keys.
- CP9 and "zeros with no investors" for `investors.totals`, in the same file.
- `src/server/test/confidential-marker.test.ts`: sweep `investors.sums`, `investors.totals` and, as a new module entry, the position's `deposited, withdrawn, profit, loss, in_cars`. List `capital.totals` under `NOT_SWEPT` as allowed. New check: a marker moves only `total_capital, free_balance, net_value` and its own account, each by exactly the marker.
- `src/server/test/parity.test.ts`: do **not** edit `parity.json` (it predates these functions). Assert against its recorded figures: free, cash and bank = `capital_accounts`; investor totals = sums of `investor_positions`. Rest of the sample story: deposited 20,00,000, withdrawn 0, profit 48,000, loss 0, in cars 2,00,000, total 20,73,000.
- Owner refusal (42501 in pgTAP) is covered by `auth/refused.test.ts`, which checks that pages read through `ownerRead`; say so in the new file's header.
- Paise helpers (`rupeesToText`, `percentOf`): their tests arrive with the merge in `src/test/paise.test.ts`; run them in step 5.

## 5. Steps
Commits: one after step 3, the merge commit after step 6, one after step 8. The main session runs git.

- [x] **0. Main session: check.** `git log --oneline feature/mongodb-migration..ui/brand-refresh` and `git diff --stat feature/mongodb-migration...ui/brand-refresh`. *Done:* only the three commits (plus any they merged) and only the files listed above. Anything else: stop and revise section 3.
- [x] **1. small-edit: examples.** Copy the section "Company capital: Position" (CP1-CP9) exactly from the main checkout into `docs/worked-examples.md` (after B12) and `docs/fix-plan.md` section 7 (after B12). *Done:* text identical to the source.
- [x] **2. test-writer: failing tests.** The three server test files in section 4. *Done:* they fail only because `position`, `sums`, `totals` are missing; `parity.json` unchanged.
- [x] **3. db-builder: services.** `src/lib/types.ts` (both types, copied exactly), `src/server/capital/{position,service}.ts`, `src/server/investors/service.ts`. *Done:* step 2 tests pass; all existing tests pass with no expectation changed; lint and typecheck clean; no float maths. Commit steps 1-3.
- [ ] **4. Main session: merge.** `git merge --no-ff --no-commit ui/brand-refresh`, then `git rm -r supabase`. *Done:* no `supabase/` folder; conflicts are those listed, any other is reported first.
- [ ] **5. ui-builder: code conflicts.** `capital/page.tsx` loads `position` and `log`; `investors/page.tsx` loads `positions` and `totals`; imports in `investors-list.tsx` and `add-car-form.tsx`; replace the SQL wording in the `InvestorTotals` comment. If question 1 is (b): leave out the Deposited, Withdrawn, Profit, Loss and Net return cards on `/capital`, and do not pass those fields to the client (props reach the browser). *Done:* no conflict markers; `rg -i supabase src/app src/lib src/components` finds nothing; `pnpm lint`, `pnpm typecheck`, `pnpm test` pass, including the paise helpers.
- [ ] **6. small-edit: docs, inside the merge.**
  - Six feature files: new behaviour, MongoDB data sources, rules, one change-log line each. `capital.md` gets the definitions from section 1; omit two source known issues that do not apply here (UTC reversal date, records older than the log). `car-detail.md`: the "Paid by" filter, worded by question 2. `investors.md`: `totals`.
  - `docs/data-model.md` (position formulas, no SQL names), `docs/security.md` (free balance and net value also include confidential profit; the outcome of question 1), `docs/progress.md`, `docs/plans/mongodb-migration-coverage.md` (CP1-CP9; 00018 to `capital/position`). If question 1 is (a): golden rule 3 in `CLAUDE.md`.
  - *Done:* no conflict markers; no doc describes SQL functions as current. The main session then makes the merge commit.
- [ ] **7. Reviews.** `profit-engine-reviewer` (section 1 formulas against 20261228, signs, paise) and `security-auditor` (`ownerRead`, confidential sweep, props sent to the browser). *Done:* no open findings; fixes go back to the agent that owns the file.
- [ ] **8. Browser check, then small-edit.** Local database at 360 px and laptop width. `pnpm db:seed` refuses a database that is not empty: use a fresh one, or ask the owner before clearing. With only the sample story:
  - Home: "Company free balance" 18,73,000. `/capital`: total 20,73,000, in cars 2,00,000, free 18,73,000, profit 48,000 (2.4%), loss 0 (0.0%), net return +48,000 (2.4%).
  - `/investors`: deposited 10,00,000, net return +40,000 (4.0%); Ravi 8.0%. `/investors/[id]` for Ravi: net return tile in the grid.
  - `/cars/new`: "Use full balance" for Ravi fills 540000.00, then hides. MH-01 "Paid by": only the company and Meena.
  - *Done:* numbers match, no label or badge is cut off, `e2e/full-flow.spec.ts` passes; "not yet checked in a browser" removed where it no longer applies.

## 6. Risks
- **Silent `supabase/` files:** the one part of the merge git will not flag. Step 4 checks it.
- **Snapshot:** the position is several reads without a shared snapshot, so a page loaded during a write can be briefly off. Same known limit as investor positions; writes re-check under locks.
- **`totals` becomes an export** that includes confidential profit. The marker test's list is the guard; only `position.ts` should import it.
- **Carried over on purpose, not fixed here:** a negative company Profit still shows in green; "Use full balance" can exceed the purchase price (the form then says how much it is over).

## Owner's decisions (2026-12-24)
1. (a) Accept: confidential profit can be worked out by subtraction on `/capital`; write it into golden rule 3 in `CLAUDE.md`.
2. (a) Limit the "Paid by" list only; the server does not enforce it.

Plan approved for building. Local commits only, no push.

## Questions for the owner
1. **Hidden confidential profit can be worked out on the Company capital page.** The page will show total capital, deposits, withdrawals, profit and loss side by side. Confidential profit is only in the total, so anyone looking at the page can subtract and find it (exactly, unless receivables or payables were settled). (a) Accept it, since only you can sign in, and write that into golden rule 3 in `CLAUDE.md`; (b) hide the Deposited, Withdrawn, Profit, Loss and Net return cards on that page, which keeps the rule but loses the percentages there (someone adding up the whole log could still find it); (c) leave confidential profit out of the total, which breaks Cash + Bank = Free balance. **Recommended: (a)** if nobody else sees your screen; otherwise (b).
2. **Who may pay a car expense?** The new version lists only the company and investors who already have money in that car, so on a company-only car no investor can be picked. That is only the list on the form: the server still accepts any investor with enough free balance, and the business rules do not mention a limit. (a) Limit the list only, exactly as in the Supabase version; (b) make it a real rule that the server refuses, with its own example and test; (c) no limit: keep this branch's list of every investor with free balance. **Recommended: (a)**, to keep this change like for like.
