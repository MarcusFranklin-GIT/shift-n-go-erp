# Investor statement
**Route:** `/investors/[id]/statements/[statementId]` (made from [investor detail](investor-detail.md))
**Files:** `src/app/(protected)/investors/[id]/statements/{approve-button,status-badge}.tsx`, `statements/[statementId]/{page,investor-statement,old-lines}.tsx`, `investors/[id]/statements-section.tsx`, `src/components/statement-period-drawer.tsx`, `src/lib/statement-period.ts`

## Today
- One month or one calendar year for one investor, draft then approved.
- Top: amount invested, total returns, total profit (or "Total loss").
- "Your cars": car, reg no, status ("Sold <date>", "Changed after sale", "In stock"), invested, profit or loss. Each amount carries the word "Profit" or "Loss". No profit yet shows "In stock"; a sold car whose share was counted earlier shows "Counted earlier" (older entries). "No cars in this period." when empty.
- "Your money in this period": opening balance, money added, money withdrawn (totals only), profit or loss, holding charges returned (only when not 0), closing balance.
- "At the end of this period": total capital, in cars, free balance.
- A draft says "Investor statement (draft)" and "Draft, not approved", on screen and in print. Approve has a confirm naming the closing balance; before the period ends it is disabled with "Can approve on <date>".
- A statement approved without a snapshot shows the old layout: opening, closing and the transactions with a running balance.
- Print: browser print, A4, tag logo, watermark. An address with another investor's id is "not found".
- Old addresses: `/statements` goes to `/investors`; `/statements/[id]` goes to this page.

## Data
MongoDB `src/server/statements/service.ts`: `statementPage` (`report` is null only for the old layout), `list`, `create`, `approve`. Read through `ownerRead`; writes call `createStatement` / `approveStatement`. Approved: totals and `snapshot` (paise) on `statements`, plus `statement_lines`. Draft: live data.

## Rules
- An approved statement renders only from what was frozen.
- Price or share edits to old sales are dated after every approved period of the affected investors, so they appear in a later statement as "Changed after sale".
- Changing a sale's "Sold on" moves the car to the new month's statement; in the old month's draft it is in stock. It is refused when either date is in an approved period (ST11, ST12).
- A statement can be approved only from the day after its period ends (IST) (W16, ST10).
- No confidential profit; old `confidential` ledger rows are never shown or frozen.
- Transfers between cash and bank are not counted.
- A holding charge returned is capital, not profit.
- Approval locks the investor (not company capital).
- If the chosen month or year already has a statement, the drawer opens it instead of making another.

## Known issues
- A draft cannot be deleted (no service function).
- No PDF file or storage; print only.
- Safari may show the watermark on the first page only (not tested).
- Moving "Sold on" later, or back-dating a withdrawal, can leave an earlier unapproved month with a negative balance that can still be approved; today's balances are right. Owner's decision (2026-12-31): leave as it is.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: dropped `record_payout()`, which skipped the free-balance rule.
- 2026-12-15: sale edits can no longer be dated inside or before an approved period.
- 2026-12-14: drafts include the opening balance; reversal rows labelled.
- 2026-12-22: statement service and screens moved to MongoDB.
- 2026-12-24: transfers left out of statements; tag logo and watermark in print (old layout checked in a browser and PDF).
- 2026-12-25: holding charge returns in statements.
- 2026-12-31: Statements page and "Record payout" removed (use Withdraw); statements are monthly or yearly on the investor's page, with per-car lines and totals. Not checked in a browser.
- 2026-12-31: approval only from the day after the period ends; a changed "Sold on" moves the sale between months. Not checked in a browser.
- 2026-12-31: per-car layout, old layout, drawer, redirects and approve day: checked in a browser on a throwaway test database (360px and 1440px, A4 print to PDF in a Chromium browser).
