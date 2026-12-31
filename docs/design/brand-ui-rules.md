# Shift N GO brand UI rules

The look comes from the owner's two logos: logo red, near-black, charcoal and silver.
Plan: [`../plans/ui-logo-theme.md`](../plans/ui-logo-theme.md). It replaces the colours and logo rules of
the earlier [`../plans/ui-brand-refresh.md`](../plans/ui-brand-refresh.md).

Where these rules disagree with `project-profile.yaml`, `ui-contract.md` or `ux-reference.md` on
colour, font, frame or card style, **these rules win**. Everything else in those files still applies.

## 1. Idea

Dark frame, light work area. Sidebar, phone header, bottom nav and login backdrop are near-black.
Page content is white cards on a light grey page. Main buttons are logo red. No marketing effects:
no card that lifts or zooms, no glass blur, no scroll or pulsing decoration.

## 2. Decided by the owner (24 Dec 2026)

- Wheel logo, with the name beside it, in compact places: sidebar, phone header. The wheel alone for
  the browser tab and app icon.
- Tag logo where there is room: login and statements. No car-only crop.
- Statements, on screen and in print: tag logo beside the heading and a faint tag watermark behind.

## 3. Colour tokens

Values live in `src/app/globals.css` only. Screens never get raw colour classes or hex values.

### Light theme (`:root`)

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#f4f5f5` | page |
| `--foreground`, `--card-foreground`, `--popover-foreground`, `--secondary-foreground`, `--accent-foreground` | `#0c1011` | text |
| `--card`, `--popover` | `#ffffff` | cards, drawers, menus, fields |
| `--primary`, `--chart-2` | `#e11f25` | logo red: main buttons, bars, borders, underlines |
| `--primary-foreground` | `#ffffff` | 4.75:1 on primary |
| `--secondary`, `--muted`, `--accent` | `#eceeee` | quiet surfaces, table header, disabled fields |
| `--muted-foreground` | `#55595a` | secondary text |
| `--destructive` | `#a81818` | errors, losses, delete (darker than the brand red) |
| `--success` | `oklch(0.44 0.13 155)` | profit; readable on tinted cards |
| `--warning`, `--info` | unchanged oklch values | |
| `--border` | `#dfe1e1` | card and divider lines |
| `--input` | `#8c8f90` | field border, about 3:1 on white |
| `--ring`, `--chart-1` | `#393939` | focus ring, so a focused field never looks like an error |
| `--chart-3`, `--chart-4`, `--chart-5` | `#16a34a`, `#d97706`, `#2563eb` | |
| `--radius` | `0.5rem` | |
| `--sidebar` | `#0c1011` | dark frame |
| `--sidebar-foreground` | `#e6e7e7` | |
| `--sidebar-primary`, `--sidebar-ring` | `#ff5a5f` | red on dark |
| `--sidebar-primary-foreground` | `#0c1011` | |
| `--sidebar-accent` | `#232829` | active and hover row |
| `--sidebar-accent-foreground` | `#ffffff` | |
| `--sidebar-border` | `#393939` | |

### Dark theme (`.dark`)

Nothing turns dark mode on, and there is no toggle. The `.dark` block holds neutral and logo values
(primary `#ff5a5f` on `#0c1011`) in case it is turned on later.

### Backdrops (utilities in `globals.css`)

| Class | What | Where |
| --- | --- | --- |
| `.dark-backdrop` | near-black to charcoal, soft red glow at the top | login |
| `.brand-hero` | the same idea, glow top right; `background-image` only, so pair it with `bg-sidebar` | hero tile |

## 4. Red means two things: keep them apart

| Case | How it looks |
| --- | --- |
| Main action | Filled logo-red button; hover mixes 12% black |
| Delete, reverse, reject | On the screen: the tinted `destructive` button. Inside `ConfirmDialog`: filled `--destructive`, with the verb on the button |
| Loss | Minus sign in `--destructive` and, where there is a label, the word "Loss". Never colour alone |
| Error | `--destructive` text or border plus a message |
| Profit | Green with `+` |
| Highlighted card (`tone="primary"`) | White card with a red border, no red wash |
| Text link in a screen | Dark text with a red underline (`text-foreground underline decoration-primary`) |

- No red text in screens except loss and error. Logo red is for fills, bars, borders and icons: it is
  4.35:1 on the page grey and 4.0:1 on near-black.
- Red on the dark frame uses `--sidebar-primary` (`#ff5a5f`).

## 5. Type and shape

- **Inter** for everything (`next/font/google`). Geist Mono stays for registration numbers.
- Page title `h1`: 20px phone, 24px from `lg`, weight 700, with a 40x4px red bar under it
  (`PageHeader`).
- Section title `h2`: 16px, weight 600.
- Money in stat cards: up to 20px (28px in the hero), weight 700, tabular numbers. It shrinks with
  the card, so crore amounts fit two-up on a phone.
- Sentence case. No all-caps labels (the name "SHIFT N' GO" is the one exception). No italic.
- Cards: `rounded-xl`, 1px border, `shadow-sm`. A card that is a link gets `shadow-md` and a red
  border on hover. No movement.
- Motion: only the drawer, dialog, menu and `motion-safe` skeleton animations.

## 6. Shared components

