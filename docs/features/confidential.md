# Confidential profit
**Route:** `/confidential`
**Files:** `src/app/(protected)/confidential/{page,confidential-list}.tsx`

## Today
Total, list (date, car, note, amount), add (optional car), remove.

## Data
`private.confidential_profits` through `record_confidential_profit()`, `list_confidential_profits()`, `remove_confidential_profit()`, `company_earnings_private()`.

## Rules
- Never on car, investor or statement screens, and never in `ledger_entries` or the capital log.
- Active amounts count in the [company capital](capital.md) total and its Cash and Bank balances on Home and `/capital`, never as a separate figure.
- Each profit counts in one account: cash (default) or bank, chosen on add. Removing one is blocked if that account would go below 0.
- Removing one is blocked if the total would go below 0; the message shows inline.

## Known issues
- Amounts are not masked with a reveal (design README requires it).
- Remove has no confirm. Add errors are ignored.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: active amounts count in the company capital total; removal can be blocked.
- 2026-12-15: account (cash or bank) chosen on add; account column in the list; blocks per account. Not yet checked in a browser.
