# Investor cash and bank (MongoDB)

**Goal:** every investor has a Cash and a Bank balance, like the company. Home, `/investors` and `/investors/[id]` show cash available, bank available and money in cars.
**Done when:** IC1-IC12 pass; cash + bank = free balance on every screen; the company capital log is unchanged by investor money; statements are unchanged; feature docs updated.

**Owner decisions:** MongoDB version. Existing entries count as all BANK, corrected with Transfer. Empty split on a new entry = all cash. An entry or sale edit that takes an investor's cash or bank below 0 while free balance is 0 or more is blocked; free balance going negative through a loss stays allowed with today's warning. Transfers are left out of statements.

## How it works
Store only the cash part; bank = free balance - cash. Missing or null cash counts as 0, so old rows are bank with no data change.

`cash = sum(ledger.cash_amount) - sum(cash_amount of live contributions + expenses, except on removed unsold cars) + sum(investor_returns.cash of live sales)`

Contribution cash stays subtracted after a sale; the return gives it back.

## Data (`src/server/db/schema.ts`)
| Collection | Change |
| --- | --- |
| `ledger_entries` | type `"transfer"`; OPTIONAL `cash_amount` (signed `money()`). Check, with `c = $ifNull(cash_amount, 0)`: transfer: amount = 0 and c != 0. Deposit/withdrawal: c between min(0, amount) and max(0, amount). Other types: c = 0. |
| `car_sales` | OPTIONAL `investor_returns: [{ party_id: uuid, cash: money(), bank: money() }]`, signed paise, no other keys, all required. Check: cash and bank of an element never have opposite signs (compare each with 0; do not multiply). |
| `car_contributions`, `car_expenses` | No schema change; `cash_amount`/`bank_amount` are now filled for investors too. |

## Affected
- **Screens:** Home, `/investors`, `/investors/[id]`, `/statements` (payout drawer), add car, car detail, car sale, `/capital` (shared transfer drawer only).
- **Services:** capital (hooks, service), investors, cars, sales, statements. Dashboard passes positions through: no change.
- **Existing tests that change** (reason): `investors/service.test.ts` 184 and 286 (new fields), 350 W8 (340,000 needs C 95,000 + B 2,45,000: `markSold` writes no sale, so that return is bank), 457 B11 (split is stored); `cars/service.test.ts` 237, 245, 709 (new fields), 328 B3 and 702 (investor row is 5,000 cash, not null), 355 B11 (C 1 + B 2 is now rejected); `sales/service.test.ts` 251, 284 (`investor_returns` in the preview); `capital/service.test.ts` 746-751 (stored split; log assertions stay); `test/parity.test.ts` 180-193; `test/confidential-marker.test.ts`.

