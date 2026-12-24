# Plan: real logo and logo colours (`ui-logo-theme`)

**Base:** `feature/mongodb-migration` (24d99d3), MongoDB + better-auth.

**Goal:** use the owner's two logos across the app, match the theme to the logo's red, near-black, charcoal and silver, and make the UI more vibrant without changing any figure, label, route or behaviour.

**Done when:** logos placed as decided below; tokens match section 2; every route checked at 360px and 1440px, and statements in print; checks pass; design docs and every page's feature file updated.

**Never touch:** `src/server/`, `src/lib/`, `src/proxy.ts`, `src/app/api/`, `scripts/`, `e2e/`, `docker-compose.yml`, `vitest.config.ts`, `package.json`, lockfiles, `.env*`, `.claude/`. No new dependency. Work only in this worktree.

## Owner's decisions (2026-12-24)
1. Plan approved in full: theme, logos, hero tile, icons, tables, drawers, fields, skeletons.
2. **Wheel logo in compact places**, with the "Shift N' GO" name beside it: sidebar, phone header, browser tab, app icon. On a white tile, about 44px in the 56px header; largest crop that fits for the tab icon. **Tag logo where there is room:** login and statements. No car-only crop.
3. **Statements, on screen and in print:** tag logo about 80px, left of "Investor statement", plus a very faint tag watermark centred behind the statement, on every printed A4 page.

## 1. Findings that shape the work
| Finding | Consequence |
| --- | --- |
| `src/proxy.ts:19` lets `.webp`/`.png`/`favicon.ico` through, not `.webmanifest` | Logo loads signed out. No web manifest: signed out, it would redirect to `/login` |
| Red `#e11f25` is 4.75:1 on white, about 4.4:1 on the page grey, 4.0:1 on near-black | Red is for fills, bars, borders, icons. Text on the dark frame uses `#ff5a5f` |
| `capital-view.tsx:319` is the only red text link in a screen; it looks like a loss | Dark text, red underline |
| `stat-card.tsx:31` already sizes the value to the card | Keep it; the hero gets its own size |
| `sign-out-button.tsx:30` is 28px high. Its error (line 42) sets no colour, so on the dark frame it is dark on dark | 44px button; readable error. At 44px the error no longer fits the 56px header, so it drops below it |
| `login-form.test.tsx` expects exactly 3 inputs and buttons, disabled in the server's HTML | No extra login control. Disabled fields must look calm: every login page load starts with them |
| `--input` `#e5e7eb` is about 1.2:1 on white | Darker field border (3:1) |
| `loading.tsx` blocks nearly match the page; `ui/dialog.tsx:34` overlay is 10% black | White card skeletons; 45% overlay |
| `statement-detail.tsx:92` prints through `print:[&>div]:block print:[&>ul]:hidden` | In `data-table.tsx` the `ul` and table `div` stay direct children of the root |
| No ancestor of the statement (`layout`, `app-shell`, `SurfaceCard`) has transform, filter or contain. `StatCard` has `@container` | `position: fixed` can repeat per page if the watermark is not inside a `StatCard`. No step may add such a property to those ancestors |
| e2e finds elements by words | No new visible text, no logo link, icons `aria-hidden` |

Rejected: logo as a link; red focus ring; filled red nav row; logo in loading and empty states; hero on `/capital` and investor detail (breaks the paired phone grid); dark table header; round logo tile (the car sticks out past the wheel, so a circle would shrink the logo).

Server code, collections, money rules, worked examples: **none**.

## 2. Tokens (`globals.css`)
| Token | Value |
| --- | --- |
| `--primary`, `--chart-2` | `#e11f25` |
| `--foreground` and the `card`/`popover`/`secondary`/`accent` foregrounds | `#0c1011` |
| `--background` / `--muted`, `--secondary`, `--accent` | `#f4f5f5` / `#eceeee` |
| `--muted-foreground` / `--border` / `--input` | `#55595a` / `#dfe1e1` / `#8c8f90` |
| `--ring`, `--chart-1` | `#393939` |
| `--sidebar` / `--sidebar-accent` / `--sidebar-border` | `#0c1011` / `#232829` / `#393939` |
| `--sidebar-foreground` / `--sidebar-accent-foreground` | `#e6e7e7` / `#ffffff` |
| `--sidebar-primary`, `--sidebar-ring` / `--sidebar-primary-foreground` | `#ff5a5f` / `#0c1011` |
| `--destructive` | `#a81818` (was `#b91c1c`): badges on tinted cards measured 4.28:1 |
| `--success` | `oklch(0.44 0.13 155)` (was 0.52 0.14): badges on tinted cards measured 3.59:1 |
| warning, info, radius | unchanged |
| `.dark` | replace every hue 175 and 200 value with neutral or logo equivalents; primary `#ff5a5f` on `#0c1011`. No toggle |

