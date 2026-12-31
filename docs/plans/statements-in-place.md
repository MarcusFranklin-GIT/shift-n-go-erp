# statements-in-place: statements on the investor, car and capital pages (MongoDB)

Branch `feature/statements-in-place`. Status: approved by the owner 2026-12-31, built and checked.

**Goal:** no Statements page or menu entry. "Create statement" on each investor (monthly or yearly), on each car (whole life) and on Company capital (monthly or yearly).

**Done when:** ST1-ST8, CS1-CS3 and OS1-OS6 pass; old statements still open; `/statements` links redirect; no confidential figure in any statement; three prints checked on A4; lint, typecheck, `pnpm test`, e2e green; feature docs updated.

## Decided (defaults the owner accepted)
- Investor statements: draft -> approve -> frozen. Car and owner statements are live; nothing is stored.
- Unsold = "In stock", no profit. A loss says "Loss" in words, not only in colour.
- View and browser print in the current A4 look. "Record payout" goes; Withdraw stays.

## Findings
- **Payout = Withdraw.** `money-movement-drawer.tsx:73`: both call `recordInvestorWithdrawal` with the same checks, split and confirm. Only the wording differs.
- **`statement_lines` cannot hold the new layout.** They are ledger rows: no invested amount, and an unsold car has no row. Live contributions on an unsold car can still change, so approval needs a snapshot.
- **`report().in_cars` counts money dated after the period** (`statements/service.ts:157`; `parity.json` has Meena 1,00,000 at 28 Feb for a car funded 1 Mar). No screen shows it. Leave `report()` alone; the new code filters by date.
- **Late sales:** `sales.record` never looks at approved statements (`sales/service.ts:279`). A sale dated inside an approved month is on no statement: the frozen one lacks it, the next has it only in the opening figure. See Q2.
- There is no "reimbursement" of an expense in the code. The nearest are editing or removing an expense, and holding charges.
- Links to `/statements`: `src/lib/nav.ts:34` (sidebar and `/more` read it), `e2e/full-flow.spec.ts:102`, and the statement screens. Home has none. No stored `link_path` uses it.

## Design
### 1. Investor statement
Route `/investors/[id]/statements/[statementId]`; 404 if the statement is another investor's. Dates are the stored IST days. Period = `from`..`to`.

**Car lines.** Money = live `car_contributions.amount` (`party_id`) + `car_expenses.amount` (`paid_by_party_id`). Share rows = live `ledger_entries` of types `profit_share`, `loss_share`, `loss_absorbed`. Sale = the live `car_sales` row.

| Line | When | Invested | Profit |
| --- | --- | --- | --- |
| `sold` | `sold_on` in the period (bought any time) | all money | net share rows dated in the period; none = 0; null ("Counted earlier") if they are all dated before it |
| `adjusted` "Changed after sale" | sold before the period, share rows in it net not 0 | null | that net |
| `in_stock` | money dated <= `to`, and no sale or sold after `to` | money dated <= `to` | null (the net, if share rows are in the period) |

- A removed contribution or expense counts nowhere, whenever it was removed. A sale edit nets to one figure per car; if it lands in a later period it is an `adjusted` line there.
- **Totals:** invested = sum of Invested. Total returns = money back from sold cars (invested + profit) + adjustments. Total profit = net of all share rows in the period. Check: returns - invested in sold cars = total profit.
- **Account:** opening, added (`deposit`, `capital_in`), withdrawn (`withdrawal`, `payout`), profit or loss, holding charges returned (only when not 0; capital, so never in profit, returns or a car line), closing. Transfers are left out. **Status at period end:** total capital = closing, in cars = sum of `in_stock` invested, free = closing - in cars.
- No list of single deposits and withdrawals any more. No cars: "No cars in this period", the rest still shows.
- `ledgerRows` also excludes the old type `confidential`, so approval can never freeze one.

**Freezing.** New OPTIONAL object `snapshot` on `statements` (as `investor_returns` on `car_sales`), so old rows stay valid, there is no new collection and the Atlas role does not change. Strict, paise as long:
`{ deposited, withdrawn, profit, holding_returned, in_cars, cars: [{ car_id, name, reg_no, state, sold_on, invested, profit }] }`. Opening and closing keep their fields.
- `approve` keeps its checks and its lock (the investor; every contribution, expense, sale and withdrawal of theirs takes it too), still inserts `statement_lines` (append-only record), and writes `snapshot` in the same update. No capital lock, no gateway hook change (`statements` is already audited).
- Approved with a snapshot: rendered only from it. **Approved without one (old): the old layout** (transactions, running balance) from `statement_lines`. Drafts, old ones too: new layout, live.
- `statementPage` returns today's fields plus `report: InvestorStatementReport | null` (null = old layout). `listPage` becomes `list(reader, partyId)`: rows with closing, newest first. `create` and its action are unchanged.
- The rule on sale edits in an approved period is untouched (`sales/service.ts:491`).

