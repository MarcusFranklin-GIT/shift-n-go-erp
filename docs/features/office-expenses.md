# Office expenses
**Route:** `/expenses`
**Files:** `src/app/(protected)/expenses/{page,expenses-list}.tsx`

## Today
Unpaid and paid tables, add/edit, Mark paid, "Manage templates" (add, enable, disable).

## Data
`office_expenses`, `office_expense_templates` (direct writes), `company_items_summary()`. Monthly rows come from `generate_due_office_expenses()`, called by Home.

## Rules
- Company only. Nothing is paid automatically.
- One row per active template per month.
- A paid expense lowers [company capital](capital.md), dated `paid_on`. Changing a paid amount posts a `reversal` and a new row. Blocked if capital is not enough; the row is unchanged and the message shows inline.
- Mark paid takes a Cash + Bank split. A paid row has an Edit button that takes the split again (changing the amount needs the split retyped or "All cash").

## Known issues
- Monthly rows appear only after Home is opened.
- Templates cannot be edited or deleted. Paid rows cannot be unmarked.
- Unpaid item count is from loaded rows.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: paid expenses lower company capital; inline errors; commas accepted.
- 2026-12-15: Mark paid takes a Cash + Bank split; paid rows gained an Edit button. Not yet checked in a browser.
