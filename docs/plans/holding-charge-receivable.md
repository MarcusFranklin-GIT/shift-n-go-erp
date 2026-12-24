# holding-charge-receivable: refundable holding charge on a car purchase (MongoDB)

Branch `feature/holding-charge-receivable`. **Status: behaviour approved by the owner 2026-12-24; design rewritten for MongoDB and approved the same day; built 2026-12-25.**

**Goal:** when adding a car, say that the price includes a refundable holding charge (5,000 inside 4,50,000). It waits on Receivables and payables. After the sale it is marked received, by the company or an investor in that car, as **returned capital, never profit**.

**Done when:** H1-H13 pass in Vitest; no profit, loss, deposited, withdrawn, percentage or car result changes on receive or reopen; the screens work at phone width; generic receivable actions refuse car-linked entries; feature docs updated; lint, typecheck and `pnpm test` green.

## Decided (owner, 2026-12-24)
- The sale keeps the charge in the cost: bought 4,50,000, sold 5,00,000, profit 50,000.
- The returned 5,000 is capital only. Investor history and statements say "Holding charge returned" (reversal: "Holding charge return reversed") with the car number.
- Received by the company or an investor with money in that car, never before the sale. One charge per car, no instalments.
- Add, correct or remove a pending charge from the car's page, sold or not. Add Car: No/Yes, amount (more than 0, less than the price), optional "To receive from".
- Reopen is allowed; blocked if the money is no longer free. Investor page: "Holding charges returned" tile, only when not 0.

**Conventions followed, so not asked:**
- An investor receipt takes a Cash + Bank split, empty = all cash, like every investor deposit, withdrawal and sale return (IC1, IC4, IC7).
- Reopening takes the money back from the accounts it went into. If one is short, it is blocked until a Transfer (IC8, B9).

## Findings
**No change needed**
- Cost = contributions + expenses (`sales/service.ts:83`); funding must equal the price (`cars/service.ts:171`). A sale edit, `saleReturns`, `changedParties` and `syncSale` read only ledger rows with `ref = sale id`, so a refund row (`ref` = receivable id) is never reversed or counted in a sale.
- Two-way split (`src/lib/sale-shares.ts`) uses only price, cost and shares. The expense payer rule (`checkInCar`) uses only contributions.
- Company position (`capital/position.ts:55-77`): category `receivable`, and a reversal of it, is in none of deposited, withdrawn, profit or loss (CP6).
- `freeBalance`, `accounts`, `holdings`, `withdraw`, `approve` add every ledger type, so they are right already. `cashSums` adds every ledger `cash_amount`.
- `InvestorTotals`, percentages and `car_results` name their types and must not include the new one. Home and "To receive" use `positions` and `openTotals`: no change.
- No new collection, so the Atlas app role does not change. `audit_log` covers both collections already.

**Must change: places that add up or switch on ledger types by name**
| Place | Change |
| --- | --- |
| `db/schema.ts:352` type list; `:135` `ledgerCashCheck` | add the type; it may carry cash, like a deposit |
| `investors/service.ts:302-309, 382` `ledgerSums`, `positionsOf` | total capital, free and net value include it; new figure `holding_charge_returned` |
| `investors/service.ts:491` `history` | show its cash and bank |
| `statements/service.ts:205` `report` closing | include it, else draft closing differs from approved closing |
| `src/lib/ledger.ts`, `src/lib/types.ts` | two labels, types |

**Generic receivable actions** (`receivables-payables/service.ts:109-136`) check nothing about the row: they must refuse a car-linked one.

