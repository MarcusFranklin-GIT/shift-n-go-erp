# Security notes

> 2026-12-14 review: the code on `main` does not yet meet these notes (functions lack `is_owner()` checks and are callable by `anon`, `app_owner` allows self-insert, confidential profit leaks to the car page, ledger is writable from the browser). Fixes are milestone F1 in [`fix-plan.md`](fix-plan.md).

The database itself refuses anyone who is not the owner, so a bug in the website cannot leak data.

- **Row-level security on every table** with one policy: `using (is_owner())`. `is_owner()` checks `auth.uid()` against `app_owner`. A test fails the build if any table has RLS off.
- **Confidential profit** lives in a separate `private` schema that is not exposed through the Supabase API. The owner reaches it only through `security definer` functions that check `is_owner()`. Investor views, statements and the general dashboard never join to it; a test checks this.
- **Money writes only through SQL functions** (`record_car_sale`, `record_payout`, ...). The browser never inserts into `ledger_entries`.
- **Service-role key stays on the server** (Vercel env var). Only the anon key reaches the browser.
- **Login:** email + password, public sign-ups disabled, MFA (authenticator app) for the owner.
- **Statements:** PDFs in a private Storage bucket; downloads via short-lived signed links.
- **Audit log** on every money table; not editable from the app.
- **Backups:** Supabase daily backups plus a weekly manual export until point-in-time recovery is chosen.
- **Secrets:** `.env*` files are git-ignored and blocked from Claude Code in `.claude/settings.json`.
