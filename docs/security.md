# Security notes

**Owner-only protection is in server code only.** MongoDB has no row rules: whoever holds the app's connection string can read all business data. One page or action that skips the check would leak or change data.

## The gate

- Page reads go through `ownerRead`, writes through `ownerAction` (`src/server/auth/`). Both check the session in the database, then `app_owner`. A layout check does not protect a page.
- `src/proxy.ts` only looks for a session cookie. It is not a check.
- Actions parse every input with zod after the owner check. Tests cover signed-out and non-owner refusal for every `actions.ts` export.
- Lint blocks database imports outside `src/server`, and confidential profit outside its module, its screen and the capital total.

## Database rights

- The app user holds only the role `shiftngo_app`. On `ledger_entries`, `capital_entries`, `car_sale_shares`, `statement_lines` and `audit_log` it can only find and insert. It cannot delete business rows, write `app_owner` or change validators.
- It can still update other business collections, and remove rows in the login collections.
- `pnpm db:setup` and `db:create-owner` use a separate admin connection, which never goes to Vercel.

## Confidential profit

Only in `confidential_profits`. It counts in the company capital total (free balance, total capital and net value on `/capital`) and its Cash and Bank balances, never as a separate figure. The owner accepts that it can be worked out by subtraction on `/capital`; a marker test checks that other reads do not show it.

## Login

- Email and password (better-auth), sign-up off, password 12 to 128 characters, 7-day sessions stored in the database.
- 5 sign-in tries a minute per address, counted in the database. The address comes from `x-forwarded-for`. Vercel sets it; **on any other host a client can send its own value and get around the limit**, unless a trusted proxy overwrites the header.
- Not built: MFA, password change or reset.

## Secrets

`MONGODB_URI`, `MONGODB_ADMIN_URI` and `BETTER_AUTH_SECRET` are server-only. Nothing about the database reaches the browser. `.env*` files are git-ignored and blocked from Claude Code.

## Not verified

- Custom database roles on Atlas. `db:setup` cannot be assumed to create them there; on failure it prints the privileges to enter in Database Access. Check that the app user cannot update a ledger row before real data goes in.
- Atlas network access (Vercel has no fixed outgoing address on ordinary plans) and backups, including a tested restore.

## Known gap

A car contribution or expense can still be dated inside an investor's approved statement period. The approved statement itself does not change; only its frozen split between "in cars" and "free" can differ from a fresh draft of the same period. New sales, deposits and withdrawals dated there are refused, and so is changing a sale's date out of or into it.