| Component | Look |
| --- | --- |
| `StatCard icon` | 32px near-black chip with a 16px `--sidebar-primary` icon, `aria-hidden`. Top right on a tile 11rem or wider, above the label on a narrower one |
| `StatCard variant="hero"` | `bg-sidebar brand-hero`, 20px padding, white value up to 28px, label and sub in `--sidebar-foreground`, chip on `--sidebar-accent` |
| `DataTable` | White wrapper; `--muted` header with weight 600; rows turn `--muted` on hover. Phone cards below `lg` |
| `EmptyState` | White card with a neutral icon circle and the message |
| `Drawer` | Title 18px/600 with a short red bar under it |
| Dialogs and drawers | Overlay `bg-black/45` |
| Fields and `outline` buttons | White (`bg-card`); disabled fields are `bg-muted` with a light border |
| `(protected)/loading.tsx` | White card skeletons: a title, four tiles, five rows |

- One hero per screen, for the one headline figure. Today: "Company free balance" on Home.
- Icons go on summary tiles and match `nav.ts` where the tile links to that screen. Leave them off
  tiles that carry percentage badges (`/capital`, `/investors`, investor detail): no room at 360px.
- The More page list uses the same icon chip.

## 7. Frame, login and print

- **Sidebar (`lg` and up):** `bg-sidebar`, `BrandMark` in a 72px top block. Active item:
  `bg-sidebar-accent`, white text, 3px logo-red bar on the left, `--sidebar-primary` icon.
- **Phone header:** one row, 56px, `bg-sidebar`, `BrandMark` left, sign out right.
- **Bottom nav (phone):** `bg-sidebar`; inactive `--sidebar-foreground`; active
  `--sidebar-primary`, heavier icon stroke and a 3px logo-red bar on top of the tab.
- **Sign out:** 44px high. On the dark frame its error is `--sidebar-foreground`; below `lg` it hangs
  under the header.
- **Login:** `.dark-backdrop`, one white card (max 384px, `rounded-2xl`, 4px red top border) with the
  tag logo centred (176px high, 224px from `lg`), the two fields and a full-width red button.
  Fields are disabled until the page is ready. The logo is not a link.
- **Theme colour:** the browser `themeColor` is `#0c1011`.
- **Print:** `@page` is A4 portrait with 12mm margins (global). Sidebar, header, bottom nav and the
  page header stay `print:hidden`.

- Investor, car and owner statements share one sheet (`src/components/app/statement-sheet.tsx`) and print button, so they look the same on screen and in print.

### Statement logo and watermark

- Heading: `BrandMark size="lg"` 80px wide, left of the statement title.
- `BrandWatermark` is the first child of the statement `SurfaceCard`, which needs
  `relative isolate print:isolation-auto print:bg-transparent`. It is a real `<Image>` (print drops
  CSS backgrounds) at 6% opacity, `aria-hidden`, behind the text.
- On screen: centred in the card, height the smaller of 70% and 35rem, at most 60% wide. In print:
  `position: fixed`, 170mm high, so Chromium repeats it on every page. Safari may show it on the first
  page only: print from Chrome or Edge.
- Nothing inside the card may have its own background: both `StatCard`s and the `DataTable` are made
  transparent there, not in the shared components. Rows do not split across pages.
- No ancestor of the statement may get `transform`, `filter` or `contain`, and the watermark never
  goes inside a `StatCard` (`@container`): either would stop the per-page repeat.

## 8. Logo files

Sources are in `docs/design/logo/` (2000x2000, transparent). Crop and resize only; never redraw.

| Source | Crop box (left, top, right, bottom) |
| --- | --- |
| `shiftngo-tag.webp` | 448, 86, 1553, 1876 |
| `shiftngo-wheel.webp` | 193, 173, 1829, 1838 |

| File | Made as | Used by |
| --- | --- | --- |
| `public/brand/logo-tag.webp` | tag, 617x1000, transparent | login, statement heading and watermark |
| `public/brand/logo-wheel.webp` | wheel, 256x256, transparent | `BrandMark` small |
| `src/app/favicon.ico` | wheel on a white rounded tile, 16/32/48 | browser tab |
| `src/app/icon.png` | the same tile, 192x192 | app icon |
| `src/app/apple-icon.png` | wheel on white with 8% margin, 180x180 | iOS home screen |

Logos are used through `BrandMark` and `BrandWatermark` (`src/components/app/`):

- `size="sm"` (default): wheel on a 44px white `rounded-lg` tile, "SHIFT N' GO" in white with "The
  car shop" (11px) beneath. For the dark frame only. The image has empty alt.
- `size="lg"`: tag logo with alt "Shift N' GO, The car shop", sized by `className`.
- Images load eagerly and unoptimised, so print never waits for them.

## 9. Done means

- [ ] No raw colour classes or hex values in screens (`bg-white` behind the wheel and `bg-black/45`
      on the overlay live in components).
- [ ] No red text except loss and error.
- [ ] Every screen reads well at 360px and at 1440px, with no sideways scroll or clipped amount.
- [ ] Text contrast at least 4.5:1, including everything on the dark frame.
- [ ] Controls are at least 44px on phone, with a visible focus ring.
- [ ] Focused, invalid and disabled fields look different.
- [ ] Statements checked in print preview: logo on page 1, watermark on every page, nothing cut off.
- [ ] Confidential figures appear exactly where they did before.
