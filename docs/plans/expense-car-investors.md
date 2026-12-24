# Bug: car expense "Paid by" leaves out the car's own investors

Branch `fix/expense-car-investors`. Read from the code; nothing was run and no live data was checked.

## Goal and done when
A car expense can be paid only by the company or an investor with a contribution in **that** car, and an investor only up to their free balance.
- "Paid by" lists the company (default) plus every investor with a contribution in the car, including one with ₹0 free, and shows each investor's free amount.
- The database refuses an investor who is not in the car.
- The regression tests fail before the fix and pass after. Lint, typecheck, `pnpm test` and `supabase test db` pass.

## Decisions (approved by the owner, 2026-12-24)
1. One payer per expense, no automatic splitting.
2. Payers are only the company and investors with a contribution in this car. Having only paid an expense does not count as being in the car.
3. The free-balance block stays exactly as it is, and an expense uses the investor's free balance, as today.
4. Members with ₹0 free are still listed, with their free amount visible. The save is refused with a clear message when the amount is above it.
5. The database refuses an investor who is not in the car: same function signature, new append-only migration. Editing an existing expense keeps working when its payer is not a member.
6. No new balance rule and no change to the profit-engine skill.

## Root cause
The filter is not inverted. It filters a list that has already lost the right people.
1. `src/app/(protected)/cars/[id]/page.tsx:53` loads investors from `investors_with_free_balance()`, which returns only `free_balance > 0` (`20261216000000_investor_accounts.sql:357`).
2. Money in this car lowers free balance (`20261218000000_sale_engine_v2.sql:142-144`). A fully invested member has 0 and is gone before `car-detail.tsx:54-57` filters.
3. `car_capital_summary` also counts parties with only an expense (`20261215000000_security_lockdown.sql:533`), so an outsider with an old expense is still listed.

## Findings
| Place | Today | Change |
| --- | --- | --- |
| Add expense, `expenses-section.tsx:179-187` | Company + wrongly filtered investors | Yes (step 5) |
| Edit expense, `expenses-section.tsx:140-146` | Payer fixed | No |
| `add_car_expense`, `20261223000001_capital_cash_bank_rpcs.sql:219-282` | Free-balance block (`:264-269`), but no membership check | Yes (step 3) |
| `update_car_expense`, same file `:285-352` | Free-balance check on an increase | No, so old rows keep working |
| `remove_car_expense`, `20261222000000_company_capital.sql:981` | Soft delete | No |
| Add contribution, `contributions-section.tsx:167-173` | Investors with free > 0 | List unchanged |
| Office expenses, Park & Sell | No investor payer | No |

**Sale:** already returns capital + expenses paid to whoever paid. For an investor, both leave "in cars" when the car is Sold (`20261225000000_fix_edit_car_sale.sql:158`) and only the typed share is posted (`:160-186`). For the company, contributions + expenses + share go back to Cash/Bank (`:369-388`). No change needed.

**Sold car:** add, edit and remove are hidden in the UI and blocked in SQL. No change.