## Worked examples (₹; C cash, B bank, F free)
Company capital 10,00,000 cash. IC1-IC8 run on; in each, C + B = F and the sale payouts sum to the price.
- **IC1** Ravi added with 5,00,000 = C 2,00,000 + B 3,00,000. Meena added with 1,00,000, no split: C 1,00,000 / B 0. Ravi deposit 1,00,000 typed C 50,000 + B 40,000: BLOCKED "Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000." No capital log row.
- **IC2** KA-01 4,00,000: company 2,00,000, Ravi 2,00,000 (C 50,000 + B 1,50,000). Company repairs 15,000. Ravi RTO 5,000, no split. Ravi C 1,45,000 / B 1,50,000 / F 2,95,000, in cars 2,05,000. His contribution of 1,60,000, no split: BLOCKED "Not enough cash for Ravi: available ₹1,45,000, this needs ₹1,60,000."
- **IC3** RTO moved to bank: C 1,50,000 / B 1,45,000. RTO changed to 6,000 with no split: BLOCKED "Cash ₹0 + bank ₹5,000 must equal ₹6,000." RTO back to cash. Contribution 10,000 from bank: B 1,40,000; removed: C 1,45,000 / B 1,50,000.
- **IC4** KA-01 sold 5,00,000, profit 80,000, 40,000 each: Ravi gets 2,45,000, company 2,55,000. Typed C 45,000 + B 1,00,000: BLOCKED "Cash ₹45,000 + bank ₹1,00,000 must equal ₹2,45,000." C 45,000 + B 2,00,000: C 1,90,000 / B 3,50,000 / F 5,40,000, in cars 0.
- **IC5** Edit, same shares, return all bank: C 1,45,000 / B 3,95,000, no ledger row. Only the buyer changed, no split: same. Shares Ravi 30,000 / company 50,000, no split: the all-bank return follows (2,35,000; company 2,65,000): C 1,45,000 / B 3,85,000. Return C 35,000 + B 2,00,000: C 1,80,000 / B 3,50,000 / F 5,30,000. Shares back to 40,000 each, no split: BLOCKED "Ravi's sale return changed: set cash and bank again."
- **IC6** Transfer 1,00,000 bank to cash: C 2,80,000 / B 2,50,000; F and total capital unchanged; one row, amount 0. Transfer 2,60,000 from bank: BLOCKED "Not enough in bank for Ravi: available ₹2,50,000, this needs ₹2,60,000." A draft and an approved statement over that date have no transfer line and the same closing.
- **IC7** Withdraw 3,00,000, no split: BLOCKED "Not enough cash for Ravi: available ₹2,80,000, this needs ₹3,00,000." C 2,80,000 + B 20,000: C 0 / B 2,30,000. Withdraw 2,30,001: "withdrawal exceeds free balance (free: 230000.00)" wins.
- **IC8** Edit KA-01's return (2,35,000) to all bank: BLOCKED "Not enough cash for Ravi: available ₹0, this needs ₹35,000.", nothing written. Transfer 35,000 bank to cash, edit again: C 0 / B 2,30,000.
- **IC9** Investor pays: MH-02 1,50,000 (company 1,00,000, Meena 50,000 cash) sold 60,000, loss Meena 80,000 / company 10,000. Meena's return -30,000, company 90,000. Typed C 10,000 + B 20,000: BLOCKED "Not enough in bank for Meena: available ₹0, this needs ₹20,000." No split: C 20,000 / B 0.
- **IC10** W7: Anil adds 5,00,000 bank. Car A company 1,00,000 + Anil 2,00,000 bank; car B Anil 3,00,000 bank. A sold 50,000, loss 2,50,000 all Anil: return -50,000, company 1,00,000. ALLOWED: C -50,000 / B 0 / F -50,000. B sold 3,60,000, profit 60,000 to Anil, C 50,000 + B 3,10,000: C 0 / B 3,10,000.
- **IC11** Break-even: Meena (after IC9) adds 80,000 bank, funds RJ-03 1,00,000 alone (C 20,000 + B 80,000), sold 1,00,000, return all bank: C 0 / B 1,00,000. On a mixed car, an investor left out of the shares still gets the money back.
- **IC12** Old rows (inserted raw, no `cash_amount`): Asha deposit 3,00,000, 1,00,000 in an unsold car with a null split: C 0 / B 2,00,000. That row edited to 1,20,000, no split: stored C 0 + B 1,20,000; B 1,80,000. Withdraw 10,000, no split: BLOCKED "Not enough cash for Asha: available ₹0, this needs ₹10,000." Transfer 50,000 to cash, withdraw again: C 40,000 / B 1,30,000. A sale with no `investor_returns` reads as all bank on the car page and in the balance. Money in a removed unsold car counts as neither.

## Steps

### 1. Examples and failing tests (test-writer)
- `docs/worked-examples.md` and `docs/fix-plan.md` section 7 (same text): add "Investor accounts: Cash and Bank" with IC1-IC12; change B3 and B11 to "the split is stored on the row; nothing is logged for the company".
- New `src/server/investors/accounts.test.ts`: IC1-IC12 through the services; after each step assert C + B = F and `position` = its row in `positions`. Add: two parallel transfers of the same bank money, only one passes; `history` cash and bank per type.
- `src/server/db/schema.test.ts`: bad ledger rows (transfer with an amount; transfer with no cash; deposit cash above amount or below 0; cash on `profit_share`), bad `investor_returns` (missing bank, extra key, opposite signs), and the good shapes under "accept the other allowed shapes". Do not add the optional fields to `goodRows` ("rejects any missing field" would fail).
- `src/server/statements/service.test.ts`: transfer left out of draft and approved lines. Update the existing tests listed above.
- `parity.test.ts`: leave `parity.json` alone. Remove `cash` and `bank` from the actual rows before comparing (they did not exist in Supabase), and assert cash + bank = free balance separately.
- `src/test/split.test.ts`, `src/test/flow.test.ts`: the helpers and labels of step 2.
- **Accept:** `pnpm exec vitest run --project server --shard=1/3` (2/3, 3/3) fails only on the new behaviour.

