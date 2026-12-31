# Office expenses
**Route:** `/expenses`
**Files:** `src/app/(protected)/expenses/{page,expenses-list,expense-form,template-manager}.tsx`, `src/server/office-expenses/{service,actions}.ts`

## Today
Tile icon. Unpaid and paid totals, unpaid and paid lists (cards on phone), overdue highlighted. Add and edit in a drawer: Purpose (required), Amount, Due on, and optional Paid to and Description (multi-line). The lists show Paid to and Description under the purpose, only when filled. Mark paid and Mark unpaid behind a confirm. "Monthly templates" drawer: add, edit, enable, disable, delete (confirm); a template has a purpose but no payee or description. Picking a template in Add expense is blocked if that month already has its row.

## Data
MongoDB `office_expenses`, `office_expense_templates`. Reads go through `ownerRead` (`list`, which also adds up the unpaid and paid totals); writes through owner server actions (zod, typed rupee text) and the write gateway, which keeps the capital log and audit. The purpose is stored as `name`; `paid_to` and `description` are optional, text or null (older and generated rows lack them). Run `pnpm db:setup` before the new code, or Add and Edit fail. Template delete sets `deleted_at` and `active: false`. Monthly rows come from `generateDue()`, called by this screen and by [Home](home.md).

## Rules
- Company only. Nothing is paid automatically.
- One row per active template per month; a short month uses its last day. "This month" is India time.
- The generator reads first and opens a transaction with the capital lock only when a row is missing, so two loads at once create each row once.
- A paid expense lowers [company capital](capital.md), dated `paid_on`. Changing a paid amount posts a `reversal` and a new row; Mark unpaid reverses it. A write without enough capital is blocked and the message shows.
- Mark paid opens a drawer with a Cash + Bank split (empty = all cash). Editing a paid row takes the split again; changing the amount needs it retyped or "All cash". An edit that sends no split keeps the stored one (an all-cash split follows the amount).
- Changing only the text of a paid expense posts nothing to the capital log; its existing row keeps the old label.

## Known issues
- Expenses cannot be deleted (the generator would recreate a deleted monthly row).
- Moving a monthly row's due date to another month makes the generator create it again.
- No unique index on template and month: the one-per-month check on a manual Add is in the form only.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: editable and deletable templates, unmark paid, confirms, generates on open, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: Cash + Bank split on Mark paid and paid-row edit.
- 2026-12-22: moved from Supabase to MongoDB (port step 16); reminders use India time and can no longer be created twice.
- 2026-12-22: fixed (MongoDB port): an edit that sent no split turned the row all cash.
- 2026-12-24: tile icon. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; add saved at 1440px; edit drawer, template manager, Mark paid and Mark unpaid opened and closed with Esc, not saved.
- 2026-12-31: "Name" is now "Purpose"; optional Paid to and Description. Checked on a throwaway database at 360px and 1440px: add, edit of an older expense, Mark paid, and a text-only edit of a paid one (no new capital entry).
