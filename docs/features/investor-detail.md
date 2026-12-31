# Investor detail
**Route:** `/investors/[id]`
**Files:** `src/app/(protected)/investors/[id]/{page,investor-detail,statements-section}.tsx`, `investors/money-movement-drawer.tsx`, `src/server/investors/{actions,service}.ts`

## Today
Shared card, table, field and drawer look. Name and phone, tiles (total capital at double width, in cars, free, cash available, bank available (warning tone below 0), deposited, withdrawn, profit, loss, and a double-width net return tile shown when deposited > 0), negative balance warning, Deposit and Withdraw drawers with date and note, history with car reg no., the cash and bank split of deposits and withdrawals, and transfers with their direction and moved amount. Deposit and withdrawal take a Cash + Bank split (left empty = all cash). Transfer (disabled when cash and bank are both 0 or less) moves money between the two. Withdraw is checked against the free balance and confirmed in a dialog naming the amount. Profit, loss and net return have a corner badge with the % of deposited. A "Holding charges returned" tile shows only when not 0 (no percentage). "Create statement" opens a drawer (monthly or yearly); it makes a draft and opens it. A "Statements" list (period, status, closing balance) has View, and Approve on drafts; see [investor statement](investor-statement.md). History shows "Holding charge returned" and "Holding charge return reversed" lines with the car reg no.

## Data
MongoDB via `src/server/investors`: `investor`, `position`, `history` (page, through `ownerRead`), `recordInvestorDeposit`, `recordInvestorWithdrawal` and `recordInvestorTransfer` actions. Statements: `statements.list`, `createStatement`, `approveStatement`.

## Rules
- Withdraw at most the free balance (row locked). Deposit any positive amount.
- Cash + bank = free balance. A withdrawal cannot take more than an account holds, and the confirm dialog names cash and bank.
- A holding charge returned is capital, not profit: it is in total capital and free, not in profit, loss or net return. Reopen is blocked if the money is no longer free.
- Ledger is append-only.

## Known issues
- After a refund the tiles add up only with the new tile.
- No list of the cars they are in on this screen (a statement lists them per month or year), no all-time report.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: date field, withdrawal confirm, history shows reg no instead of ids.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
- 2026-12-22: MongoDB port step 8: screen moved to server reads and actions (not run in a browser).
- 2026-12-22: Profit and loss cards show percentage of deposited (e.g. "2.1%") as subtitle. Net return, total earnings, total loss row added below main tiles when deposited > 0. Profit card uses success tone, loss card uses danger tone.
- 2026-12-22: percentages are corner badges; "Total earnings" and "Total loss" removed; net return moved into the main grid. Not yet checked in a browser.
- 2026-12-24: merged into the MongoDB version.
- 2026-12-24: tiles and history checked in a browser on MongoDB.
- 2026-12-24: cash and bank tiles, split on money movements, Transfer, split in history. Checked in a browser on a local test database.
- 2026-12-24: shared card, table, field and drawer look. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; investor deposit and investor withdrawal saved end-to-end at phone size (WebKit); transfer drawer opened and closed with Esc, not saved.
- 2026-12-25: "Net value" tile removed: it always equalled total capital (plan remove-net-value). Checked in a browser on a local test database.
- 2026-12-25: "Holding charges returned" tile and history lines for holding charges. Checked in a browser on a throwaway test database.
- 2026-12-31: "Create statement" and the statements list added here (the Statements page is removed). Checked in a browser on a throwaway test database.