**Periods.** Whole calendar months (last 36) or years (last 5), from `src/lib/statement-period.ts`: `"2026-01"` or `"2026"` -> range and label; one constant holds the year's first month (Q1). The running month or year ends on its last day, so it can be viewed and printed as a draft but approved only when over (W16). If the chosen period already has a statement, the drawer offers to open it instead.

### 2. Car statement
`/cars/[id]/statement`, `src/server/car-statement/service.ts` `forCar(reader, carId)`: composes `cars.carPage` and `holding.forCar`, returns only what is printed (no free balances). Car, reg no, status, bought on, buying price; holding charge inside it and its state; who paid; each expense (date, category, note, payer); total cost; if sold: date, price, buyer, profit or loss, signed share per party. No seller placeholder: there is no field yet.

### 3. Owner statement
`/capital/statement?period=2026-01`, `src/server/company-statement/service.ts` `forPeriod(reader, {from, to})`:
| Section | Source and date |
| --- | --- |
| Cars bought | `cars` by `purchased_on`: price, company and investor contributions |
| Cars sold | live `car_sales` by `sold_on`: cost, price, result, company and investor shares = ledger net with `ref` = sale id |
| Car expenses | `car_expenses` by `date`, with payer; labelled "already in each car's cost" |
| Commissions / Park & Sell / Office expenses | `received_on` / Sold by `sold_on`, `final_price - owner_paid` / paid, by `paid_on` |
| Profit | company car shares + commissions + Park & Sell - office expenses |
| Money in and out | `capital_entries` by `entry_date`, net per category; a reversal counts under the row it corrects; transfers left out; deposits and withdrawals also itemised (reason, name; no notes) |
| Cars in stock at period end | cars unsold on that day, money dated by then |

- Every total is the sum of its printed rows. Over all time, profit = `/capital` profit - loss.
- A later sale edit changes the sale's own month here (live), while the investor gets an `adjusted` line and the log keeps its entry date.
- **Confidential:** nothing here reads `confidential_profits`, `accounts`, `totals`, `position` or `log`. So **no** total capital, free balance, cash, bank, opening or closing balance, and no "net money" line: any of those beside the listed rows would give the figure by subtraction. No "excluded" note either; it would reveal that something exists.