Also: `.dark-backdrop` = near-black to charcoal with a soft red glow; new `.brand-hero` = the same idea with `background-image` only, over `bg-sidebar`; `@page { size: A4 portrait; margin: 12mm; }` (the statement is the only screen made for print).

## 3. Steps
Agents do not commit. After each wave the coordinator runs `pnpm lint` and `pnpm typecheck`, then commits that wave's files. File sets do not overlap.

### Wave 0
- [x] **0. Baseline** (test-runner, then coordinator in a browser; section 5). Lint, typecheck, vitest, build, e2e. Screenshots of every route at 360 and 1440; PDF of a short and a multi-page statement, noting blank pages or cut-off columns. No file changes.

### Wave 1 (1, 2, 3 in parallel)
- [x] **1. Assets** (ui-builder). Python Pillow script in the scratchpad, sources in `docs/design/logo/`. Create:
  - `public/brand/logo-tag.webp`: cropped to its bbox, 1000px high (sharp at 170mm in print), transparent
  - `public/brand/logo-wheel.webp`: cropped to its bbox, 256px square, transparent
  - `src/app/favicon.ico` (16/32/48) and `src/app/icon.png` (192): whole wheel edge to edge on a white rounded tile
  - `src/app/apple-icon.png` (180): wheel on white with about 8% margin, since iOS rounds the corners

  Crop and resize only; never redraw. Accept: agent views each file, nothing cut off; tag under 120 KB, wheel under 30 KB.
- [x] **2. Tokens and metadata** (ui-builder). `src/app/globals.css`, `src/app/layout.tsx` (`viewport.themeColor` `#0c1011`; title and description unchanged). Accept: section 2 values, no hue 175/200 left.
- [x] **3. Test first** (test-writer). Create `src/test/brand-components.test.tsx` (`pnpm vitest run --project unit`): a linked `StatCard` keeps its accessible name with and without `icon` and `variant="hero"`; its icon is `aria-hidden`; `BrandMark size="lg"` has one image with alt "Shift N' GO, The car shop"; the small mark's image has empty alt beside visible text; `BrandWatermark` is `aria-hidden` and adds nothing to the accessible tree. Accept: fails only because the new props and component are missing.

### Wave 2 (4, 5, 6 in parallel; after wave 1)
- [x] **4. Cards, tables, states** (ui-builder). `stat-card`, `list-card`, `data-table`, `empty-state`, `page-header`, `section` in `src/components/app/`; `src/components/ui/table.tsx`; `src/app/(protected)/loading.tsx`.
  - `StatCard`: `icon?: LucideIcon` in a near-black chip with a `--sidebar-primary` icon; `variant?: "default" | "hero"` (`bg-sidebar brand-hero`, value 28px, sub text `text-sidebar-foreground`). Keep `@container` and the existing value clamp
  - `DataTable`: muted header, 600 weight, stronger row hover, wrapper `overflow-hidden`; keep the direct-child structure
  - `EmptyState`: white card, neutral icon circle, same words. `loading.tsx`: title, four tiles, five rows; keep "Loading" and `motion-safe`
  - `PageHeader`, `Section`: spacing and weight only

  Accept: step 3 `StatCard` tests pass; a crore amount still fits a tile at 360px.
- [x] **5. Brand components, frame, login** (ui-builder). `brand-mark`, `sidebar`, `app-shell`, `bottom-nav`, new `brand-watermark` and `index.ts` in `src/components/app/`; `src/app/(protected)/sign-out-button.tsx`; `src/app/login/{page,login-form}.tsx`.
  - `BrandMark`: `size="sm"` = wheel on a 44px white `rounded-lg` tile, name in white (text stays exactly `SHIFT N' GO` as today), "The car shop" (not uppercase, 11px or more); `size="lg"` = tag logo, size set by `className`. Drop `"use client"`. Images load eagerly and unoptimised, so print never waits (check the installed Next image docs)
  - `BrandWatermark`: section 4
  - Active nav: logo-red bar, `--sidebar-primary` icon; bottom nav gets a 3px red bar on top of the active tab
  - Sign out: 44px in both looks; `onDark` error in `text-sidebar-foreground`, placed under the phone header below `lg`. Sign-out logic unchanged
  - Login: tag logo centred, about 176px high on phone, 224px on laptop. Fields, disabled-until-ready, wording and sign-in logic unchanged

  Accept: `BrandMark`, `BrandWatermark` and `login-form` tests pass; login fits 360x640 without sideways scroll; header stays 56px.