### 2. Server and shared files (db-builder)
Files: `src/server/db/schema.ts`, `src/server/capital/{hooks,service}.ts`, `src/server/{investors,cars,sales}/{service,actions}.ts`, `src/server/statements/service.ts`, `src/lib/{types,split,ledger}.ts`, `src/components/cash-bank-split.tsx`, new `src/components/cash-bank-transfer.tsx`, `src/app/(protected)/capital/{capital-forms,capital-view}.tsx`.
- **hooks.ts:** `COUNTED` returns `row.amount` for every party on the two car tables; `SIGNED` keeps the company check, so investor rows still sign to 0. In `fillSplit`, an investor car row with both parts null before and after an update becomes all bank; new rows stay all cash.
- **capital/service.ts:** export `inr` and `checkAccount`.
- **types.ts:** `cash`, `bank` on `InvestorPosition` and `InvestorFreeBalance`; `"transfer"` in `LedgerEntryType`; `cash_amount`, `bank_amount` (`number | null`) on `LedgerEntry`; `investor_returns: {party_id, cash, bank}[]` on `CarSale`; `investor_returns: {party_id, party_name, amount}[]` on `SalePreview` (signed).
- **investors/service.ts:** `ledgerSums` also sums `$cash_amount`; `cashSums(reader, ids)` per the formula; `accounts(reader, id): {free, cash, bank}` paise. `checkAccounts(tx, party, before, {sale = false} = {})` runs after the write: with `sale`, return if free < 0; throw for cash, then bank, when it is < 0 and lower than `before` ("needs" = before - after). `CreateInput` and `MovementInput` extend `Split`; `create`, `deposit`, `withdraw` store signed `cash_amount` through `split()`; `withdraw` checks free first, then accounts. New `transfer(tx, {party_id, amount, date, from, note})`: row amount 0, cash ±amount, ref `note ?? "transfer"`. `history`: deposit/withdrawal cash = stored or 0, bank = amount - cash; transfer opposite signs; other types null.
- **cars/service.ts:** `changedMoney` validates a typed split for every party. For an investor, read `accounts` before the write and call `checkAccounts` after it in `create`, `addContribution`, `addExpense`, `updateContribution`, `updateExpense` (removals only add money). `moneyFields`: a null split on an investor row reads as cash 0, bank = amount. New `saleReturns(reader, sale)`: for each investor with money in the car, amount = capital + the sale's ledger rows, cash from `investor_returns` or 0, bank = the rest; used by `saleOf` and by `edit`.
- **sales/service.ts:** `returns?: ({ party_id } & Split)[]` on `RecordInput` (and so `EditInput`), unsigned like the company's. Loop over every investor in `capitalRows`, not over the shares (break-even and left-out investors). `calculate`/`preview` return `investor_returns`. Reject a repeated party ("... is listed more than once in the returns") or one with no money in the car. `record`: no split = all cash. `edit` with no split: keep it if the amount is unchanged; else all cash if stored bank is 0, all bank if stored cash is 0, else the IC5 error. Always write the full list. Read `accounts` before the first write; after the last, `checkAccounts(..., { sale: true })` per investor.
- **statements/service.ts:** `ledgerRows` always excludes `"transfer"`.
- **actions:** `cash`, `bank` on the investor actions (negative parts reach the service); `recordInvestorTransfer` (`from` cash or bank); `returns` on `recordSale` and `editSale`.
- **split.ts:** `splitError(split, total, available?)` adds "Only ₹X in cash" / "in bank" when a part is above 0 and above what is available; empty counts as all cash. `editSplit(split, total)`: emptied = full cash + "0". `fullSplit({ free, cash, bank })`: both parts, or all on one side when the other is 0 or less.
- **cash-bank-split.tsx:** optional `legend` (accessible name) and `available` (hint and error). **cash-bank-transfer.tsx:** `TransferDrawer` moved out of `capital-forms.tsx`, with `write` and optional `available`; `/capital` uses it. **ledger.ts:** `ledgerLabel(type, amount, cash?)` gives "Transfer: cash to bank" / "Transfer: bank to cash"; `ledgerNote` hides `"transfer"`.
- `confidential-marker.test.ts`: `accounts` and `saleReturns` in `reads()`; `checkAccounts`, `transfer`, `inr`, `checkAccount` in `NOT_SWEPT`.
- **Accept:** `pnpm db:setup` runs twice cleanly; all three shards, `pnpm test`, `pnpm typecheck` and `pnpm lint` pass.

