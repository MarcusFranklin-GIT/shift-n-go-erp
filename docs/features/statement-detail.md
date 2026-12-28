# Statement detail and print
**Route:** `/statements/[id]`
**Files:** `src/app/(protected)/statements/[id]/{page,statement-detail}.tsx`

## Today
Investor, period, status, opening and closing balance, rows with running balance, Approve (drafts, with confirm; disabled with "Can approve on <date>" while the period ends after today IST), Print (browser print, table layout). Heading: tag logo 80px left of the heading. A 6% watermark is centred on screen and on every printed A4 page; paper is white and column headings repeat on each printed page.

## Data
MongoDB `statementPage`. Read through `ownerRead`; Approve calls the `approveStatement` action. Approved: `statement_lines` (ordered by date, `line_no`) + totals on `statements`. Draft: live `ledger_entries` for the period, opening and closing from `report`. `approve`.

## Rules
- An approved statement renders only from the snapshot.
- Edits to old sales are dated after every approved period of the affected investors, so they appear as reversal and new lines in a later statement.
- A statement whose period ends after today (IST) cannot be approved (W16).
- No confidential profit.
- Transfers between cash and bank are not shown as lines, in drafts or approved statements.
- A holding charge return shows as "Holding charge returned" with the car number, dated the receipt date. A reopen shows "Holding charge return reversed".
- Approval locks the investor (not company capital); rows of one date keep ledger order.

## Known issues
- Edited sales show as reversal rows labelled "Adjustment" plus new rows, not one net line (W9).
- No PDF file or storage; print only.
- A car without a registration number shows no car number on its line.
- Safari may show the watermark on the first page only (not tested).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-15: sale edits can no longer be dated inside or before an approved period.
- 2026-12-14: sale edits now land in the period of the edit (database fix); draft opening balance confirmed as a UI bug.
- 2026-12-14: drafts now include the opening balance; reversal rows labelled.
- 2026-12-22: statement service ported to MongoDB (step 12); `statement_lines.line_no` added.
- 2026-12-22: screen switched to MongoDB (owner read and actions); same look and wording. Not checked in a browser.
- 2026-12-24: transfer rows left out of draft and approved lines. Not yet checked in a browser.
- 2026-12-24: tag logo (80px) beside the heading; 6% watermark on screen and every printed A4 page; white paper; repeated column headings. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; printed one-page (approved) and three-page (draft, 60 rows) PDFs checked; Safari not tested. Print uses white paper even with Background graphics on (a grey page tint was found and fixed).
- 2026-12-25: holding charge return lines, with the car number. Checked in a browser on a throwaway test database.
