# Data model outline

One **ledger** table is the single source of truth for money. Balances and dashboards are calculated from it, never typed in.
All money is `numeric(14,2)` in rupees. All ids are UUIDs. Every table has `created_at`, `updated_at`, `deleted_at` (soft delete) and row-level security.

| Table | Purpose | Key columns | Milestone |
| --- | --- | --- | --- |
| `app_owner` | Who the owner is | user_id | M1 |
| `audit_log` | Every insert/update/delete | table_name, row_id, action, old, new, at | M1 |
| `commissions` | Deal and loan commissions | kind (car_deal_buyer, car_deal_seller, loan), car_id?, amount, received_on | M2 |
| `office_expense_templates` | Recurring items (rent, salary) | name, amount, day_of_month, active | M2 |
| `office_expenses` | Each actual payment | template_id?, name, amount, due_on, paid, paid_on | M2 |
| `receivables_payables` | Money owed in or out | direction, counterparty, amount, due_on, settled, settled_on | M2 |
| `ps_cars` | Park & Sell cars | owner_name, owner_phone, owner_price, listed_price, status, final_price, sold_on | M3 |
| `parties` | Company (one row) and investors | kind (company/investor), name, phone, notes | M4 |
| `cars` | Company-owned and investor-funded stock | kind, reg_no, make, model, year, purchase_price, listed_price, status, profit_pct_company, loss_pct_company, purchased_on | M4 |
| `car_contributions` | Capital put into a car | car_id, party_id, amount, date | M4 |
| `car_expenses` | Repairs, transport, RTO, etc. | car_id, paid_by_party_id, category, amount, date, note | M4 |
| `car_sales` | One row per sold car | car_id, sale_price, sold_on, buyer, version | M5 |
| `ledger_entries` | Every money movement per party | party_id, car_id?, type, amount (+/-), date, ref | M5 |
| `private.confidential_profits` | Owner-only earnings | car_id?, amount, date, note | M6 |
| `statements` | Investor PDF statements | party_id, period_from, period_to, status (draft/approved), file_path, approved_at | M7 |

Ledger entry types: `capital_in`, `capital_return`, `profit_share`, `loss_share`, `loss_absorbed`, `payout`, `reinvest`, `confidential`.

**Why a ledger:** profit% can be edited after a sale. The engine reverses that sale's entries and posts new ones in one transaction; the audit log keeps history.

**Likely to change after client feedback:** `cars` columns, `car_contributions` (dates, partial withdrawals), ledger entry types, and whether investor balance is per car or across all cars.
