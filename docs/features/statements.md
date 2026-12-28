# Statements list
**Route:** `/statements`
**Files:** `src/app/(protected)/statements/{page,statements-list,statement-drawer,approve-button,status-badge}`

## Today
Shared card, table, field and drawer look. List of statements (investor, period, status, closing balance), View, Approve (confirm dialog naming the closing balance; errors shown). "New statement" drawer with quick periods (IST). "Record payout" drawer: investors with free balance, limit shown and checked, confirm dialog.

## Data
MongoDB `src/server/statements/service.ts`: `listPage` (`statements`, investor positions, draft closing from `report`), `create`, `approve`; payout is `investors.withdraw`. The page reads through `ownerRead`; the drawer and Approve call `createStatement` / `approveStatement` (`src/server/statements/actions.ts`, zod-checked).

## Rules
- Owner approves each statement; approved ones are frozen.
- A payout is a withdrawal and is limited to the free balance; it takes a Cash + Bank split (empty = all cash) and cannot take cash or bank below 0.
- Transfers between an investor's cash and bank are left out of drafts and approved statements, so the closing balance is the same.
- A holding charge returned to an investor is a capital line in the period and in the closing balance.
- A period cannot end before it starts; drafts are for live investors only.

## Known issues
- A draft cannot be deleted (no service function).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: dropped `record_payout()`, which skipped the free-balance rule.
- 2026-12-14: fixed payout balance, approve confirm and errors, period dates.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
- 2026-12-22: statement service ported to MongoDB (step 12).
- 2026-12-22: screen switched to MongoDB (owner read and actions); same look and wording. Not checked in a browser.
- 2026-12-24: payout drawer takes a Cash + Bank split; transfers left out of statements. Not yet checked in a browser.
- 2026-12-24: shared card, table, field and drawer look. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; new statement and approve statement saved end-to-end at phone size (WebKit); Record payout drawer opened and closed with Esc, payout not saved.
- 2026-12-25: holding charge returns count in the closing balance; draft and approved closings match. Checked in a browser on a throwaway test database.
