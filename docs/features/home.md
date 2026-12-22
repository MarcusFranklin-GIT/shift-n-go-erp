# Home (dashboard)
**Route:** `/dashboard`
**Files:** `src/app/(protected)/dashboard/{page,dashboard-view}.tsx`

## Today
- "Company free balance" tile (cash + bank, without money in cars) linking to [`/capital`](capital.md); with Cash and Bank lines; shows a dash if it could not be loaded.
- Linked tiles: cars in stock (available, reserved, money invested), sold this month, Park & sell income, commissions, expenses unpaid and paid, to receive, to pay.
- "Due expenses" cards (due within 7 days or overdue, oldest first) with Mark paid opening a drawer for the Cash + Bank split.
- "Investor total capital" list, linking to each investor.
- A warning shows if this month's reminders could not be created; a failed load shows the error state with Try again.

## Data
- On load: `generate_due_office_expenses()`, then `dashboard_summary()` and `investor_positions()` and `company_capital_accounts()`.
- Mark paid updates `office_expenses` directly. It lowers company capital; if blocked, the message shows in the drawer and the row stays unpaid.

## Rules
- No confidential profit.
- Totals only from SQL.
- The company capital total includes confidential profit and its Cash and Bank balances, never as a separate figure; `dashboard_summary()` stays free of it.

## Known issues
- No "company profit this month" tile (fix-plan section 5); needs a SQL total.
- "Sold this month" and the 7-day due window use the database's UTC date.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: investor_positions with a total capital heading, paid confirm, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: company capital tile; merged with the company capital change.
- 2026-12-15: Cash and Bank on the capital tile; Mark paid takes the split.
- 2026-12-22: tile renamed from "Company capital" to "Company free balance"; the number is unchanged.
