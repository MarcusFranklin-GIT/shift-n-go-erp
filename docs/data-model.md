# Data model

Updated 2026-12-14 for the fix plan ([`fix-plan.md`](fix-plan.md)). "Now" = what is on `main`; "Change" = what the fix milestones do.

All money is `numeric(14,2)` rupees. Ids are UUIDs. Every table has `created_at`, `updated_at`, `deleted_at` (except `capital_entries`) and row-level security (`is_owner()`).

## Principles
- **Ledger** (`ledger_entries`) holds every change to a party's capital: `deposit`, `withdrawal`, `profit_share`, `loss_share`. It is append-only: corrections are reversing rows, never updates or deletes.
- **Money in cars** is not a ledger row. It is derived from `car_contributions` + `car_expenses` on cars whose status is not Sold.
- Investor numbers are derived, never stored: total capital = sum(ledger); in cars = sum(contributions + expenses on unsold cars); free balance = total capital - in cars; net value = total capital.
- Clients can only **read** money tables. Every money write is a `security definer` function that checks `is_owner()`.
- Confidential profit lives only in `private.confidential_profits`; nothing about it is copied into `public` tables.
- **Company capital** = sum(`capital_entries`) + active confidential profits, never below 0. Company money only; triggers on the source tables write the log, which is append-only.
- **Cash and Bank**: each company money row has `cash_amount` and `bank_amount` (magnitudes, summing to the amount; `capital_entries.bank_amount` is signed and `cash_amount` is generated). Cash + Bank = company capital always; neither account goes below 0. Confidential profit has `account` (`cash` default or `bank`).

## Company capital position (derived, never stored)
- free balance = cash + bank = `_capital_total()` (sum of `capital_entries` + active confidential profits).
- in cars = company contributions + expenses on cars whose status is not Sold.
- total capital = net value = free balance + in cars.
- Effective category of a `capital_entries` row = the corrected row's category when the row is a `reversal`, else its own. Only `reversal` rows follow `corrects_entry_id`. Always sum signed amounts.
- deposited = net of `deposit`; withdrawn = -(net of `withdrawal`).
- profit = net company ledger `profit_share` + net `commission` + net `park_sell`.
- loss = -(net company ledger `loss_share` + `loss_absorbed`) - (net `office_expense`).
- net return = profit - loss. Percentages = value / deposited, one decimal; no badge when deposited is 0.
- Receivables and payables are excluded from profit and loss.
- `company_capital_position()`: security definer, stable, `is_owner()` checked; returns one row with the same 10 columns as before.
- `investor_totals()`: security definer, stable, `is_owner()` checked; returns one row `(deposited, profit, loss, net_return)` summed over `investor_positions()`; zeros when there are no investors.
- Both are in `supabase/migrations/20261228000000_fix_company_capital_position.sql`; no table, policy or trigger changes.

## Tables

| Table | Purpose | Key columns | Change |
| --- | --- | --- | --- |
| `app_owner` | Who the owner is | user_id | F1: select-only policy, no self-insert |
| `audit_log` | Every insert/update/delete | table_name, row_id, action, old, new, at | none |
| `parties` | Company (one row) and investors | kind (company/investor), name, phone, notes | F3: created via `create_investor` |
| `cars` | Company-owned and investor-funded stock | kind, reg_no, make, model, year, purchase_price, listed_price, status, purchased_on | F4: drop `profit_pct_company`, `loss_pct_company`; kind set from funding; trigger guards price and Sold status |
| `car_contributions` | Money a party put into a car | car_id, party_id, amount, date | F4: writes only via functions with free-balance check; locked after sale |
| `car_expenses` | Repairs, transport, RTO, etc. | car_id, paid_by_party_id, category, amount, date, note | F4: same as contributions |
| `car_sales` | One row per sold car | car_id, sale_price, sold_on, buyer, version | F5: written by `record_car_sale` / `edit_car_sale` |
| `car_sale_shares` (new) | Typed profit/loss share per party per sale version | sale_id, party_id, amount (>= 0), version | F5 |
| `ledger_entries` | Every change to a party's capital | party_id, car_id?, type, amount (+/-), date, ref | F1: select-only; F3: new types `deposit`, `withdrawal`; old types kept only for old rows |
| `private.confidential_profits` | Owner-only earnings | car_id?, amount, date, note | F1: no longer mirrored into `ledger_entries` |
| `capital_entries` | Company capital log, append-only | seq, entry_date, amount (+/-), category, reason, source_table, source_id, source_label, corrects_entry_id | no `updated_at`/`deleted_at`; select-only |
| `statements` | Investor statements | party_id, period_from, period_to, status, approved_at, opening/closing totals | F6: totals frozen on approve |
| `statement_lines` (new) | Frozen copy of a statement's lines | statement_id, date, type, car_id, description, amount | F6 |
| `ps_cars` | Park & Sell cars | owner_name, owner_phone, owner_price, listed_price, status, final_price, sold_on | none |
| `commissions` | Deal and loan commissions | kind, car_id?, amount, received_on | F7: totals from SQL |
| `office_expense_templates` | Recurring items (rent, salary) | name, amount, day_of_month, active | F7: `generate_due_office_expenses()` |
| `office_expenses` | Each actual payment | template_id?, name, amount, due_on, paid, paid_on | F7 |
| `receivables_payables` | Money owed in or out | direction, counterparty, amount, due_on, settled, settled_on | F7: totals from SQL |

## Main functions after the fix
`is_owner()`, `create_investor`, `record_investor_deposit`, `record_investor_withdrawal`, `investor_position`, `investor_positions`, `investors_with_free_balance`, `create_car`, `add/update/remove_car_contribution`, `add/update/remove_car_expense`, `preview_car_sale`, `record_car_sale`, `edit_car_sale`, `approve_statement`, `investor_report`, `record_ps_sale`, `cancel_ps_sale`, `record_confidential_profit`, `list_confidential_profits`, `remove_confidential_profit`, `company_earnings_private`, `dashboard_summary`, `company_items_summary`, `generate_due_office_expenses`, `company_capital`, `company_capital_position`, `investor_totals`, `capital_log`, `record_capital_deposit`, `record_capital_withdrawal`, `reverse_capital_entry`.

Removed: `_distribute_sale`, `recompute_car_sale`.
Still present but replaced, to be dropped: `investor_balances` (used by Home and Statements; replacement `investor_positions`). `record_payout` is dropped (replacement `record_investor_withdrawal`).
