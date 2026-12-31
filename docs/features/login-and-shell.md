# Login and app shell
**Routes:** `/login`, `/api/auth/*`, `/` (redirects to `/dashboard`), `/more`
**Files:** `src/app/login/*`, `src/app/api/auth/[...all]/route.ts`, `src/proxy.ts`, `src/lib/auth-client.ts`, `src/server/auth/*`, `scripts/db/create-owner.ts`, `src/app/(protected)/{layout,sign-out-button}.tsx`, `src/app/(protected)/more/page.tsx`, `src/components/app/{app-shell,sidebar,bottom-nav}.tsx`, `src/lib/nav.ts`

## Today
- Email and password sign in (better-auth). No sign up. The fields and button are disabled until the page has loaded its script, so nothing typed early is lost.
- A session lasts 7 days from sign-in, then sign in again.
- After 5 sign-in tries in a minute from one address, more are refused for the rest of the minute.
- `src/proxy.ts` sends a visitor with no session cookie to `/login`. It only looks for the cookie. The protected layout checks the session and the owner row, and `/login` sends a signed-in owner on to `/`.
- A signed-in non-owner lands on `/login` with a message and Sign out.
- There is no password reset or change screen.
- Signed-in screens share a loading skeleton (new look) and an error state with retry.
- Phone: sticky 56px header with the circular logo and name, and Sign out (44px tall; shows a readable error if it fails); bottom bar Home, Cars, Investors, Commissions, More (More is highlighted on the screens it lists). `/more` lists the screens without a bottom tab. Laptop (lg+): sticky sidebar with all screens; its 72px block has the circular logo and name.
- Look: near-black frame with a red active bar; the login page shows the tag logo; the browser tab and app icons use the wheel logo.
- [Capital](capital.md) (`/capital`) is in the sidebar and on More.

## Data
MongoDB: better-auth collections `user`, `account` (password hash), `session` (expired rows removed by a TTL index), `verification`, `rateLimit`; `app_owner` (one row, `_id: "owner"`). Indexes are in `src/server/db/schema.ts` (`pnpm db:setup`).
The owner login is made once with `pnpm db:create-owner` (admin connection; asks for email and password, password hidden).
Environment: `MONGODB_URI`, `MONGODB_DB`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (see the root README).

## Rules
- Only the owner gets in. The server enforces it: every page read and every action checks the session and `app_owner` in the database; the proxy is not a check.
- Sign-up is off; the password needs 12 to 128 characters.
- MongoDB data has no row rules: it is read only through `ownerRead()` and written only through an `ownerAction()`, which check the owner first. Writes go through `src/server/db/write.ts` (audit row, fixed id, sold-car lock, car price and Sold status guard, real calendar dates) in one transaction.
- A new screen is added once, in `src/lib/nav.ts` (`showInBottomNav` picks bottom tab or `/more`).

## Known issues
- MFA is not built.
- A forgotten password cannot be reset from the app, and `db:create-owner` refuses when an owner exists.
- The sign-in limit is per network address; tries spread over many addresses are not limited together.
- The address is read from `x-forwarded-for`, which only Vercel (or a trusted proxy) makes reliable.
- `BETTER_AUTH_URL` is the one address sign-in works from, so Vercel preview addresses are refused.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: one nav config and `AppShell`; "Money" tab renamed to Commissions.
- 2026-12-14: shared loading and error states for protected screens (`(protected)/{loading,error}.tsx`); `/more` uses `ListCard`.
- 2026-12-14: fixed non-owner redirect loop and open redirect in `/auth/callback`.
- 2026-12-15: Capital added to navigation.
- 2026-12-22: MongoDB port step 3: owner gate, transactions, locks and write gateway added; screens unchanged.
- 2026-12-22: MongoDB port step 21: login moved to better-auth (database sessions, sign-up off, rate limit); `middleware.ts` became `proxy.ts`; `/auth/callback` removed.
- 2026-12-22: MongoDB port step 23: Supabase removed; `pnpm db:seed` makes local test data and a test owner; CI runs the end-to-end flow on a seeded MongoDB.
- 2026-12-22: fixed email typed before the page loaded being wiped on `/login` (found by the end-to-end run).
- 2026-12-22: Brand refresh — red primary, Inter font, dark sidebar/header/bottom-nav with BrandMark, rounded-xl cards with shadow-sm, red accent bar under page titles, dark gradient login backdrop. Appearance only; no text, routes or behaviour changed.
- 2026-12-24: logo files added (`public/brand/`); tab, app and Apple touch icons changed to the wheel logo; tag logo on login; circular logo and name in the sidebar (72px) and phone header (56px); near-black frame with red active bar; Sign out 44px with a readable error; new loading skeleton; colour tokens set to the logo red, near-black and silver, with green and red text darkened slightly; browser theme colour and A4 print page set. No routes, wording or behaviour changed. Checked (production build, throwaway MongoDB with sample data, Chromium-based browser at 360px and 1440px): pages opened with no console errors, overflow or clipped text; phone touch targets at least 44px; wording and figures identical to before; wrong-password message and Sign out from the sidebar checked.
- 2026-12-31: "Statements" removed from the sidebar and More; statements are on the investor, car and capital pages. Not checked in a browser.
