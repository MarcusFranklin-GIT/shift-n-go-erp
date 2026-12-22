# Login and app shell
**Routes:** `/login`, `/auth/callback`, `/` (redirects to `/dashboard`), `/more`
**Files:** `src/app/login/*`, `src/app/auth/callback/route.ts`, `src/middleware.ts`, `src/lib/supabase/*`, `src/app/(protected)/{layout,sign-out-button}.tsx`, `src/app/(protected)/more/page.tsx`, `src/components/app/{app-shell,sidebar,bottom-nav}.tsx`, `src/lib/nav.ts`

## Today
- Email and password sign in. No sign up.
- Middleware sends signed-out users to `/login`; the protected layout also requires a row in `app_owner`. A signed-in non-owner lands on `/login?error=not_owner` with a message and Sign out.
- `/auth/callback` only redirects to a path on this site.
- Signed-in screens share a loading skeleton and an error state with retry.
- Phone: sticky header with Sign out; bottom bar Home, Cars, Investors, Commissions, More (More is highlighted on the screens it lists). `/more` lists the screens without a bottom tab. Laptop (lg+): sticky sidebar with all screens.
- [Capital](capital.md) (`/capital`) is in the sidebar and on More.

## Data
`supabase.auth`, table `app_owner` (select only; the owner row is added by hand).
Server code for the MongoDB port (no screen uses it yet): `src/server/auth/{owner,action}.ts`. `requireOwner()` reads this same Supabase login and `app_owner` row until the login step.

## Rules
- Only the owner gets in; the database enforces it, not just the layout.
- MongoDB data has no row rules: it is read only through `ownerRead()` and written only through an `ownerAction()`, which check the owner first. Writes go through `src/server/db/write.ts` (audit row, fixed id, sold-car lock, car price and Sold status guard, real calendar dates) in one transaction.
- A new screen is added once, in `src/lib/nav.ts` (`showInBottomNav` picks bottom tab or `/more`).

## Known issues
- MFA is described in `docs/security.md` but not built.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: one nav config and `AppShell`; "Money" tab renamed to Commissions.
- 2026-12-14: shared loading and error states for protected screens (`(protected)/{loading,error}.tsx`); `/more` uses `ListCard`.
- 2026-12-14: fixed non-owner redirect loop and open redirect in `/auth/callback`.
- 2026-12-15: Capital added to navigation.
- 2026-12-22: MongoDB port step 3: owner gate, transactions, locks and write gateway added; screens unchanged.
