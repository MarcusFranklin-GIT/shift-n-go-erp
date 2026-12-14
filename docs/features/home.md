# Home (dashboard)
**Route:** `/dashboard`
**Files:** `src/app/(protected)/dashboard/{page,dashboard-view}.tsx`

## Today
- Linked tiles: cars in stock (available, reserved, money invested), sold this month, Park & sell income, commissions, expenses unpaid and paid, to receive, to pay.
- "Due expenses" cards (due within 7 days or overdue, oldest first) with Mark paid behind a confirm.
- "Investor total capital" list, linking to each investor.
- A warning shows if this month's reminders could not be created; a failed load shows the error state with Try again.

## Data
- On load: `generate_due_office_expenses()`, then `dashboard_summary()` and `investor_positions()`.
- Mark paid updates `office_expenses` directly.

## Rules
- No confidential profit.
- Totals only from SQL.

## Known issues
- No "company profit this month" tile (fix-plan section 5); needs a SQL total.
- "Sold this month" and the 7-day due window use the database's UTC date.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: investor_positions with a total capital heading, paid confirm, shared components, IST dates, comma-safe amounts, load and save errors shown.
