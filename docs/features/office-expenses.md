# Office expenses
**Route:** `/expenses`
**Files:** `src/app/(protected)/expenses/{page,expenses-list}.tsx`

## Today
Unpaid and paid totals, unpaid and paid lists (cards on phone), overdue highlighted. Add and edit in a drawer; Mark paid and Mark unpaid behind a confirm. "Monthly templates" drawer: add, edit, enable, disable, delete (confirm). Picking a template in Add expense is blocked if that month already has its row.

## Data
`office_expenses`, `office_expense_templates` (direct writes; template delete sets `deleted_at`), `company_items_summary()`. Monthly rows come from `generate_due_office_expenses()`, called by Home and this screen.

## Rules
- Company only. Nothing is paid automatically.
- One row per active template per month.
- A paid expense lowers [company capital](capital.md), dated `paid_on`. Changing a paid amount posts a `reversal` and a new row; Mark unpaid reverses it. A write without enough capital is blocked and the message shows.
- Mark paid opens a drawer with a Cash + Bank split (empty = all cash). Editing a paid row takes the split again; changing the amount needs it retyped or "All cash".

## Known issues
- Expenses cannot be deleted (the generator would recreate a deleted monthly row).
- Moving a monthly row's due date to another month makes the generator create it again.
- No unique constraint on template and month, so two loads at once could create a row twice.
- The generator uses the database's UTC date for "this month".

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: editable and deletable templates, unmark paid, confirms, generates on open, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: Cash + Bank split on Mark paid and paid-row edit.