### 3. Investors and Home (ui-builder; may run in parallel with 4)
Files only: `src/app/(protected)/investors/[id]/investor-detail.tsx`, `investors/investors-list.tsx`, `investors/money-movement-drawer.tsx`, `dashboard/dashboard-view.tsx`.
- Detail: tiles "Cash available" and "Bank available" after Net value (warning tone below 0); Net return becomes `col-span-2` so 11 tiles fill the 4-column grid; Transfer button, disabled when both are 0 or less; history shows the split of deposits and withdrawals, and the moved amount for a transfer (not ₹0).
- List: Cash and Bank columns before Free balance. Add investor: split shown once an amount is typed.
- Movement drawer: split for deposit, withdrawal and payout; `available` on the last two; the confirm dialog names cash and bank. `/statements` passes full positions already, so its files do not change.
- Home: each investor card keeps total capital and adds Cash, Bank and In cars, wrapping at 360px.
- **Accept:** typecheck and lint pass; checked in a browser at 360px and 1280px.

### 4. Cars and sale (ui-builder; may run in parallel with 3)
Files only: `src/app/(protected)/cars/add-car-form.tsx`, `cars/[id]/{contributions-section,expenses-section,money-entry,sale-drawer,sale-section}.tsx`.
- Add car: one split per investor row with `available`; "Use full balance" also fills it through `fullSplit`; changing the investor clears it.
- Contributions and expenses: split for every party; `available` on add only (an edit already holds part of the money); `editSplit` on edit. `PartyField` hint shows free, cash and bank.
- Sale drawer: one split per non-zero `preview.investor_returns`, titled "Ravi gets back ₹X" / "Ravi pays ₹X". Prefill from `sale.investor_returns` (unsigned) when its bank part is not 0. Not part of the preview key. The confirm dialog names every return and split. Fix: on an edit an emptied split goes through `editSplit`, for the company too (today nulls are sent and the server keeps the old bank split while the dialog says "all cash").
- Sale section: "Investor returns" list, one card per non-zero return with its cash and bank (also covers zero shares and break-even).
- **Accept:** as step 3; record and edit IC4, IC5 and IC9 by hand.

### 5. Checks (test-runner, then profit-engine-reviewer and security-auditor)
All shards, `pnpm test`, typecheck, lint, `pnpm test:e2e` (it types no split, so all cash). Fix findings before step 6.

### 6. Docs (small-edit)
`docs/features/{home,investors,investor-detail,add-car,car-detail,car-sale,statements,statement-detail,capital,README}.md` (behaviour, data, rules, known issues, change log; README line 37 covers investor money too), `docs/data-model.md` (new fields, formula), `docs/progress.md`. Known issue for car-sale: a cash or bank block shows only on confirm, not in the preview.

## Risks
- **Deploy:** validators change. Run `pnpm db:setup` on each database BEFORE the new code goes live: old code works with the new validators, new code fails on the old ones.
- Until the owner transfers, an existing investor has cash 0, so an entry with the split left empty is blocked. The forms show "Available ₹0" to explain it.
- Editing a legacy row or sale stores its all-bank split; the balances do not move.
- `accounts` uses the whole ledger (as `withdraw` does); `positions` adds up the shown types. They differ only for legacy types (`capital_return`, `reinvest`, `confidential`), as today.
- Nested int64 in `investor_returns` is not unwrapped by `plain()` in `write.ts`: read the sale back from the database, do not use the row that `update` returns.
- `feature/ps-owner-payout` may also change `hooks.ts` or capital (not checked): compare before merging.

## Questions for the owner
None.