## Design
A receivable with a `car_id` **is** that car's holding charge.
- **`receivables_payables`:** two OPTIONAL fields, so old documents stay valid with no conversion: `car_id: uuid`, `received_by_party_id: uuidOrNull` (investor; null = company or pending). Checks, using `$ifNull` because a missing field is not equal to null in `$expr`: linked means `receivable`; a receiver means settled and linked. Unique partial index `one_holding_charge` on `car_id`, for live rows where `car_id` is a string.
- **`ledger_entries`:** type `holding_charge_return`.
- **`capital/hooks.ts`:** only `SIGNED.receivables_payables` changes: 0 when `received_by_party_id` is set. The split is still filled and stored on the row, as for investor car rows; nothing reaches the capital log.
- **New `src/server/holding-charges/service.ts`** (paise in, rupees out; everything through `insert`/`update` in one transaction). Each writer locks the car first, then the investor; the gateway locks capital. Parallel or repeated calls conflict, retry and then see the new state.
  - `set(tx, {car_id, amount, from})`: adds, or changes the pending entry. `cars.live`; 0 < amount < purchase price; blank `from` = "Seller"; description "Holding charge <reg make model>". Received: "This holding charge is already received. Reopen it first."
  - `remove(tx, car_id)`: soft delete; same guard.
  - `receive(tx, {id, received_on, investor_id, cash, bank})`, checks in this order:
    1. The entry is live and linked, and not received: "This holding charge is already received."
    2. The car has a live sale: "Sell the car first."
    3. Date not after today (IST), not before `sold_on`.
    4. Investor only: in `cars.capitalRows` ("Meena has no money in this car."); no approved statement ending on or after the date ("Ravi's statement up to 31 Jan 2026 is approved. Pick a later date."); date not before the newest negative `holding_charge_return` row of this **car** ("The earlier receipt was reopened on 05 Mar 2026. Pick that date or later.").

    It then settles the entry and, for an investor, inserts one ledger row: +amount, the stored `cash_amount`, `car_id`, date, `ref` = entry id.
  - `reopen(tx, id)`: company = the gateway posts the reversal dated today and checks total, cash and bank. Investor = refuse if a statement up to today is approved ("Reopen this tomorrow."); amount > free: "Ravi has only ₹0.00 free"; insert the opposite row (same cash part) dated today; `investors.checkAccounts`. The entry becomes pending and its receiver null.
  - `list(reader)`, `forCar(reader, car_id)` return `HoldingCharge`: id, car_id, reg_no, amount, counterparty, sold_on, received_on, received_by (name), company (name), receivers (investors in the car; only when it can be received).
- **Why the reversal check is by car:** it covers another investor and remove-and-re-add. It does not apply to a company receipt, or after a company receipt was reopened: no investor statement is wrong then, and the real date can be entered.
- **`actions.ts`:** `setHoldingCharge`, `removeHoldingCharge`, `receiveHoldingCharge`, `reopenHoldingCharge`, all `ownerAction` with zod, amounts as text. `createCar` takes an optional `holding_charge: {amount, from}` and calls `cars.create`, then `holding.set`, in the same `write`, so a bad charge creates no car. `cars/service.ts` is not touched.
- **`receivables-payables/service.ts`:** `edit`, `settle`, `reopen`, `remove` read the row and refuse a linked one: "This is a car's holding charge. Change it on the car's page." `list` returns `car_id`.
- **`sales/service.ts`:** only `export` on `approvedFrom`.

