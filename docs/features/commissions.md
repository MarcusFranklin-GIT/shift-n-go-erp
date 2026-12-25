# Commissions
**Route:** `/commissions` (a bottom tab)
**Files:** `src/app/(protected)/commissions/{page,commissions-list}.tsx`, `src/server/commissions/{service,actions}.ts`

## Today
Tile icon. Total, list (cards on phone, table at lg+) of date, type, description, amount. Add and edit in a drawer; delete behind a confirm. Types: car deal buyer, car deal seller, loan.

## Data
MongoDB `commissions` (amounts in int64 paise). Read by `commissions.list` (live rows, latest received first, and their total). Written by the `createCommission`, `updateCommission` and `deleteCommission` actions (delete sets `deleted_at`), through the write gateway, which keeps the capital log in step.

## Rules
Company only, recorded when received, no investor split.
- The amount is added to [company capital](capital.md). Lowering or deleting it posts a `reversal` (and a new row if an amount remains), and is blocked if capital is not enough; the message shows and nothing changes.
- Add and edit take a Cash + Bank split (empty = all cash). Changing the amount needs the split retyped or "All cash". An edit that sends no split keeps the stored one (an all-cash split follows the amount).

## Known issues
- No car link in the form (`car_id` is never set).
- Changing only the date or description leaves the capital log row with the old values.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: delete with confirm, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: delete reverses the capital entry; merged with the company capital change.
- 2026-12-15: Cash + Bank split on add and edit.
- 2026-12-22: moved from Supabase to MongoDB; same behaviour.
- 2026-12-22: fixed (MongoDB port): an edit that sent no split turned the row all cash.
- 2026-12-24: tile icon. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; add and delete saved at 1440px; edit drawer and confirms opened and closed with Esc, edit not saved.
