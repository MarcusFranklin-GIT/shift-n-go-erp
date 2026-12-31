# Data model

The source of truth is `src/server/db/schema.ts`: every collection has its indexes there, and business collections a strict validator. Apply changes with `pnpm db:setup`.

- Money is int64 paise. Ids are UUID strings. Business dates are `YYYY-MM-DD` strings; timestamps are BSON dates.
- Rows carry `created_at`, `updated_at`, `deleted_at` (soft delete), except the append-only history collections, `app_owner` and `locks`. `ledger_entries` has all three.
- Business writes go through `src/server/db/write.ts` in one transaction; it adds the audit row, fills the Cash/Bank split, keeps the capital log in step and guards sold cars.

## Principles

- **Ledger** (`ledger_entries`) holds every change to a party's capital. Insert only: corrections are reversing rows.
- **Money in cars** is not a ledger row. It is derived from contributions and expenses of unsold cars.
- Investor numbers are derived, never stored: total capital = sum of the ledger; free = total - in cars.
- A holding charge returned (`ledger_entries` type `holding_charge_return`, with `car_id`) is capital: it counts in total capital and free, never in profit, loss or deposited.
- Investor cash = sum of `ledger_entries.cash_amount` - cash of live contributions and expenses on unsold cars (removed cars count as neither) + `investor_returns.cash` of live sales. Bank = free - cash. Missing or null `cash_amount` counts as 0, so old rows are bank. Existing investor money stays bank until moved with a transfer.
- **Company capital available** (free balance) = sum of `capital_entries` + active confidential profits, never below 0. Cash + Bank = free balance; neither goes below 0.
- Confidential profit lives only in `confidential_profits`.

## Company capital position (derived, never stored)

Computed in paise by `position` (`src/server/capital/position.ts`).

- free balance = cash + bank = sum of `capital_entries` + active confidential profits.
- in cars = company contributions + expenses on cars whose status is not Sold.
- total capital = net value = free balance + in cars.
- Effective category of a `capital_entries` row = the corrected row's category when the row is a `reversal`, else its own. Only `reversal` rows follow `corrects_entry_id`. Always sum signed amounts.
- deposited = net of `deposit`; withdrawn = -(net of `withdrawal`).
- profit = net company ledger `profit_share` + net `commission` + net `park_sell`.
- loss = -(net company ledger `loss_share` + `loss_absorbed`) - (net `office_expense`).
- net return = profit - loss. Percentages = value / deposited, one decimal; no badge when deposited is 0.
- Receivables and payables are excluded from profit and loss.
- Investor totals (`totals` in `src/server/investors/service.ts`): deposited, profit, loss and net return over live investors, with each investor's profit and loss as shown on their own position.

## Collections

| Collection | Purpose | Key fields | App role |
| --- | --- | --- | --- |
| `app_owner` | The one owner (`_id: "owner"`) | user_id | read |
| `parties` | Company (one) and investors | kind, name, phone, notes | write |
| `cars` | Stock cars; new ones store reg_no in capitals with no spaces or hyphens (form check only; older ones keep their saved value) | kind, reg_no, make, model, year, purchase_price, status, expected_price (legacy, optional, no longer written), purchased_on | write |
| `car_contributions` | Money a party put into a car | car_id, party_id, amount, cash_amount, bank_amount, date | write |
| `car_expenses` | Repairs and other costs. An investor payer must have a live contribution in the car (enforced in `addExpense`; older rows may differ) | car_id, paid_by_party_id, category, amount, split, date, note | write |
| `car_sales` | One active sale per car | car_id, sale_price, sold_on, buyer, version, return_cash, return_bank, entry_date, investor_returns (optional: party_id, cash, bank) | write |
| `car_sale_shares` | Typed share per party per sale version | sale_id, party_id, amount, version | append |
| `ledger_entries` | Investor and company ledger (type includes `holding_charge_return`) | party_id, car_id, type, amount, date, ref, line_no | append |
| `statements` | Investor statements | party_id, period_from, period_to, status, approved_at, opening/closing totals, optional `snapshot` (set on approval; absent on old statements, which show the stored lines) | write |
| `statement_lines` | Frozen lines of an approved statement | statement_id, date, type, car_id, description, amount, line_no | append |
| `capital_entries` | Company capital log | seq, entry_date, amount, bank_amount, cash_amount, direction, category, reason, source_table, source_id, corrects_entry_id | append |
| `ps_cars` | Park & Sell | owner_name, owner_phone, make, model, year, reg_no (optional; older listings lack them; number cleaned and checked by the server), status, final_price (sold), owner_paid (set on Sold only), sold_on, split, owner_price and expected_price (legacy, optional, no longer written) | write |
| `commissions` | Deal and loan commissions | kind, car_id, amount, split, received_on | write |
| `office_expense_templates` | Monthly items | name, amount, day_of_month, active | write |
| `office_expenses` | Each payment | template_id, name (the purpose), paid_to and description (optional), amount, due_on, paid, paid_on, split | write |
| `receivables_payables` | Money owed in or out; a car's holding charge has `car_id` and `received_by_party_id` (optional, null = company) | direction, counterparty, amount, due_on, settled, settled_on, split | write |
| `confidential_profits` | Owner-only earnings | car_id, amount, date, note, account | write |
| `audit_log` | Inserts and updates made through the gateway | table_name, row_id, action, old_data, new_data, changed_by | append |
| `locks` | Company capital lock and log counter | seq, lock_v | write |
| `user`, `session`, `account`, `verification`, `rateLimit` | better-auth (indexes only, no validator) | | auth |

App role: `read` = find; `append` = find, insert; `write` = find, insert, update; `auth` also remove. See [`security.md`](security.md).

## Indexes that enforce rules

One live company party; one live sale per car; one live holding charge per car (`one_holding_charge`, only where `car_id` is a string); unique `capital_entries.seq`; unique user email, session token and account. The rest are lookup indexes.

## Concurrency

Writers bump `lock_v` on the car, then the parties, then the company capital lock (`src/server/db/locks.ts`), so two transactions cannot pass the same balance check.

## Code

One folder per component in `src/server/`: `service.ts` (rules) and `actions.ts` (owner-only, zod input).
