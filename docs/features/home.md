# Home (dashboard)
**Route:** `/dashboard`
**Files:** `src/app/(protected)/dashboard/{page,dashboard-view}.tsx`

## Today
- Tiles: cars in stock (available, reserved, money invested), sold this month, Park & Sell (counts, income), commissions, expenses unpaid and paid, receivables, payables.
- "Due expenses — Paid?" cards (due within 7 days or overdue) with a Paid button.
- "Company capital" tile, linking to [`/capital`](capital.md), with Cash and Bank lines under the total.
- "Paid?" dialog for due office expenses takes a Cash + Bank split.
- List of investors with their total capital, linking to each.

## Data
- On load: `generate_due_office_expenses()`, then `dashboard_summary()`, `investor_balances()` and `company_capital()`.
- Paid button updates `office_expenses` directly with the Cash and Bank split. It lowers company capital; if blocked, the message shows inline and the row stays unpaid.

## Rules
- No confidential profit figure. The one exception: the company capital total and its Cash and Bank balances include it, never as a separate figure. `dashboard_summary()` stays free of it.
- Totals only from SQL.

## Known issues
- No "company profit this month" tile (fix-plan section 5).
- Uses old `investor_balances()` instead of `investor_positions()`; the list does not say the number is total capital.
- Load errors are ignored; a failed load shows empty data.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: company capital tile; Paid button posts to capital and shows errors.
- 2026-12-15: Cash and Bank lines on the capital tile; Paid dialog takes the split. Not yet checked in a browser.
