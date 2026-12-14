# Security notes

> The 2026-12-14 review findings were addressed in milestone F1. Still **not built**: owner MFA and the private PDF Storage bucket. Old `record_payout()` is still callable (see `features/statements.md`).

The database itself refuses anyone who is not the owner, so a bug in the website cannot leak data.

- **Row-level security on every table** with one policy: `using (is_owner())`. `is_owner()` checks `auth.uid()` against `app_owner`. A test fails the build if any table has RLS off.
- **Confidential profit** lives in a separate `private` schema that is not exposed through the Supabase API. The owner reaches it only through `security definer` functions that check `is_owner()`. Investor views, statements and `dashboard_summary()` never join to it; a test checks this. The one exception: the company capital total (Home, `/capital`) and balance after include it, never as a separate figure.
- **Money writes only through SQL functions** (`record_car_sale`, `record_investor_withdrawal`, ...). The browser never inserts into `ledger_entries` or `capital_entries`; a trigger also blocks update and delete on `capital_entries`.
- **Service-role key stays on the server** (Vercel env var). Only the anon key reaches the browser.
- **Login:** email + password, public sign-ups disabled, MFA (authenticator app) for the owner.
- **Statements:** PDFs in a private Storage bucket; downloads via short-lived signed links.
- **Audit log** on every money table; not editable from the app.
- **Backups:** Supabase daily backups plus a weekly manual export until point-in-time recovery is chosen.
- **Secrets:** `.env*` files are git-ignored and blocked from Claude Code in `.claude/settings.json`.