### 4. Shared UI
`src/components/app/statement-sheet.tsx`: `StatementSheet` (card, watermark, tag logo, heading, right-hand details), `StatementTable` (`DataTable` with today's print classes), `StatementFigure` (transparent `StatCard`), moved out of `statement-detail.tsx`; `print-button.tsx`. `src/components/statement-period-drawer.tsx` on `FormDrawer` + `SelectField`, used by investors and capital.

Old URLs: `/statements` -> `/investors`; `/statements/[id]` -> the statement's new address (404 if unknown).

## Worked examples (₹, 2026)
Company deposits 20,00,000 and Ravi 5,00,000 on 1 Jan. **KA-01** bought 5 Jan 4,00,000 (2,00,000 each); 10 Jan company repairs 15,000, Ravi RTO 5,000; sold 20 Jan 5,00,000, profit 80,000, 40,000 each (Ravi gets 2,45,000, company 2,55,000). **MH-02** bought 25 Jan 3,00,000 (company 1,00,000, Ravi 2,00,000); 3 Feb Ravi transport 10,000; sold 18 Feb 2,90,000, loss 20,000: Ravi 12,000, company 8,000 (Ravi gets 1,98,000, company 92,000). Ravi withdraws 50,000 on 28 Jan.
- **ST1** Ravi, January (also when read in March): KA-01 sold, invested 2,05,000, profit 40,000; MH-02 in stock, 2,00,000, no profit. Invested 4,05,000, returns 2,45,000, profit 40,000. Opening 0, added 5,00,000, withdrawn 50,000, closing 4,90,000; in cars 2,00,000, free 2,90,000.
- **ST2** Ravi, February: only MH-02, sold, 2,10,000, loss 12,000. Returns 1,98,000. Opening 4,90,000, closing 4,78,000, in cars 0, free 4,78,000.
- **ST3** Ravi, 2026: both sold; invested 4,15,000, returns 4,43,000, profit 28,000, closing 4,78,000.
- **ST4** January approved; on 10 Mar KA-01 is edited to Ravi 30,000 / company 50,000. January does not change. March: one line KA-01 "Changed after sale", -10,000; invested 0; opening 4,78,000, closing 4,68,000.
- **ST5** January approved on 1 Feb; Ravi's MH-02 contribution then changed to 2,05,000: January still shows 2,00,000. If it is removed instead: January unchanged, and a draft of January made afterwards has no MH-02 line.
- **ST6** An approved statement without a snapshot gives `report` null, the old lines and the stored totals.
- **ST7** H11 February: no car line, holding charges returned 5,000, profit 0, returns 0, opening 5,25,000, closing 5,30,000, same in draft and approved.
- **ST8** Asha deposits 2,00,000 on 3 Jan, no cars: no lines, closing and free 2,00,000.
- **CS1** KA-01: price 4,00,000, expenses 20,000, cost 4,20,000, sold 5,00,000, profit 80,000, Ravi 40,000, company 40,000. **CS2** MH-02 on 1 Feb: no sale figures; after 18 Feb: cost 3,10,000, loss 20,000, Ravi -12,000, company -8,000. **CS3** H4 car: price 4,50,000 incl. 5,000, profit 50,000 before and after the charge is received.
- Add for OS: 12 Jan loan commission 8,000; 15 Jan Park & Sell 4,30,000, owner 4,00,000; 31 Jan rent 25,000 paid and salary 40,000; confidential 25,000 on 20 Jan.
- **OS1** January: bought 7,00,000; sold KA-01, company 40,000, investors 40,000; car expenses 20,000; profit 40,000 + 8,000 + 30,000 - 25,000 = **53,000**. Money in 22,93,000 (20,00,000 + 2,55,000 + 8,000 + 30,000), out 3,80,000 (3,00,000 + 15,000 + 25,000 + 40,000). In stock MH-02 3,00,000.
- **OS2** February: MH-02 loss 20,000 (company -8,000, investors -12,000), result -8,000; money in 92,000, out 0; no stock.
- **OS3** 2026: 45,000 = position profit 78,000 - loss 33,000.
- **OS4** After the ST4 edit: January company 50,000, investors 30,000, profit 63,000; January money unchanged; March money in 10,000; 2026 profit 55,000 = position.
- **OS5** Deposit 1,00,000 on 5 Feb reversed 6 Feb: February deposits 0. **OS6** More confidential profit, cash or bank, linked to KA-01 or not: every car, investor and owner statement is identical.

## Steps
Steps in one group touch different files and can run in parallel. Start a group when the one before is done. Run only the named tests per step.

**Group A**
- [x] 1. **ui-builder**, shared types and print layout: `src/lib/types.ts` (`InvestorStatementCar`, `InvestorStatementReport`, `CarStatement`, `CompanyStatement`, rupees out), new `src/components/app/{statement-sheet,print-button}.tsx`, `src/components/app/index.ts`. *Done when:* typecheck passes; no screen changed.
- [x] 2. **small-edit**: copy the examples above under a "Statements" heading in `docs/worked-examples.md` and `docs/fix-plan.md` section 7. *Done when:* both texts are the same.
- [x] 3. **test-writer**: new `src/test/statement-period.test.ts`: month and year ranges, 29 Feb, December to January, IST midnight, labels, bad input = null. *Done when:* it fails only because the helper is missing.

**Group B**
- [x] 4. **ui-builder**: new `src/lib/statement-period.ts`, `src/components/statement-period-drawer.tsx`. *Done when:* step 3 passes.
- [x] 5. **test-writer**, ST1-ST8: `src/server/statements/service.test.ts`, `src/server/db/schema.test.ts` (good and bad `snapshot`; do not add it to `goodRows`), `listPage` -> `list` in `src/server/holding-charges/service.test.ts` and `src/server/test/parity.test.ts` (never edit `parity.json`). Also: approval racing a contribution freezes a whole state; payouts sum to the sale price. *Done when:* only the new behaviour fails.
- [x] 6. **test-writer**, CS, OS: new `src/server/{car-statement,company-statement}/service.test.ts`; `src/server/test/confidential-marker.test.ts` sweeps `statements.list`, `car-statement.forCar`, `company-statement.forPeriod`. *Done when:* they fail only because the modules are missing.

**Group C**
- [x] 7. **db-builder**: `src/server/db/schema.ts` (`snapshot`), `src/server/statements/service.ts`. *Done when:* step 5's files pass; typecheck fails only in `src/app/(protected)/statements`.
- [x] 8. **db-builder**: `src/server/car-statement/service.ts`. *Done when:* CS1-CS3 pass.
- [x] 9. **db-builder**: `src/server/company-statement/service.ts`. *Done when:* OS1-OS6 pass, and the marker test once 7 and 8 are in.

**Group D**
- [x] 10. **ui-builder**, investor: new `src/app/(protected)/investors/[id]/statements/[statementId]/{page,investor-statement,old-lines}.tsx`, `investors/[id]/statements-section.tsx`; `git mv` `approve-button.tsx` and `status-badge.tsx` into `investors/[id]/statements/`; `investors/[id]/{page,investor-detail}.tsx` ("Create statement" button, "Statements" list with View and Approve); `investors/money-movement-drawer.tsx` (drop `payout`). Replace `src/app/(protected)/statements/{page,[id]/page}.tsx` with the redirects (through `ownerRead`) and `git rm` the other files there. `src/lib/nav.ts`: remove the entry and the `FileText` import. Docs: `git mv` `docs/features/statement-detail.md` to `investor-statement.md` and rewrite it; `git rm` `docs/features/statements.md`; update `investor-detail.md` and `login-and-shell.md`. *Done when:* create opens the draft; approve and old statements work; typecheck passes.
- [x] 11. **ui-builder**, car: new `src/app/(protected)/cars/[id]/statement/{page,car-statement}.tsx`, button in `cars/[id]/car-detail.tsx`; new `docs/features/car-statement.md`, update `car-detail.md`. *Done when:* a sold and an unsold car print correctly.
- [x] 12. **ui-builder**, owner: new `src/app/(protected)/capital/statement/{page,company-statement}.tsx`, button and drawer in `capital/capital-view.tsx`; new `docs/features/owner-statement.md`, update `capital.md`. *Done when:* month and year work from the URL, a bad `period` falls back to last month, and nothing shows a balance.
- [x] 13. **db-builder**, ONLY if Q2 = yes. Move `approvedFrom` from `src/server/sales/service.ts` to `src/server/investors/service.ts`; `sales.record`, `investors.deposit` and `investors.withdraw` refuse a date on or before the end of an approved statement of an investor concerned, after the party lock: "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date." Files: those two, `src/server/holding-charges/service.ts`, their tests, `src/server/statements/service.test.ts` (cases that back-date a deposit), `src/server/test/confidential-marker.test.ts`, the example (ST9) in `docs/worked-examples.md`, `docs/features/car-sale.md`. Test first. *Done when:* `pnpm test:server` passes.

**Group E, in order**
- [x] 14. **test-writer**: `e2e/full-flow.spec.ts`: create from the investor page; approve last month; this month's draft lists the car; `/statements` redirects; no Statements entry under More. *Done when:* the flow passes.
- [x] 15. **test-runner**: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. *Done when:* green.
- [x] 16. **profit-engine-reviewer** and **security-auditor** (parallel, read-only). *Done when:* no open findings.
- [x] 17. **Main session**, browser at 360px and 1440px plus print preview of all three (logo, watermark on every page, nothing cut). *Done when:* checked, or listed as not checked in the feature docs.
- [x] 18. **small-edit**, docs: `docs/features/README.md` (index: remove two rows, add three; cross-screen notes), `docs/features/{investors,home}.md` if they name the page, `docs/data-model.md` (`snapshot`), `docs/fix-plan.md` 3.4 and section 5 (navigation, screens), `docs/design/brand-ui-rules.md` 7 (shared sheet), `docs/open-questions.md`, `docs/progress.md`, `.claude/skills/domain/SKILL.md` (three statements). *Done when:* `rg "/statements" docs/features` finds only the redirect note and the new routes.

## Risks
- **Deploy:** run `pnpm db:setup` on each database before the new code, or approval fails on the old validator. Rolling back is safe: `statement_lines` is still written.
- In the first year, money out can exceed money in if confidential money was withdrawn (C9). No figure shows it, but it hints at other money. Hiding withdrawals would make the statement wrong.
- The car statement names every party's money and share. Do not hand it to one investor; theirs is the investor statement.
- A sale edit that moves only "Sold on" to another month posts no ledger row, so the profit stays in the first month ("Counted earlier" in the other).
- A month cannot be approved before it ends; today's free dates and "Year to date" go. Old statements with other dates still show.
- Drafts still cannot be deleted; offering the existing one stops duplicates.

## Owner's answers (2026-12-31)
1. A year is **January to December**.
2. **Yes**: refuse a new sale, deposit or withdrawal dated inside an approved period. Step 13 is in.
3. Investor statement shows deposits and withdrawals as **totals only**.
4. Plan approved: build, test, commit on this branch. No push, no merge.
5. **Approve day** (later, 2026-12-31): a statement can be approved only from the day after its period ends (ST10).
6. **Changing "Sold on"** (later, 2026-12-31): the sale moves completely to the new date (ledger and capital rows reversed on their dates and reposted); refused when the old or new date is in an approved period (ST11, ST12). This replaces "sale edit rule untouched" and the "Counted earlier" risk above.
