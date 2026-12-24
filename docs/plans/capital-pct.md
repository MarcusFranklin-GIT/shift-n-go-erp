# capital-pct: correct the company position and show profit/loss percentages as corner badges

Branch `feature/company-capital` (this worktree). Fixes commit db6c8ea. Later merged into `ui/brand-refresh`, so keep `stat-card.tsx` edits small. Out of scope: MongoDB branch, new card styling.

**Done when:** CP1-CP9 pass in pgTAP; Cash + Bank = Free balance and Free balance + In cars = Total capital on `/capital`; "Use full balance" fills the whole balance; profit, loss and net return show a corner badge on `/capital`, `/investors`, `/investors/[id]` and in the investor table; feature docs updated; lint, typecheck, vitest and `supabase test db` green.

## Root causes (checked in source)
| # | Bug | Where | Cause |
| --- | --- | --- | --- |
| 1 | Button fills 1/100th | `src/app/(protected)/cars/add-car-form.tsx:193` | `fromPaise()` expects paise; `free_balance` is rupees |
| 2 | Free balance too low; total and net value omit car money | `supabase/migrations/20261227000000_company_capital_position.sql:108-111` | `_capital_total()` already has company car money taken out by the contribution and expense triggers (example C2), so it *is* the free balance. The function calls it the total and subtracts `in_cars` again |
| 3 | Reversed entries still count | same file `:40-47`, `:58-62`, `:73-77` | Filters on `category`; reversing rows have category `reversal` and point to the original through `corrects_entry_id` |
| 4 | Loss grows on every sale edit | same file `:67-71` | `sum(abs())` also adds the reversing rows `edit_car_sale` writes. `investor_position()` sums signed amounts first |
| 5 | Receivables and payables counted | same file `:61`, `:76` | Now excluded (owner's decision) |
| 6 | Float maths in JS | `investors-list.tsx:28-37`, `investor-detail.tsx:32-36`, `capital-view.tsx:41-43,130-132` | `Number()` sums and differences; `pct` written three times |

## Definitions (same as `investor_position`)
- free = `_capital_total()` = cash + bank. total capital = net value = free + in cars. in cars = company contributions + expenses on cars not Sold.
- "Effective category" of a `capital_entries` row = the corrected row's category when the row is a `reversal`, else its own. Only `reversal` rows look through `corrects_entry_id`: replacement rows also set it. Always sum **signed** amounts.
- deposited = net of `deposit`. withdrawn = -(net of `withdrawal`).
- profit = net company ledger `profit_share` + net `commission` + net `park_sell`.
- loss = -(net company ledger `loss_share` + `loss_absorbed`) - (net `office_expense`).
- net return = profit - loss. Percentages = value / deposited, one decimal; no badge when deposited is 0.

Home's "Company capital" tile shows `company_capital_accounts().total`, which is the **free** balance. After the fix, `/capital` "Total capital" is higher whenever company money is in cars, so the Home label must change (Q1).

## SQL objects
New migration `supabase/migrations/20261228000000_fix_company_capital_position.sql`. Do not edit 20261227.
- `company_capital_position()`: `create or replace`, same 10 columns in the same order, still `security definer`, `stable`, `is_owner()` first. Re-state revoke from `public, anon` and grant to `authenticated`.
- New `investor_totals()` returns `(deposited, profit, loss, net_return numeric)`: one row, sums over `investor_positions()`, zeros when there are no investors. `plpgsql stable security definer set search_path = public`, `is_owner()` check, same revoke and grant.
- No table, policy or trigger changes.

## Worked examples to add first
Section "Company capital: Position" in `docs/worked-examples.md`, running on from one another. All cash unless said.
- **CP1** Deposit 10,00,000. KA-01 bought 4,00,000 (company 2,00,000, Ravi 2,00,000), company repairs 15,000: in cars 2,15,000, free 7,85,000, total = net value = 10,00,000, profit 0, loss 0.
- **CP2** Sold 5,00,000, company 40,000 / Ravi 40,000: in cars 0, free = total = 10,40,000, profit 40,000.
- **CP3** Sale edited to company 50,000 / Ravi 30,000: profit 50,000, total 10,50,000.
- **CP4** MH-01 bought 4,20,000 (2,10,000 each), sold 3,90,000, loss 15,000 each: loss 15,000, total 10,35,000. Edited to company 10,000 / Ravi 20,000: loss 10,000 (not 40,000), total 10,40,000. Edited to price 4,40,000, profit 10,000 each: loss 0, profit 60,000, total 10,60,000.
- **CP5** Commission 10,000 edited to 8,000: profit 68,000. Park & Sell 4,00,000 to 4,30,000: profit 98,000; cancelled: 68,000. Rent 25,000 paid, then edited to 27,000: loss 27,000. Net return 41,000, total 10,41,000.
- **CP6** Receivable 20,000 and payable 12,000 settled: profit 68,000 and loss 27,000 unchanged, total 10,49,000.
- **CP7** Deposit 1,00,000 then reversed: deposited 10,00,000. Withdrawal 40,000 then reversed: withdrawn 0. Withdrawal 49,000: withdrawn 49,000, total 10,00,000. Transfer 3,00,000 to bank: cash 7,00,000 + bank 3,00,000 = free 10,00,000.
- **CP8** Confidential 25,000 (cash): free and total 10,25,000; deposited, profit and loss unchanged.
- **CP9** Investor totals: Ravi deposited 5,00,000 (profit 40,000 after CP3-CP4). Meena deposited 1,00,000, Meena-only car 1,00,000 sold 90,000. Totals: deposited 6,00,000, profit 40,000, loss 10,000, net return 30,000.

## Steps
- [x] **1. small-edit:** add CP1-CP9 to `docs/worked-examples.md`, and the same text to section 7 of `docs/fix-plan.md` (the two are kept identical). *Check:* the numbers match this plan.
- [x] **2. test-writer:** `supabase/tests/00018_company_position.test.sql`. Copy the clean-slate block and owner setup from 00014. Fire the deferred sale trigger after each sale and edit (`set constraints all immediate; set constraints all deferred;`). Cover CP1-CP9; after every step assert cash + bank = free and free + in cars = total. Also: `investor_totals()` is all zeros with no investors; both functions raise 42501 for a non-owner and for anon. *Check:* fails on the current code (see "Running pgTAP").
- [x] **3. db-builder:** the migration above. *Check:* 00018 passes; 00008 (function catalog), 00014, 00015 and 00017 pass unchanged.
- [x] **4. test-writer:** in `src/test/paise.test.ts`, failing cases for two new helpers in `src/lib/paise.ts`:
  - `rupeesToText(value)`: 500000 -> "500000.00", "1234.5" -> "1234.50".
  - `percentOf(value, base)`: (40000, 500000) -> "8.0%", (-15000, 500000) -> "-3.0%", (-1, 500000) -> "0.0%" (never "-0.0%"), base 0 or below -> null.
- [x] **5. ui-builder:** add both helpers (`percentOf` works on `toPaise` integers). In `add-car-form.tsx`, fill with `rupeesToText(inv.free_balance)`. Decide "already full" with `typedPaise(row.amount) === toPaise(inv.free_balance)`, so a typed `5,00,000` counts, but only when the balance is above 0; otherwise the button stays visible and disabled. *Check:* step 4 tests pass; a ₹5,00,000 balance fills 500000.00.
- [x] **6. ui-builder:** shared components.
  - New `src/components/app/percent-badge.tsx`, exported in `index.ts`: `PercentBadge({ value, base, tone })` renders `ToneBadge` with `percentOf`, plus `sr-only` text " of deposited"; renders nothing when null.
  - `stat-card.tsx`: add `badge?: React.ReactNode`. Only the label line changes: a flex row, label left, badge top-right. Cards without a badge look the same as before.
- [x] **7. ui-builder:** screens. Remove the three local `pct` helpers and the percentage `sub` text.
  - `capital-view.tsx`: badges on Profit, Loss, Net return; net = `rupeeDiff(profit, loss)`.
  - `investors/page.tsx`: also load `investor_totals()` and throw on error, as now. `investors-list.tsx`: totals from that prop, no `reduce`; badges on the three cards and on the table's Profit and Loss cells. Add `InvestorTotals` to `src/lib/types.ts`.
  - `investor-detail.tsx`: remove "Total earnings" and "Total loss"; move Net return into the main grid (`col-span-2 lg:col-span-4`, still only when deposited > 0) with a badge; badges on Profit and Loss; net via `rupeeDiff`.
  - *Check:* `pnpm lint`, `pnpm typecheck`, `pnpm test`; at 360 px no label or badge is cut off.
- [x] **8. small-edit (if Q1 is approved):** `dashboard-view.tsx:54` label becomes "Company free balance". No number changes.
- [x] **9. test-runner, then profit-engine-reviewer and security-auditor:** full `supabase test db`, lint, typecheck, vitest; review the migration. *Check:* all green, no open findings.
- [x] **10. small-edit, docs:** behaviour, data, known issues and change log in `docs/features/capital.md`, `investors.md`, `investor-detail.md`, `add-car.md` and `home.md`. `capital.md` also gets the definitions above, the new migration, and the line "Balance after in the log is the free balance". `docs/data-model.md`: position formulas and the two functions. One line in `docs/progress.md`.

## Running pgTAP (step 2 onwards)
- `supabase` is a dev dependency, so no global CLI is needed: `pnpm install` in the worktree, then `pnpm exec supabase ...`. Docker Desktop must be running (Q2).
- Order: `pnpm exec supabase start`, `pnpm exec supabase migration up`, `pnpm exec supabase test db`. For the failing run in step 2, run the tests before the new migration exists.
- The local database is shared with the main checkout. Do not run `supabase db reset` without the owner's yes: it wipes local data. If `migration up` reports a migration history mismatch, stop and ask.
- CI also runs pgTAP, but only on a push to `main` or a pull request into `main`; a pull request into `ui/brand-refresh` does not trigger it. Never use `supabase test db --linked`.
- Without Docker the SQL steps can be written but not verified. Do not call them done or merge.

## Risks
- **Deploy order:** the new `/investors` page needs `investor_totals()`, so apply the migration before the app goes live.
- **Records older than the capital log** were never backfilled: old sales count in company profit (ledger), but old commissions, Park & Sell and office expenses do not (log). Home's tiles read the source tables and may differ. Record under known issues in `capital.md`.
- **Merge into `ui/brand-refresh`:** expect a small conflict in `stat-card.tsx`; keep that branch's classes and add the label row.

## Questions for the owner
1. **Home label.** Home's "Company capital" is the money available now (cash + bank), without money in cars. `/capital` "Total capital" will include it, so the two will differ. Rename the Home tile to "Company free balance"? *Recommended: yes; the number stays the same and still equals Cash + Bank.*
2. **Docker.** Can you start Docker Desktop so the database tests can run here? *Recommended: yes, before step 2. Otherwise they only run in CI through a pull request into `main`.*
3. **Confidential profit can be worked out.** It is not shown, and it is not in Profit. But total capital - (deposited - withdrawn + profit - loss) - (receivables settled - payables settled) equals it. This was already possible by comparing the log with the total; the new cards make it easier. Accept? *Recommended: yes, since only you can sign in; we add no card or line that shows the gap. The alternative, leaving it out of the total, would break Cash + Bank = Free balance.*
4. **Park & Sell sold below the owner's price.** The system allows it, giving a negative income. Should it reduce Park & Sell profit or count as Loss? *Recommended: reduce profit. That matches your definition of loss (car sale losses + office expenses) and Home's Park & Sell tile.*