- [x] **6. Overlays and controls** (ui-builder). `src/components/app/{drawer,modal,form-section}.tsx`; `src/components/ui/{dialog,input,select,button}.tsx`.
  - Overlay `bg-black/45`; drawer and dialog titles 18px/600; drawer header with a short red bar; white field background; disabled fields `bg-muted`; `outline` button `bg-card`
  - Keep names, roles, focus handling, Close and the `destructive` variant

  Accept: focused, invalid and disabled fields look different; Esc and Close work; no harsh grey flash as login loads.

### Wave 3 (7, 8, 9 in parallel; after wave 2)
- [x] **7. Home and More** (ui-builder). `dashboard/dashboard-view.tsx`: hero on "Company free balance", icons on the eight tiles, matching `nav.ts` where a tile links to that screen; investor cards (cash, bank, in cars) unchanged. `more/page.tsx`: same icon chip. Accept: every label, value, `sub`, `meta` and `href` unchanged in the diff.
- [x] **8. List and capital screens** (ui-builder). Icons on summary tiles in `expenses/expenses-list.tsx`, `receivables-payables/rp-list.tsx`, `commissions/commissions-list.tsx`, `park-sell/park-sell-list.tsx`, `confidential/confidential-list.tsx`; `Source` link style in `capital/capital-view.tsx`. No icons where tiles carry percentage badges (`/capital`, `/investors`, investor detail): no room at 360px. Accept: confidential amounts still masked on every visit.
- [x] **9. Statement** (ui-builder). `statements/[id]/statement-detail.tsx` only, as section 4. Accept: section 4 checks; no figure, row or wording changed in the diff.

### Wave 4
- [x] **10. Design docs** (ui-builder; parallel with 11). `docs/design/brand-ui-rules.md`: tokens (3), no red text except loss and error (4), hero, icon chip (5, 6), frame, login, print and watermark (7), logo files, crop boxes and which logo goes where (8), checklist (9). `docs/design/project-profile.yaml`: `brand_color`, `neutral_family`, `illustration_style`, `print_export`. `docs/design/README.md`: link this plan.
- [x] **11. Verify** (section 6). test-runner for commands, coordinator in the browser.
- [x] **12. Fix** (ui-builder, one run per cause). Only bugs this change caused, in files listed above; also `app-shell.tsx` print classes if the PDFs show blank pages. Repeat the affected checks.
- [x] **13. Reviews.** `security-auditor`: confidential profit appears nowhere new. `profit-engine-reviewer`: only if a money expression appears in the diff (none should).

### Wave 5
- [x] **14. Feature docs** (small-edit; after 12). In each file update "Today" where the look is described, "Known issues" (add unfixed bugs from step 11; remove a "not checked in a browser" note only for what was opened), and one change log line saying what changed **on that page** and what was checked:
  - `login-and-shell` (logos, icons, frame, Sign out size and error, skeleton), `home` (hero, icons), `statement-detail` (logo, watermark, A4 print), `capital` (source link), `confidential` (icon; masking unchanged)
  - `office-expenses`, `receivables-payables`, `commissions`, `park-and-sell` (tile icon, table, drawers)
  - `cars-list`, `add-car`, `car-detail`, `car-sale`, `investors`, `investor-detail`, `statements` (shared card, table, field and drawer look)
  - `README.md`: the cross-screen "not checked in a browser" line, to match what step 11 opened

## 4. Statement logo and watermark
**Heading:** `BrandMark size="lg"`, 80px wide (about 130px high), left of the heading block. The status and period block wraps below it on a phone.

**`BrandWatermark`:** a wrapper with `aria-hidden`, `pointer-events-none`, `select-none`, `-z-10` and a centred flex layout, holding one real `<Image alt="">` of the tag at `opacity-[0.06]`. A real image, because browsers drop CSS backgrounds when printing.

