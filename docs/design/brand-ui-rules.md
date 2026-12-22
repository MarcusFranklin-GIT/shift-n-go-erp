# Shift N GO brand UI rules

**Reference site (look only, never modify it): https://shift-n-go.web.app/**

These rules say how the ERP takes its look from the public sales site. The steps to apply them are in
[`../plans/ui-brand-refresh.md`](../plans/ui-brand-refresh.md).

Where these rules disagree with `project-profile.yaml`, `ui-contract.md` or `ux-reference.md` on
colour, font, frame or card style, **these rules win**. Everything else in those files still applies.

All values you need are written below. You do not need to open the reference site.

## 1. What to take from the site, and what to leave

| Take | Leave |
| --- | --- |
| Red brand colour | Blue and purple buttons on the car cards |
| Dark slate frame | Dark background behind forms, tables and money |
| Inter font, bold headings | Very large hero type (72px) |
| Rounded white cards with a soft shadow | Cards that lift or zoom on hover, glass blur |
| Short red bar under a page title | Gradient blobs, pulsing shapes, scroll animation |
| Logo in the top bar | Floating WhatsApp and call buttons |

The site sells cars to the public. The ERP is where the owner handles money. Copy the identity, not
the marketing effects.

## 2. Decided by the owner (22 Dec 2026)

1. **Dark frame, light work area.** Sidebar, phone header, bottom nav and login page are dark slate.
   Page content stays white cards on a light grey background.
2. **Main buttons are brand red.**

## 3. Colour tokens

Change values in `src/app/globals.css` only. Screens never get raw colour classes or hex values.

### Light theme (`:root`)

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#f5f6f8` | page |
| `--foreground` | `#111827` | text |
| `--card`, `--popover` | `#ffffff` | cards, drawers, menus |
| `--card-foreground`, `--popover-foreground` | `#111827` | |
| `--primary` | `#dc2626` | main buttons, links, active state |
| `--primary-foreground` | `#ffffff` | 4.8:1 on primary |
| `--secondary`, `--muted`, `--accent` | `#f1f2f4` | quiet surfaces |
| `--secondary-foreground`, `--accent-foreground` | `#111827` | |
| `--muted-foreground` | `#4b5563` | secondary text |
| `--destructive` | `#b91c1c` | errors, losses, delete |
| `--success` | keep current | profit |
| `--warning` | keep current | |
| `--info` | keep current | |
| `--border`, `--input` | `#e5e7eb` | |
| `--ring` | `#334155` | focus ring, slate so a focused field never looks like an error |
| `--chart-1` to `--chart-5` | `#334155`, `#dc2626`, `#16a34a`, `#d97706`, `#2563eb` | |
| `--sidebar` | `#111827` | dark frame |
| `--sidebar-foreground` | `#e5e7eb` | |
| `--sidebar-primary` | `#f87171` | red on dark |
| `--sidebar-primary-foreground` | `#111827` | |
| `--sidebar-accent` | `#1f2937` | active and hover row |
| `--sidebar-accent-foreground` | `#ffffff` | |
| `--sidebar-border` | `#374151` | |
| `--sidebar-ring` | `#f87171` | |

### Dark theme (`.dark`)

Nothing turns dark mode on today. Do not add a toggle. Only set `--primary: #ef4444`,
`--primary-foreground: #111827`, `--ring: #94a3b8` so it matches if it is turned on later.

## 4. Red means two things: keep them apart

| Case | How it looks |
| --- | --- |
| Main action | Filled red button |
| Delete, reverse, reject | On the screen: tinted or outlined button (existing `destructive` variant), never filled. Inside `ConfirmDialog`: the darker `--destructive` red it already uses, with the verb on the button |
| Loss | Minus sign and, where there is a label, the word "Loss". Never colour alone |
| Profit | Green with `+` |
| Highlighted card (`tone="primary"`) | White card with a red border, no red wash, so it cannot be read as an error |
| Focused field | Slate ring |
| Invalid field | Red border plus a message |

## 5. Type

- **Inter** for everything, loaded with `next/font/google`. Geist Mono stays for registration numbers.
- Page title `h1`: 20px phone, 24px from `lg`, weight 700.
- Section title `h2`: 16px, weight 600.
- Money in stat cards: 20px, weight 700, tabular numbers.
- Sentence case. No all-caps labels. No italic.

## 6. Shape and depth

- Cards: `rounded-xl`, 1px border, `shadow-sm`. A card that is a link gets `shadow-md` and a red
  border on hover. No movement, no scale.
- Buttons and inputs: `rounded-lg`, as now.
- Badges: pill, as now.
- Button hover: darker red (mix primary with black by about 12%), never a lighter or see-through red.
- Motion: only the drawer and dialog transitions that exist today.

## 7. Frame

- **Sidebar (`lg` and up):** `bg-sidebar`. Logo at the top. Active item: `bg-sidebar-accent`, white
  text, 3px red bar on the left, red icon.
- **Phone header:** one row, 56px, `bg-sidebar`, logo left, sign out right. Check the sign out button
  is readable on dark.
- **Bottom nav (phone):** `bg-sidebar`, inactive `text-sidebar-foreground`, active
  `text-sidebar-primary` with the heavier icon stroke it already has.
- **Page title:** short red bar under it (40px wide, 4px high), added once inside `PageHeader`.
- **Login:** full-screen dark slate gradient (`#111827` to `#1f2937` to `#000000`), one white card in
  the middle with the logo, the two fields and a full-width red button.
- **Print:** unchanged. The frame stays `print:hidden`; printed statements stay black on white.

## 8. Logo

Expected file: `public/shiftngo-logo.png`, supplied by the owner. If it is not in the repo, show the
text "SHIFT N' GO" in bold, red on light or `--sidebar-primary` on dark, with "The car shop" small
beneath it. Do not download it, draw it or invent one. Put this in one component, `BrandMark`, so
adding the file later changes one place.

The logo artwork has black lettering, so on the dark frame place it on a small white rounded tile.

## 9. Done means

- [ ] No raw colour classes or hex values in `src/app/**/*.tsx`.
- [ ] Every screen reads well at 360px and at 1440px, with no sideways scroll.
- [ ] Text contrast at least 4.5:1, including everything on the dark frame.
- [ ] Every control is still at least as large as before, with a visible focus ring.
- [ ] No text, label, route, field or behaviour changed (the end-to-end test depends on the words).
- [ ] Confidential figures appear exactly where they did before.