## Worked examples (₹; C cash, B bank, F free; "sum" = company + Ravi total capital)
Today is 5 Mar 2026. H1-H10 run on. No split = all cash. Company deposits 10,00,000, Ravi 5,00,000, Meena 1,00,000, all cash on 1 Jan.
- **H1** KA-01 bought 1 Jan for 4,50,000 incl. 5,000 from City Showroom: company 2,50,000, Ravi 2,00,000. Company C 7,50,000; Ravi C 3,00,000 / F 3,00,000; cost 4,50,000; to receive 5,000. A car without a charge has no entry.
- **H2** Charge 0, -1, 4,50,000 or 4,60,000: BLOCKED, and in Add Car no car, funding or capital row. Setting it again on KA-01 changes the one entry. An older car, sold or not, can get one; its cost does not change.
- **H3** Receive before the sale: BLOCKED "Sell the car first."
- **H4** Sold 10 Jan for 5,00,000, profit 50,000, 25,000 each. Company gets 2,75,000 cash: C 10,25,000. Ravi gets 2,25,000 (C 25,000 + B 2,00,000): C 3,25,000 / B 2,00,000 / F 5,25,000. Sum 15,50,000. Still 5,000 to receive.
- **H5** Company receives, dated 20 Jan. C 2,000 + B 2,000: BLOCKED "Cash ₹2,000 + bank ₹2,000 must equal ₹5,000." C 2,000 + B 3,000: C 10,27,000 / B 3,000 / total 10,30,000, sum 15,55,000, to receive 0. **Unchanged:** company deposited 10,00,000, withdrawn 0, profit 25,000 (2.5%), loss 0; Ravi's position; investor totals. Receive again: BLOCKED, no new row. Set, remove, and the four generic actions: BLOCKED.
- **H6** Company transfers 3,000 bank to cash; reopen: BLOCKED "Not enough in bank: available ₹0, this needs ₹3,000." Transfer it back; reopen: reversal -5,000 (C -2,000, B -3,000) dated 5 Mar; C 10,25,000 / B 0, profit still 25,000, pending. Separately, all capital withdrawn after a receipt: BLOCKED "Not enough company capital: available ₹0, this needs ₹5,000."
- **H7** Meena (no money in KA-01): BLOCKED. Ravi receives, dated 20 Jan (allowed: the earlier receipt was the company's), C 1,000 + B 4,000: C 3,26,000 / B 2,04,000 / F = total 5,30,000. One ledger row, no capital row; company 10,25,000; sum 15,55,000; returned 5,000. **Unchanged:** Ravi deposited 5,00,000, profit 25,000 (5.0%), loss 0; investor totals (deposited 6,00,000, profit 25,000); KA-01 result 25,000.
- **H8** Sale edited to 5,10,000, 30,000 each. Company return 2,80,000 cash: C 10,30,000. Ravi's 2,30,000 (C 30,000 + B 2,00,000): C 3,31,000 / B 2,04,000 / F 5,35,000. Sum 15,65,000. The refund row is untouched.
- **H9** Ravi withdraws 5,35,000 (C 3,31,000 + B 2,04,000). Reopen: BLOCKED "Ravi has only ₹0.00 free". He deposits 5,000 cash. Reopen: BLOCKED "Not enough in bank for Ravi: available ₹0, this needs ₹4,000." Transfer 4,000 to bank, reopen: C 0 / B 0, total 0 = 5,05,000 - 5,35,000 + 30,000 + returned 0. Profit still 30,000. Separately, after H7, all 5,30,000 put into another car: total capital 5,30,000 but free 0, reopen BLOCKED.
- **H10** Pending 5,000 changed to 4,000; company receives it: C 10,34,000, profit still 30,000. Reopen and remove: C 10,30,000, to receive 0.
- **H11** (from H4) Dated 6 Mar or 9 Jan: BLOCKED. Ravi's January statement approved (closing 5,25,000): his receipt dated 20 Jan is BLOCKED, the company's is allowed; Ravi's dated 1 Feb is allowed. February: opening 5,25,000, one line +5,000 "Holding charge returned" KA-01, closing 5,30,000, the same in draft and approved; report profit 0, deposited 0. A statement ending 5 Mar approved today: reopening is BLOCKED until tomorrow.
- **H12** (fresh) TN-09 bought 6,00,000 incl. 5,000 (company 2,00,000, Ravi 3,00,000, Meena 1,00,000), sold 10 Jan for 6,90,000. Ravi receives 20 Jan, reopened 5 Mar. Dated 25 Jan again: BLOCKED for Ravi (January would count 10,000), for Meena, and after remove-and-re-add. Allowed: the company dated 25 Jan, or Meena dated 5 Mar.
- **H13** Two parallel receipts: one passes, one row. A manual entry without the new fields can still be edited, settled, reopened and deleted.

## Steps
Run only the named files per step; the full suite is step 5. Server tests use the in-memory replica set (no Docker).

- [x] 1. **test-writer**, examples and base tests. `docs/worked-examples.md` and `docs/fix-plan.md` section 7: new heading "Holding charge", H1-H13. `db/schema.test.ts`: good and bad linked rows, a second live charge on one car, cash on the new type (do not add the fields to `goodRows`). `receivables-payables/service.test.ts`: the four refusals (raw linked row) and H13 manual entries. `src/test/flow.test.ts`: both labels. Add the new position figure in `investors/service.test.ts` where a position is compared with `toEqual`; in `test/parity.test.ts` take it off before comparing (never edit `parity.json`). *Done when:* `pnpm exec vitest run src/server/db/schema.test.ts src/server/receivables-payables src/server/investors src/server/test/parity.test.ts src/test/flow.test.ts` fails only on the new behaviour.
- [x] 2. **test-writer**, new `src/server/holding-charges/{service,actions}.test.ts`: H1-H13. After every receive and reopen compare deposited, withdrawn, profit, loss, investor totals and car results with before, for both routes; check C + B = F and position total = plain ledger sum. Actions: `createCar` with a bad charge leaves nothing behind. `test/confidential-marker.test.ts`: sweep `list`, `forCar`, `sales.approvedFrom`; list the writers. *Done when:* `pnpm exec vitest run src/server/holding-charges` fails only because the module is missing.
- [x] 3. **db-builder**, base: `db/schema.ts`, `capital/hooks.ts`, `investors/service.ts`, `statements/service.ts`, `receivables-payables/service.ts`, `src/lib/{types,ledger}.ts`. *Done when:* step 1's command, `src/server/statements` and `src/server/capital` pass.
- [x] 4. **db-builder**, service: `holding-charges/{service,actions}.ts`, `createCar` in `cars/actions.ts`, `export` in `sales/service.ts`. *Done when:* `pnpm exec vitest run src/server/holding-charges src/server/cars src/server/sales src/server/test/confidential-marker.test.ts src/server/auth/refused.test.ts` and `pnpm typecheck` pass.
- [x] 5. **test-runner**: `pnpm exec vitest run --project server --shard=1/3`, then `2/3`, `3/3`. *Done when:* green.
- [x] 6. **profit-engine-reviewer**, then **security-auditor**, on steps 3-4. *Done when:* no open findings (fixes go back to db-builder).
- [x] 7. **ui-builder**, `cars/add-car-form.tsx`: `SelectField` "Does the price include a refundable holding charge?" (No / Yes), then `MoneyField` and `TextField` "To receive from (optional)". *Done when:* typecheck passes; a car with 5,000 appears under To receive; "No" behaves as today.
- [x] 8. **ui-builder**, `receivables-payables/{page,rp-list}.tsx`, new `receive-holding-drawer.tsx`. Linked rows: link to the car, badge "Waiting for sale" / "Ready to receive" / "Received <date> by <name>"; only Mark received or Reopen (amount and removal are on the car's page). Drawer: date (IST today, min sale date, max today), "Money goes to", `CashBankSplit` for either choice, "Added to capital, not profit", button naming amount and receiver. Reopen: `ConfirmDialog` naming both. *Done when:* H3-H9 work on screen; manual rows are unchanged.
- [x] 9. **ui-builder**, `cars/[id]/{page,car-detail}.tsx`, new `holding-charge-drawer.tsx`: tile "Holding charge ₹5,000, included in cost" with its state; add, edit, remove while pending. The page loads `holding.forCar` in the same `ownerRead`. *Done when:* it works on an existing car, sold or not.
- [x] 10. **ui-builder**, `investors/[id]/investor-detail.tsx`: `StatCard` "Holding charges returned" when not 0, no percentage. *Done when:* deposited - withdrawn + profit - loss + returned = total capital on screen.
- [x] 11. **test-runner**: `pnpm lint`, `pnpm typecheck`, `pnpm exec vitest run --project unit`; then `/ui-review` of `/cars/new`, `/receivables-payables`, `/cars/[id]`, `/investors/[id]` at 390px. *Done when:* green.
- [x] 12. **small-edit**, docs: `docs/features/{receivables-payables,add-car,car-detail,car-sale,capital,home,investors,investor-detail,statements,statement-detail}.md` (behaviour, data, rules, known issues, change log); `docs/data-model.md` (fields, ledger type, index); the total capital formula in `docs/fix-plan.md` 3.1, `docs/worked-examples.md` rule 4 and `.claude/skills/profit-engine/SKILL.md`; `docs/fix-plan.md` 3.2 and 3.4; `docs/progress.md`. *Done when:* no doc says receivables are only typed by hand or always go to the company.

**Porting the old screens (steps 7-8):** start with `git show --stat archive/holding-charge-supabase`, then `git show archive/holding-charge-supabase:<path>` for `add-car-form.tsx`, `rp-list.tsx` and the receive drawer (`src/lib/ledger.ts` for step 3). It is untested and the planner could not open it. Take layout and wording only: replace every Supabase call with the actions above, and add the investor split, which it predates.

## Risks
- **Deploy:** run `pnpm db:setup` on each database BEFORE the new code. Old code works with the new validators; new code fails on the old ones. No data conversion.
- **Do not roll back to old code** once a linked entry exists: its generic Settle would send an investor's refund to the company.
- After a refund the investor tiles add up only with the new tile. The company has none: the same gap as other receivables today. `InvestorReport` gets no separate figure; no screen shows its parts.
- Moving "Sold on" later in a sale edit can leave a receipt dated before the sale. No total or statement is wrong; it is not re-checked.
- A thin-margin car can show a loss that the refund later covers. The loss stays in the loss figures and limits.
- A charge already typed by hand as a manual receivable must be deleted before adding it to the car, or it counts twice.
- A car without a registration number shows no car number on the history or statement line (as profit shares today).

## Questions for the owner
None.