| | On screen | In print |
| --- | --- | --- |
| Wrapper | `absolute inset-0` in the statement card | `print:fixed print:inset-0`: repeats on each page in Chromium, centred in the page area |
| Image size | height `min(70%, 35rem)`, at most 60% wide | `print:h-[170mm]`, width auto (about 105mm), no max |
| Statement `SurfaceCard` | `relative isolate`: watermark sits above the card's white and below the text | `print:isolation-auto print:bg-transparent`: watermark sits behind everything on the page |

It is a direct child of the statement card, before the heading, never inside a `StatCard`.

**Nothing inside may cover it:** both `StatCard`s get `bg-transparent`; on the `DataTable` `className` make the table wrapper, `thead` and phone cards transparent (`[&>div]`, `[&_thead]`, `[&_li>div]`). Keep the two existing `print:` rules; add `print:[&_tr]:break-inside-avoid`. Change this only here, not in the shared components.

**Contrast:** at 6% the darkest part of the watermark is about `#f0f0f0`, so muted, green and red text should stay above 4.5:1. Measure it on screen.

## 5. Running it safely
- The main session starts a throwaway in-memory MongoDB replica set (`mongodb-memory-server`), runs `pnpm db:setup` and `pnpm db:seed` against it, and serves the app on port 3100. No Docker.
- **The owner's MongoDB on `127.0.0.1:27017` must never be touched.** Before any script or server starts, set `MONGODB_URI`, `MONGODB_ADMIN_URI` (both the throwaway port, never 27017), `MONGODB_DB`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:3100`, `E2E_EMAIL` and `E2E_PASSWORD` in the shell. Do not read, copy or create `.env*`.
- e2e: `PORT=3100`, `BASE_URL=http://localhost:3100`, `CI` unset, WebKit installed. The app allows 5 sign-ins a minute and the run uses 4, so wait a minute before and after it.
- Multi-page statement: record about 60 small deposits for one test investor in the throwaway database, then make a draft and an approved statement.

## 6. Verification matrix (360px and 1440px each)
| Route | Also open |
| --- | --- |
| `/login` | wrong password message; the non-owner message needs a second user, so list it as not checked if there is none |
| `/dashboard` | Mark paid drawer, investor cards |
| `/more`, all nav items | active state, Sign out and its error (server stopped) |
| `/cars`, `/cars/new` | Add car drawer, funding rows with cash/bank split, select menu |
| `/cars/[id]` (unsold and sold) | contribution and expense add/edit/remove, Record sale, investor returns split, confirm, Edit sale |
| `/investors`, `/investors/[id]` | New investor, Deposit, Withdraw and confirm, Transfer, negative balance alert |
| `/statements`, `/statements/[id]` | New statement, Approve confirm, print checks below |
| `/park-sell` | Add/Edit car, Record sale and confirm, Cancel sale |
| `/commissions` | Add/Edit, Delete confirm |
| `/expenses` | Add/Edit, Monthly templates and delete, Mark paid, Mark unpaid |
| `/receivables-payables` | Add/Edit, Mark as settled, reopen and delete confirms |
| `/confidential` | Show amounts, Add, Remove confirm |
| `/capital` | Deposit, Withdraw, Transfer, Reverse, filters, paging |

On each: no sideways scroll or clipped amount, contrast 4.5:1, visible focus, targets 44px on phone, no console error, empty and loading states, brand red never mistaken for loss or error, same words and figures as the step 0 screenshots.

**Print (Chromium, A4 portrait, PDF viewed page by page), one-page and multi-page, draft and approved, with "Background graphics" off and on:**
- Logo beside the heading on page 1; watermark once on **every** page, centred, same size, behind the text
- Every figure and row readable and identical to the screen; no row split across pages; no column cut off; no added blank page
- App frame, buttons and page title not printed; images present on the first print after a fresh load

Then lint, typecheck, vitest, build, e2e. List anything not opened as **not checked**. Money bugs and older bugs are reported, not fixed.

## 7. Risks
- Per-page repeat of `position: fixed` is Chromium behaviour. Safari, including iPhone, may show the watermark on the first page only. Print from Chrome or Edge.
- The wheel lettering cannot be read at 16 to 44px; the name beside it does that job, except in the browser tab.
- The car in the artwork has a small shield on its front wing that resembles a carmaker's badge. It may be visible on printed statements; the owner should know.
- Darker field borders are the most noticeable change on forms; one token to revert.
- Not fixed here: unused starter files `public/*.svg`.

## Questions for the owner
None open.