## Company limit today (information only, no step)
The company is already limited, both when it funds a car and when it pays an expense.
- Triggers on `car_contributions` and `car_expenses` (`20261222000000_company_capital.sql:416-422`) call `_capital_post`, which calls `_capital_check` (`20261223000000_capital_cash_bank.sql:323, 366, 170`).
- `_capital_check` (`:106-134`) refuses anything that takes the total, Cash or Bank below 0: "Not enough company capital / cash / in bank: available ..., this needs ...". The whole save is undone.
- Raising an existing company amount is checked too. No split typed means all cash, so it can be refused for low cash while the bank has money.
- "Available" includes confidential profit (`:97`; owner's rule, fix-plan 3.5).
- Tested for funding a car (`00014_company_capital.test.sql:200-203`). No test covers a refused company car expense, though it uses the same check.

## SQL objects
New migration `supabase/migrations/20261229010000_car_expense_payer.sql`. No table, policy, grant or signature change.
- `create or replace` `add_car_expense(uuid, uuid, text, numeric, date, text, numeric, numeric)`, body copied from `20261223000001:219-282`. One addition, first inside `if v_party.kind = 'investor'`: with no `car_contributions` row for this `car_id` and `party_id` where `deleted_at is null`, raise `'% has no money in this car. Only the company or an investor in this car can pay its expenses.'`
- The free-balance block and the car-then-party lock order stay as they are (`00014:318` checks the lock).

## Worked examples
Ravi deposits 3,00,000, Meena 1,02,000, Asha 50,000. Company capital 10,00,000. KA-08 bought for 6,00,000: company 2,00,000, Ravi 3,00,000, Meena 1,00,000. "Paid by" lists the company, Ravi (₹0 free) and Meena (₹2,000 free), not Asha.
- **CE1** Ravi (0 free) pays 5,000: BLOCKED "Ravi has only ₹0.00 free". Nothing saved.
- **CE2** Meena (2,000 free) pays 5,000: BLOCKED. She pays 2,000: saved; in cars 1,02,000, free 0.
- **CE3** Asha (50,000 free, not in the car) pays 1,000: BLOCKED "Asha has no money in this car...". On a company-only car she is also BLOCKED, and the car stays `company_owned`.
- **CE4** Asha adds 10,000 to KA-08, pays 1,000, then her contribution is removed. The 1,000 row stays: it can be changed to 1,500 or 500, or removed. A new expense by Asha is BLOCKED. (Then remove the row.)
- **CE5** Company pays repairs 18,000. Cost 6,20,000, sold 7,10,000, profit 90,000, typed company 45,000, Ravi 22,500, Meena 22,500. Gets back: company 2,63,000 (2,00,000 + 18,000 + 45,000), Ravi 3,22,500 (3,00,000 + 22,500), Meena 1,24,500 (1,00,000 + 2,000 + 22,500). Sum 7,10,000. Company capital 10,45,000.

## Steps
- [x] **1. small-edit**: add CE1-CE5 and the members-only rule. Files: `docs/worked-examples.md`, `docs/fix-plan.md` (3.2 and section 7). Accept: same text in both.
- [ ] **2. test-writer**: failing pgTAP for CE1-CE5. File: new `supabase/tests/00019_car_expense_payer.test.sql`, with the clean-slate block from `00010_car_funding.test.sql:4-17`. Accept: only the CE3 and CE4 "new expense by Asha" cases fail before step 3; the rest guard today's behaviour.
- [ ] **3. db-builder**: the migration above. Accept: 00019 and the full pgTAP suite pass.
- [x] **4. test-writer**: failing UI test. File: new `src/test/car-expense-payers.test.tsx`. Mock `@/lib/supabase/server`, stub the three section components to capture props, render `await CarDetailPage({ params })`. Assert: `ExpensesSection` gets Ravi with 0 free; an expense-only outsider is not passed; `ContributionsSection` still gets only free > 0; a company-only car passes no investors. Accept: fails because Ravi is missing, not because of a mock error.
- [ ] **5. ui-builder**: the fix, in `src/app/(protected)/cars/[id]/`:
  - `page.tsx`: also load `investor_positions()` (exists; returns every investor) and add it to the error check. Keep `investors_with_free_balance()` for contributions.
  - `car-detail.tsx:53-58`: payers = `capitalSummary` investors with `Number(contributions) > 0`, with balances from the positions.
  - `money-entry.tsx:37-41`: show the free amount in the option, e.g. "Ravi (₹0.00 free)", instead of only as a hint after choosing.
  Accept: step 4 passes; lint and typecheck clean; a refused save shows the database message and keeps the drawer open.
- [ ] **6. profit-engine-reviewer**: review the steps 3 and 5 diff. Accept: no open findings.
- [ ] **7. small-edit**: `docs/features/car-detail.md` (data, rules, change log), `docs/data-model.md` (`car_expenses` row), `docs/progress.md`. Accept: they match the code.
- [ ] **8. Manual check** at `/cars/[id]`: CE1 to CE3 on screen.

## Overlap with the parallel changes
- Sale split: likely `car-detail.tsx`, possibly `page.tsx`, `docs/worked-examples.md`, `docs/fix-plan.md`, `docs/progress.md`.
- Vehicle number: `docs/fix-plan.md`, `docs/data-model.md`, `docs/progress.md`.
- At merge, check that migration timestamps and the test number `00019` are unique.

## Risks
- Old expenses paid by outsiders stay and still count at sale. The owner can remove them while the car is unsold.

## Questions for the owner
None.

---

## MongoDB version (replaces steps 2 to 8; owner chose this version on 2026-12-24)

The branch now sits on `feature/mongodb-migration`. The rules and examples CE1-CE5 are unchanged; there is no SQL. The root cause is the same: `carPage` in `src/server/cars/service.ts` sends only investors with free balance above 0, and `car-detail.tsx` filters that list by "any money in the car", which includes expense-only payers.

- `addExpense` refuses an investor with no live contribution in this car, before the free-balance check: "<name> has no money in this car. Only the company and this car's investors can pay its expenses."
- `carPage` also returns `expensePayers: InvestorFreeBalance[]`: investors with a live contribution in this car, at any balance.
- `updateExpense` and `removeExpense` are unchanged, so old rows whose payer is not in the car still work.

Steps:
- [x] M1. Server tests first, then the rule and `expensePayers` - `src/server/cars/service.ts`, `service.test.ts`
- [x] M2. Payer list - `car-detail.tsx`, `money-entry.tsx`, `src/test/car-expense-payers.test.tsx`
- [x] M3. profit-engine-reviewer on the diff; full test suite
- [x] M4. Docs - `docs/features/car-detail.md`, `docs/data-model.md`, `docs/progress.md`
