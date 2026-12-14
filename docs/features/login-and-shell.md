# Login and app shell
**Routes:** `/login`, `/auth/callback`, `/` (redirects to `/dashboard`), `/more`
**Files:** `src/app/login/*`, `src/app/auth/callback/route.ts`, `src/middleware.ts`, `src/lib/supabase/*`, `src/app/(protected)/{layout,sidebar-nav,sign-out-button}.tsx`, `src/app/(protected)/more/page.tsx`, `src/components/app/bottom-nav.tsx`

## Today
- Email and password sign in. No sign up.
- Middleware sends signed-out users to `/login`; the protected layout also requires a row in `app_owner`.
- Phone: bottom bar Home, Cars, Investors, Money (goes to Commissions), More. Laptop (lg+): sidebar with all screens.
- [Capital](capital.md) (`/capital`) is in the sidebar and on More.

## Data
`supabase.auth`, table `app_owner` (select only; the owner row is added by hand).

## Rules
- Only the owner gets in; the database enforces it, not just the layout.
- A new screen is added to `sidebar-nav.tsx` and, if not a bottom tab, to `more/page.tsx`.

## Known issues
- `/auth/callback` redirects to `origin + next` without checking `next`.
- A signed-in non-owner loops: layout sends to `/login`, middleware sends back to `/`.
- MFA is described in `docs/security.md` but not built.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: Capital added to the sidebar and More.
