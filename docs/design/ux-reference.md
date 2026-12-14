# Universal UX Flow & Interface Design Reference
### For Web, Desktop, and Mobile Applications — Agent Instruction Set

> **How to use this document:** This file is written to be fed to an AI coding/design agent as a standing reference. Every section gives concrete, testable rules (numbers, not vibes) so the rules can be applied directly to code and layout decisions. Where platforms disagree (e.g. macOS vs Windows button order), the difference is called out explicitly rather than averaged away. Treat Section 1 (core principles) as always-on; treat Sections 8+ as platform switches you apply on top of it.

---

## 1. Core UX Principles (apply everywhere, on every platform)

These are platform-agnostic. They come from Jakob Nielsen's 10 usability heuristics (Nielsen Norman Group), still the industry-standard checklist since 1994, plus a few foundational interaction-design laws.

| # | Heuristic | Agent rule |
|---|---|---|
| 1 | Visibility of system status | Never leave the user guessing. Every action gets feedback within ~100ms (instant) to ~1s (spinner/skeleton). Show loading, saving, syncing, offline, and error states explicitly. |
| 2 | Match between system and the real world | Use the user's vocabulary, not internal/database terms. "Delete" not "Purge record." Order info in the logical/real-world sequence (e.g., shipping form: name → address → payment). |
| 3 | User control and freedom | Always provide an obvious exit: Cancel, Back, Undo, Esc-to-close. Support undo for destructive-but-recoverable actions instead of only a confirm dialog. |
| 4 | Consistency and standards | Same action = same label, icon, and position everywhere in the product. Follow platform conventions (Section 8) instead of inventing new ones. |
| 5 | Error prevention | Prefer constraints and confirmations over error messages. Disable a submit button until required fields are valid; use input masks; confirm before destructive actions. |
| 6 | Recognition rather than recall | Show options rather than making users remember them. Autocomplete, recently used lists, visible labels (not icon-only, unless universally recognized: search, close, menu). |
| 7 | Flexibility and efficiency of use | Give power users accelerators (keyboard shortcuts, bulk actions, saved filters) without cluttering the interface for novices — this is progressive disclosure. |
| 8 | Aesthetic and minimalist design | Every element on screen must earn its place. If removing it doesn't hurt the task, remove it. Competing visual signals (too many colors/weights) dilute the one action that matters. |
| 9 | Help users recognize, diagnose, and recover from errors | Error messages are plain language, state what went wrong, and state how to fix it. No raw error codes or stack traces in user-facing UI. |
| 10 | Help and documentation | Not always needed, but when it is, it should be short, task-focused, and searchable — not a wall of text. |

**Supporting laws to bake into layout math:**
- **Fitts's Law** — the time to reach a target depends on its size and distance. Make frequent/important targets large and close to where the user's attention already is (see thumb-zone rules in §3.3 and §8.2).
- **Hick's Law** — more choices = slower decisions. Cap primary navigation and primary actions per screen; push secondary options into overflow menus, settings, or a second step.
- **Progressive disclosure** — show only what's needed for the current step; reveal advanced/rare options on demand (an "Advanced" toggle, a second screen, a tooltip) rather than up front.
- **Mobile-first / responsive-first design** — design the smallest viewport first (≈360–390px), then progressively enhance for tablet and desktop. In 2026, mobile accounts for the majority of global web traffic, and Google indexes the mobile version of a site first, so treating mobile as the primary design target (not an afterthought) is now the default assumption, not an edge case.

---

## 2. Information Architecture & Navigation

### 2.1 Website (marketing sites, web apps, dashboards)
- **Header** is sticky or static at the top: logo (links to home) on the far left, primary nav center/left, account/CTA on the far right. This left-to-right priority order matches how LTR-language users scan (F-pattern / Z-pattern reading).
- **Primary navigation**: 5–7 top-level items max (Hick's Law). If you need more, group into dropdown/mega-menus by category, not by internal org-chart structure.
- **Breadcrumbs** for any content nested more than 2 levels deep (e.g. Home > Category > Subcategory > Item). They give free "you are here" context and a one-click way up.
- **Footer**: sitemap-style link groups, legal links, contact/social — the "everything else" catch-all. Users scroll here when the header didn't have what they wanted.
- **Above the fold**: the first viewport must communicate what the product/page is and what to do next (one clear primary CTA) without scrolling.
- **Search**: if the site has more than ~30 distinct pages/products, add a visible search box in the header, not buried in a menu.
- **Back-button / URL state**: every meaningful view change (filter applied, tab switched, modal opened) should be reflected in the URL where feasible, so browser Back/Forward and refresh don't lose user context.

### 2.2 Mobile app
- **Bottom tab bar** for 3–5 top-level, always-available destinations (e.g. Home, Search, Activity, Profile). This is the default choice for primary navigation — bottom nav keeps options always visible, which measurably increases feature discovery versus hiding them behind a hamburger icon.
- **Hamburger / drawer menu** only for secondary, low-frequency destinations (Settings, Help, Legal, account switch) — never for something the user needs several times per session.
- **Hybrid pattern**: tab bar with a "More" tab as the 5th slot, opening a list of secondary sections, is a well-tested compromise when you have more than 5 sections.
- **Navigation bar (top)**: screen title, optional back chevron on the left, at most 1–2 contextual icon actions on the right (e.g. search, edit). Don't duplicate an action that's already in the tab bar.
- **Gestures**: swipe-back (iOS) and system back gesture/button (Android) must always work — never trap the user in a screen with no way back except a custom button they have to find.
- **Depth**: keep any single task reachable within 3 taps from the home tab. If a flow needs more steps than that, it should be its own guided flow (see §6), not nested menus.

### 2.3 Desktop application (Windows / macOS / cross-platform via Electron etc.)
- **Menu bar**: macOS puts the app menu bar at the top of the *screen*, not the window (Apple menu → App name → File → Edit → View → Window → Help is the standard order). Windows/Linux apps put the menu bar inside the *window*, directly under the title bar.
- **Toolbar**: icon shortcuts for the 5–8 most-used menu commands, with tooltips showing the command name and its keyboard shortcut on hover.
- **Sidebar / panel**: for apps with a persistent object list (files, projects, conversations) — resizable, collapsible, and remembers its last width/state between sessions.
- **Keyboard shortcuts are not optional** on desktop: Ctrl/Cmd+S (save), Ctrl/Cmd+Z (undo), Ctrl/Cmd+F (find), Esc (cancel/close) are assumed to work by every desktop user. List each command's shortcut next to it in the menu — the menu doubles as a discoverability/teaching surface for the shortcut.
- **Multi-window support**: decide deliberately whether the app is single-window or supports multiple windows/tabs; don't leave it undefined, since users expect a consistent answer app-wide.
- **Context menus** (right-click) should expose the same actions available elsewhere, not new/hidden ones — consistency heuristic again.
- **Resizing**: support the OS's minimum functional resolution assumptions (design should not break below roughly 1024×768 for a resizable window) and reflow content sensibly rather than clipping it.

---

## 3. Buttons & Calls-to-Action

### 3.1 Placement & ordering — this differs by platform, so pick per-target-OS, not one universal rule

| Context | Primary action position | Cancel/secondary position | Notes |
|---|---|---|---|
| macOS dialogs | Rightmost | Immediately left of primary | Apple HIG: the button that "initiates the action" is furthest right. |
| Windows dialogs | Rightmost (modern) | Left of primary | Historically Windows put OK before Cancel reading left→right; modern Windows/Fluent apps have converged toward primary-right, matching web conventions — verify against the current Fluent guidelines for the target Windows version. |
| Web modals / dialogs | Rightmost, right-aligned group | Left of primary in the same group | The de-facto convention across almost all modern web design systems (Google Material, most SaaS products) is primary-action-right, right-aligned to the dialog. |
| Forms embedded in a page (not a modal) | Leftmost if the button group is left-aligned to the page content | — | When a button row is left-aligned to body content instead of right-aligned in a dialog, the primary action goes first (left), matching natural reading order. |
| Mobile (iOS & Android) | Primary on top when stacked vertically, or rightmost when side-by-side | Below/left of primary | Full-width stacked buttons are the mobile default; primary button is the top/first one. |
| Destructive actions (Delete, Remove) | Always visually and spatially separated from the primary safe action | Cancel is the button that receives default focus, never the destructive one | Never let "Enter" or a stray tap trigger a destructive action by accident. |

**Universal rules regardless of platform:**
- Exactly **one primary button per screen/dialog** — one strong visual anchor for "the thing to do next."
- Label buttons with a **specific verb + object**: "Save changes," "Create project," "Delete file" — never bare "Submit" or "OK" when a more specific label is possible.
- On submit: **disable the button immediately** and show an inline loading state ("Saving…") to prevent double-submits; re-enable and show the error if it fails.
- A destructive action gets its own confirmation step and uses a specific label on the confirm button itself ("Delete project," not "OK").

### 3.2 Button hierarchy
- **Primary** — filled, high-contrast, one per screen. The single most important action.
- **Secondary** — outlined or lower-contrast filled. Alternate but valid action (e.g. "Save as draft" next to "Publish").
- **Tertiary / ghost / text link** — lowest emphasis, used for optional or low-frequency actions ("Learn more," "Skip").
- **Destructive** — uses a warning/danger color (commonly red), reserved only for irreversible or high-consequence actions, and never used for a button that also happens to be the primary CTA of a screen unless the entire screen's purpose is that destructive action (e.g. a dedicated "Delete account" page).

### 3.3 Sizing, spacing, and touch targets
- **Minimum tappable target size: 44×44 pt (iOS / Apple HIG) or 48×48 dp (Android / Material Design 3)**. Treat 44px as the effective floor for any web element a touchscreen user might tap, per WCAG 2.2's target-size guidance.
- **Minimum spacing between adjacent tap targets: 8px.** Small targets need more spacing, not less — a row of tiny icons packed edge-to-edge will cause "rage taps" (accidental double/mis-taps).
- The visible icon/label can be smaller than the target — expand the invisible hit area with padding rather than inflating the icon itself.
- **Thumb zone (mobile):** place primary, frequent actions in the lower two-thirds of the screen, reachable by a thumb without regripping the device. Avoid placing critical, frequently-used actions in the top corners — that's the hardest area to reach one-handed and best reserved for low-frequency or status info.

### 3.4 Button states (must be designed/implemented for every button)
`default → hover (pointer devices only) → focus (keyboard) → active/pressed → disabled → loading`
- Focus state must be visibly distinct (outline/ring) with at least 3:1 contrast against the button's own background — this is a WCAG 2.2 requirement (2.4.11 / 2.4.13), not a nice-to-have.
- Disabled buttons should look visibly non-interactive (reduced opacity/greyed) — never rely on subtle color shifts alone.
- Loading state replaces the label with a spinner or "Verb-ing…" text (e.g. "Saving…") and disables re-clicks.

---

## 4. Forms & Input

- **Labels**: always visible, top-aligned above the field. Top-aligned labels measurably outperform left-aligned or right-aligned labels for completion speed and error rate, because the eye reads label + field in one vertical fixation instead of scanning sideways.
- **Never use a placeholder as the only label** — placeholder text disappears the moment the user starts typing, forcing them to rely on memory. Reserve placeholders for a short format example ("e.g. name@company.com") shown alongside a real label.
- **One column layout** for the form itself. Multi-column forms cause skipped fields and confusing tab order — reserve side-by-side fields only for tightly related short pairs (e.g. City / State / ZIP on one row).
- **Field order** follows the real-world logical order the user expects (matches heuristic #2 in §1).
- **Ask only for what's needed right now.** Every additional field is additional abandonment risk. Defer optional/nice-to-have fields to later (progressive profiling) instead of front-loading them.
- **Input types matched to content**: `email`, `tel`, `number`, `date` — not generic `text` — so mobile keyboards adapt automatically (numeric pad for phone numbers, @ symbol surfaced for email, etc.).
- **Validation timing**: validate a field on blur (when the user leaves it), roughly 400–600ms after they stop typing if doing real-time checks — never mid-keystroke, and never only at final submit. Inline, on-blur validation measurably reduces error rates and speeds up completion versus submit-time-only validation.
- **Error message placement**: directly below the specific field it refers to (not in a summary block at the top only), in the natural reading flow. State what's wrong and how to fix it in plain language; never rely on color alone (pair red with an icon and text, for colorblind users and WCAG 1.4.1 compliance).
- **Success state**: confirm a field is valid inline (e.g. a green check) as the user completes it, not only errors — positive reinforcement reduces anxiety in longer forms.
- **Multi-step / wizard forms**: use for any form with more than ~6–7 fields, or with conditional branching logic. Show a progress indicator (step count or bar) — multi-step forms with visible progress convert meaningfully better than long single-page forms.
- **Autofill & autocomplete**: use correct `autocomplete` HTML attributes (`name`, `email`, `tel`, `street-address`, etc.) so browsers and password managers can fill fields correctly.
- **Never reset the whole form on a single field error.** Preserve everything the user already entered.
- **Submit button** stays disabled until required fields are validly filled, or — if you allow submission earlier — clearly enumerate what's missing on attempted submit rather than silently doing nothing.

---

## 5. Feedback & System Status

| Situation | Pattern to use | Notes |
|---|---|---|
| Wait < ~500ms | No indicator, or a subtle instant micro-animation | Anything shorter than this reads as instant; a spinner would just flicker. |
| Wait > ~500ms, content-shaped | **Skeleton screen** (greyed placeholder shapes matching the eventual layout) | Skeletons make the wait feel shorter than a spinner because the user sees structure before content loads. |
| Wait, not content-shaped (e.g. a background process) | **Spinner** | Fine for short, non-layout waits — but pair with a label if it could run more than a couple of seconds ("Uploading… 40%"). |
| First-time / no data yet | **Empty state**: short explanation + one clear primary action to create the first item | Never show a literally blank screen — give the user their very next step. |
| Search / filter returned nothing | **Empty state variant**: explain no results were found, offer to clear filters or broaden the search | Distinguish this from the "brand-new, never had data" empty state — the message and CTA differ. |
| Action failed | **Inline error**, plain language, a retry action if applicable | Never a raw error code or stack trace in the user-facing UI (heuristic #9). |
| Action succeeded (minor) | **Toast/snackbar** — brief, non-blocking, auto-dismisses | Don't interrupt the flow with a modal for something the user doesn't need to actively acknowledge. |
| Action succeeded (major / destructive) | **Confirmation with Undo** where reversible (e.g. "Item deleted. Undo") | Undo is usually better UX than a blocking "Are you sure?" dialog before the fact — let the user act fast and recover if wrong, rather than slowing everyone down with a confirm step every time. |
| Permission-denied | Explain *why* access is blocked and what the user can do about it (request access, upgrade, contact admin) — not just "403" | Treat permission errors as a distinct case from generic errors; a stark, contextless denial reads as broken, not intentional. |
| Offline / connectivity lost | Persistent, unmissable banner; queue/retry actions locally where feasible rather than silently failing | Mobile sessions are frequently interrupted by network changes — design for it as the normal case, not the exception. |

---

## 6. Onboarding Flows

Onboarding is not one screen — it's the sequence from signup to the user's first real "aha" moment of value. The best flows combine 2–4 of the patterns below, chosen for the product's complexity, rather than using all of them at once.

- **Welcome/value screen(s)** — 1–3 short screens (mobile) explaining what the product does and why, before asking for any commitment. Skippable.
- **Progressive disclosure** — collect only the minimum info to get the user to a working first state; ask for anything else later, in context, when it's actually relevant. This is the single biggest lever against onboarding drop-off.
- **Instructional empty states** — the very first dashboard/home screen a new user sees should not be blank; it should be a guided empty state ("Create your first project," "Import your contacts") that doubles as the next onboarding step.
- **Setup checklist** — a persistent, dismissible checklist of 3–6 setup steps with a visible progress indicator; lets users see how close they are to being fully set up without forcing a rigid linear flow.
- **Contextual coach marks / tooltips** — point out a feature exactly when the user reaches the screen where it's relevant, not all up front in a tour nobody remembers.
- **Persona-based routing** — a short (1–3 question) branch early in signup that tailors the rest of onboarding to the user's stated goal or role.
- **Track drop-off per step.** Whatever step loses the most users is the one to fix first — usually with a smaller ask, better microcopy, or a skip option, not a full redesign.

---

## 7. Layout, Spacing & Typography

- **Spacing scale**: use an **8-point grid** — all padding, margins, and component spacing are multiples of 8 (8, 16, 24, 32, 40, 48px…). This is the basis of Google's Material Design and most major design systems, because 8 divides cleanly across common screen densities and keeps every spacing decision systematic instead of arbitrary.
- **Baseline/typography grid**: pair the 8pt spacing grid with a **4pt baseline grid** for line-heights and font sizes, since text rhythm needs finer increments than layout spacing does.
- **Grid columns**: 12-column grid for desktop/tablet layout structure is the web-design standard; collapse to 4–6 columns on mobile viewports.
- **Responsive breakpoints** (common defaults — confirm against the target design system, but these are safe defaults):

| Breakpoint | Approx. width | Typical layout |
|---|---|---|
| Small / mobile | 360–599px | Single column, stacked, bottom nav |
| Medium / tablet | 600–1023px | 2-column where useful, side nav may appear |
| Large / desktop | 1024–1439px | Full multi-column layout, persistent sidebar |
| X-large | 1440px+ | Max content width with generous margins — avoid letting text lines stretch edge-to-edge on ultra-wide screens |

- **Mobile-first CSS**: write base styles for the smallest viewport (~320–375px) first, then add complexity at larger breakpoints via `min-width` media queries — not the reverse.
- **Line length**: keep body text around 50–75 characters per line for readability; constrain max-width on text blocks rather than letting them stretch full-bleed on wide screens.
- **Visual hierarchy**: establish it through size, weight, and color contrast — not color alone. A page should have one obvious primary heading and a clear, scannable hierarchy beneath it.

---

## 8. Platform-Specific Conventions

### 8.1 Web
- Responsive by default (see §7 breakpoints); test at the smallest supported width first.
- Sticky header is optional but common; if used, keep it short (don't eat more than ~10% of viewport height) and make sure it never permanently obscures a keyboard-focused element (WCAG 2.4.11).
- Favicon, page `<title>`, and meta description matter for orientation (browser tabs, search results, bookmarks) — not just in-page content.
- Support browser back/forward and refresh without breaking app state where reasonably possible (see §2.1).

### 8.2 iOS (Apple Human Interface Guidelines)
- Three core principles: **Clarity** (legible, precise), **Deference** (UI never competes with content), **Depth** (layering/motion convey hierarchy).
- **Tab bar** at the bottom for global navigation between peer sections: 3–5 tabs, always visible.
- **Navigation bar** at the top for hierarchical drill-down within a section, with the current screen's title and a back button.
- System font: San Francisco (SF); support **Dynamic Type** so text scales with the user's OS-level accessibility text-size setting, and layouts must not truncate or break when it does.
- Swipe-from-left-edge back gesture must work everywhere a back action exists.
- VoiceOver: every interactive element needs a meaningful accessibility label, not just a visual icon.

### 8.3 Android (Material Design 3 / "Material You")
- Philosophy: literal material metaphor — elevation, shadows, and tonal color simulate physical surfaces (in contrast with iOS's flatter, translucency-based depth).
- **Navigation**: bottom navigation bar for 3–5 top destinations, or a navigation drawer for apps with a deeper/broader IA. A Floating Action Button (FAB) is the Material convention for the single most important create/compose action on a screen.
- System back button/gesture is OS-level — never intercept or disable it without a very deliberate reason (e.g. an unsaved-changes confirmation).
- Type: Roboto (or a Material 3 dynamic type system); use Material's dynamic/tonal color system rather than hardcoded hex values so the UI can adapt to system theme/wallpaper-based color where relevant.
- Minimum touch target: 48×48dp with 8dp minimum spacing (see §3.3).

### 8.4 Cross-platform mobile note
Respect each platform's native conventions rather than forcing one design language onto both — date pickers, back navigation, and tab-bar vs. drawer conventions differ meaningfully between iOS and Android, and users notice when an app "feels foreign" on their OS.

### 8.5 Desktop — Windows (Fluent Design)
- In-window menu bar and title bar (unlike macOS's screen-level menu bar).
- Use **on-object commanding**: right-click context menus, and keyboard shortcuts, so common actions don't all have to live in a menu.
- Respect the system's minimum functional resolution and allow responsive reflow of app content as the window resizes — don't design for one fixed window size.
- Every toolbar action should have an equivalent menu item and/or keyboard shortcut — don't make a feature reachable only via a toolbar icon.

### 8.6 Desktop — macOS
- App menu bar lives at the top of the **screen** (not the window), in the fixed order: Apple menu → App name → File → Edit → View → Window → Help.
- Dialog buttons: primary/initiating action is furthest right; Cancel sits immediately to its left.
- Support standard system-wide shortcuts (Cmd+Q quit, Cmd+W close window, Cmd+, preferences) — macOS users expect these to work identically across all apps.

---

## 9. Accessibility (WCAG 2.2 — the current legal/technical baseline)

Design for accessibility from the start; it is far more expensive to retrofit than to build in.

| Requirement | Minimum standard |
|---|---|
| Text contrast (normal text) | 4.5:1 against its background (WCAG AA) |
| Text contrast (large text, ≥18pt or ≥14pt bold) | 3:1 |
| Non-text UI contrast (buttons, form field borders, icons, focus rings) | 3:1 against adjacent colors — this is a separate, often-missed requirement from text contrast |
| Focus indicator | Must be visible on every interactive element when tabbed to; ring/outline must be ≥3:1 contrast against the unfocused state and roughly as large as a 2px perimeter around the element (WCAG 2.4.11 / 2.4.13) |
| Touch target size | ≥24×24px minimum (WCAG 2.2 baseline), but design to the stricter 44×44pt / 48×48dp platform standards from §3.3 whenever feasible |
| Color as sole signal | Never — always pair color with an icon, label, or pattern (e.g. don't mark an error only in red text) |
| Keyboard operability | Every interactive element reachable and operable via Tab / Shift+Tab / Enter / Space / Arrow keys alone, with a logical, predictable tab order |
| Sticky content covering focus | A focused element must never be entirely hidden behind a sticky header, cookie banner, or modal (WCAG 2.4.11) |
| Text resizing | Content must remain readable and functional when text is resized up to 200% |
| Semantic structure | Use real semantic HTML (`<button>`, `<label>`, heading levels in order, landmark regions) so assistive tech can parse the page — not `<div>` soup with click handlers |
| Alt text | Every meaningful image needs descriptive alt text; purely decorative images get empty alt (`alt=""`) so screen readers skip them |
| Motion/animation | Respect the OS-level "reduce motion" setting; don't rely on parallax or large motion effects as the only way to convey information |

---

## 10. Micro-interactions & Motion

- **Purposeful only.** Every animation should communicate something (state change, spatial relationship, cause-and-effect) — not decorate.
- **Timing**: ~100–200ms for small state changes (hover, toggle), ~200–400ms for larger transitions (page/panel change). Longer than that starts to feel sluggish; shorter than ~100ms can feel like a glitch rather than a deliberate transition.
- **Easing**: ease-out for elements entering the screen (fast start, gentle stop feels responsive); ease-in for elements leaving.
- **Touch/click feedback**: give a visible pressed/active state the instant a tap/click registers (even before the async result comes back) — perceived responsiveness matters as much as actual speed.
- **Respect `prefers-reduced-motion`** at the OS/browser level; provide a reduced or instant alternative for users who've opted out of motion.

---

## 11. Common Anti-Patterns to Avoid

- Hiding primary, frequently-used navigation behind a hamburger menu on mobile (hurts discoverability measurably vs. a visible tab bar).
- More than one primary/high-emphasis button competing for attention on the same screen.
- Placeholder text used as the only label on a form field.
- Validating input while the user is still mid-keystroke (too eager) or only at final submit (too late).
- A destructive action (delete/remove) that shares default keyboard focus with Enter, or sits directly where Cancel is expected.
- Blank screens with no explanation and no next action (missing empty states).
- Spinners for anything longer than ~2 seconds with no label or progress indication.
- Raw error codes, stack traces, or backend jargon shown directly to end users.
- Icon-only buttons with no accessible label and no tooltip, for anything beyond truly universal icons (search, close, hamburger).
- Color as the only way an error, success, or required field is indicated.
- Touch targets smaller than 44×44pt/48×48dp packed edge-to-edge with no spacing.
- Reinventing standard platform navigation conventions (custom back gestures, non-standard OK/Cancel order) for the sake of novelty.
- Multi-column forms that break natural tab order and reading flow.
- Onboarding that front-loads every possible setting/question before the user has seen any value.
- Designing desktop-first and "shrinking" down to mobile as an afterthought, rather than designing mobile-first and progressively enhancing up.

---

## 12. Quick Decision Reference

**Choosing mobile navigation:**
- ≤5 top-level, equally-important, frequently-visited sections → **bottom tab bar**.
- Deep/broad hierarchy, or mostly secondary/settings-type destinations → **drawer / hamburger**, or a hybrid with a "More" tab.

**Choosing between a modal and a full page/screen:**
- Short, focused, single-decision task, doesn't need its own URL/deep-link → **modal**.
- Multi-step, needs to be bookmarked/shared/revisited, or is a primary flow → **dedicated page/screen**.

**Choosing between inline validation and submit-time validation:**
- Format-checkable fields (email, phone, password strength) → **inline, on-blur**.
- Fields that depend on server-side checks only possible at submit (e.g. username availability across the whole system) → can validate on blur via async check, but always re-validate on submit regardless.

**Choosing skeleton vs. spinner:**
- Content has a predictable shape (list, card grid, profile page) → **skeleton**.
- Background process with no fixed visual shape (export, sync, upload) → **spinner or progress bar**, labeled if longer than a couple seconds.

---

## 13. Pre-Ship UX Checklist

**Every screen, every platform:**
- [ ] One clear primary action; everything else is visually subordinate.
- [ ] Every async action has a visible loading/pending state.
- [ ] Every error state uses plain language and offers a next step.
- [ ] Every empty state explains what's missing and offers a way to fill it.
- [ ] Keyboard-only navigation works end-to-end (desktop/web).
- [ ] Focus states are visible on every interactive element.
- [ ] Text contrast passes 4.5:1 (normal) / 3:1 (large text, UI elements).
- [ ] No information conveyed by color alone.
- [ ] Touch targets ≥44×44pt/48×48dp with ≥8px spacing (mobile/touch).
- [ ] Destructive actions require confirmation or offer undo, and are visually distinct from safe actions.
- [ ] Copy has been read aloud once for plain-language clarity — no jargon, no internal terms.
- [ ] Tested at the smallest supported viewport before anything wider.

---

## 14. Complex Data Handling (Tables, Lists & Filtering)

### 14.1 Layout & alignment
- **Numeric columns and their headers**: right-align, so digits stack for easy vertical comparison. **Text columns**: left-align. **Status badges/icons**: center-align.
- **Sticky header row** on vertical scroll for any table taller than one screen. For wide tables, keep the identifying column (name/ID) fixed while the rest scrolls horizontally, so the user never loses track of which row they're looking at.
- **Never truncate values where the exact figure matters** — money, IDs, exact dates/timestamps. Truncate only free-text/description columns, and always pair truncation with a tooltip or expand-on-click for the full value.

### 14.2 Pagination vs. infinite scroll
- **Structured/reference data** (admin tables, comparison lists, anything the user needs to return to a specific spot in) → **numbered pagination**, with an explicit total ("Showing 1–50 of 4,821"). Pagination keeps a position addressable and bookmarkable; infinite scroll doesn't.
- **Unstructured discovery feeds** (social feed, activity stream, notifications) → **infinite scroll** is fine, since there's no meaningful "page" to return to.
- Avoid infinite scroll for anything users need to share a specific position in, or where a "load more" click gives more predictable control than an open-ended scroll.

### 14.3 Selection & bulk actions
- Selection checkboxes live in the **leftmost column**, consistently positioned across every table in the product.
- The moment ≥1 row is selected, reveal a **contextual bulk-action bar** (commonly sticky at the top or bottom) showing the selected count and only the actions valid for that selection.
- Distinguish "select all on this page" from "select all N rows matching the current filter" as two separate, clearly labeled options for large datasets — silently conflating them causes accidental mass-action on rows the user never saw.

### 14.4 Filtering & search
- **Client-side filtering** (data already loaded locally, re-filter takes <1s) can apply instantly as the user types or toggles options.
- **Server-side filtering** (each change re-queries the backend) should debounce input or require an explicit **"Apply filters"** action — filtering on every keystroke against a live backend both feels laggy and hammers the server.
- Render every active filter as a **removable chip/tag** above the results list, with a one-click "clear all" — don't make the user remember or hunt through a panel to see what's currently applied.

---

## 15. AI / LLM Interface Patterns

Relevant to any product with a chat, copilot, or generation surface.

### 15.1 Generation & streaming
- **Stream tokens as they're generated** rather than waiting for the full response before showing anything — perceived latency drops sharply even when total generation time is unchanged.
- Always provide a visible, always-reachable **"Stop generating"** control during an active stream. A response the user can't interrupt reads as the system taking control away from them (violates heuristic #3, user control and freedom, from §1).

### 15.2 Prompt input
- Use an **auto-expanding text input** that grows with content up to a capped height (roughly 30–50% of viewport height) before it starts scrolling internally — never force everything onto one line, and never let it swallow the whole screen.
- **Desktop convention**: `Enter` submits, `Shift+Enter` inserts a newline. **Mobile convention**: the keyboard's native return key inserts a newline, with a dedicated Send button to submit — mobile users don't have a reliable modifier key.

### 15.3 Feedback & message structure
- Attach lightweight utility actions (copy, regenerate, thumbs up/down) **directly to each AI response block**, not tucked into a separate menu.
- Visually distinguish **user messages**, **AI messages**, and **system/status messages** (alignment, background color, or avatar) so a conversation is scannable at a glance without reading every line.
- When a response cites external sources, show that provenance **inline near the specific claim it supports**, not only in a separate footnote list at the end.

---

## 16. Dark Mode & Theming

### 16.1 Base colors & contrast
- Avoid a pure black (`#000000`) background; use a dark gray base instead (Material Design's baseline dark surface is `#121212`). Pure black creates harsh, "vibrating" contrast against light text, especially on OLED screens.
- **Don't just reuse light-theme accent colors at full saturation** — desaturate bright brand colors somewhat for dark theme, since fully saturated color on a dark background tends to vibrate and can fail contrast checks. Re-verify contrast ratios in dark mode; a pair that passes at 4.5:1 in light mode is not guaranteed to pass once the polarity flips.

### 16.2 Elevation
- Drop shadows barely read against a dark background, so dark themes express elevation/hierarchy by **lightening the surface itself**: layer a semi-transparent white overlay over the base surface color, with the overlay's opacity increasing as a component's elevation increases (Material's dark-theme spec ranges from ~0% at the base surface up to ~16% at the highest elevation level). Components closer to the "top" simply look lighter, not just shadowed.

### 16.3 Testing
Check every screen in both themes independently rather than assuming one theme's contrast pass covers the other.

---

## 17. Copywriting & UI Text Conventions

### 17.1 Capitalization — this genuinely differs by platform, so pick per target OS
- **Apple platforms (iOS/macOS)**: title case is the explicit HIG convention for buttons, alert titles, menu items, and tab labels — "Save Changes," "Add Reply."
- **Material/Android, Windows, and most web/SaaS products**: sentence case is the default — "Save changes," "Add reply." This is what most modern web design systems converge on.
- Whichever convention you pick, **apply it consistently across the entire product** — mixed casing within the same app is one of the most common, easiest-to-catch inconsistency bugs (ties to heuristic #4, consistency and standards, in §1).

### 17.2 Punctuation & microcopy
- Omit trailing periods on short UI text: button labels, form labels, single-line headers, one-sentence tooltips. Reserve full sentence punctuation for longer explanatory body copy.
- Button labels follow the same specific verb + object rule as §3.1 ("Save changes," not "OK" or "Submit").
- Write every string as if a real user will read it — because they will. No leftover placeholder/lorem-ipsum text or internal/database jargon in shipped copy.

---

## 18. Internationalization (i18n) & Localization

### 18.1 Layout must survive translation
- **Never hardcode fixed pixel widths** on buttons, labels, or containers holding translatable text. Use `min-width` and let the container grow with its content instead.
- **Budget for text expansion.** On average, English translated into German, French, or Russian grows roughly 20–35% — but short strings (button labels, tab names, table headers) expand far more disproportionately than long paragraphs. Multiple sources citing W3C localization guidance put the worst case for short strings at up to ~200–300% (e.g. "Settings" → "Einstellungen"). The shorter the source string, the larger the expansion budget it needs to survive translation — the opposite of what a fixed-width button assumes.
- **Pseudo-localize before real translations exist** — an automated pass that pads and accents strings to simulate worst-case expansion — so overflow bugs surface at design/dev time instead of after a translator has already been paid and the layout is already broken in production.

### 18.2 RTL (right-to-left) support
- Use **CSS logical properties** (`margin-inline-start`, `padding-inline-end`, `border-inline-start`, `inset-inline-start`) instead of physical ones (`left`/`right`), so layouts mirror automatically for Arabic/Hebrew rather than needing a parallel hand-built RTL stylesheet.
- Icon-plus-label pairs and directional icons (arrows, chevrons, "next"/"back" affordances) need an explicit mirrored variant for RTL — an arrow pointing right for "next" in LTR should point left in RTL.

### 18.3 Formatting
Dates, numbers, currency, and units should follow the user's locale (e.g. `DD/MM/YYYY` vs `MM/DD/YYYY`), not be hardcoded to one region's convention.

---

## 19. Authentication & Account UX

### 19.1 Passwords
- Always include a **show/hide toggle** (eye icon) on password fields — masked-only input is a common, avoidable source of failed submissions from typos the user can't see.
- Show password requirements up front and **validate them live** as the user types (a checklist that ticks off requirements in real time) rather than only rejecting the whole thing on submit.

### 19.2 Verification codes / OTP
- Show an active countdown before enabling **"Resend code,"** so the user isn't tempted to spam a resend that won't arrive any faster.
- For multi-box code inputs: auto-advance focus between boxes as digits are entered, and support **pasting a full code into any box** (auto-distributing it across the rest) — requiring one manual keystroke per box is unnecessary friction.

### 19.3 Sign-in / sign-up flow
- Support passkeys and/or OTP alongside traditional passwords where feasible — current form-design guidance treats these as expected options, not novelties.
- Never wipe a partially completed sign-up form because of a single field's error — same data-preservation rule as §4.

---

## 20. Z-Index & Layering (Web/CSS)

There's no single official cross-industry standard here, but most large design systems converge on a layered scale so overlapping UI never stacks unpredictably. A reasonable convention to standardize on as design tokens/CSS variables:

| Layer | Typical range | Examples |
|---|---|---|
| Base content | 0–99 | Normal document flow, cards, inline content |
| Sticky/fixed elements | 100–199 | Sticky headers, bottom nav, floating action buttons |
| Scrims/backdrops | 200–299 | The dimmed overlay behind an open modal |
| Modals & dialogs | 300–399 | Centered dialogs, slide-out drawers/panels |
| Popovers & menus | 400–499 | Dropdowns, tooltips, date pickers |
| System-level alerts | 500+ | Toasts, connection-lost banners — anything that must sit above everything else, including an open modal |

Define this scale once as tokens and never hardcode an arbitrary one-off `z-index` value inline — ad hoc values are the most common cause of "why is this tooltip stuck behind that modal" bugs.

---

## Sources
Synthesized from Nielsen Norman Group's usability heuristics, Apple Human Interface Guidelines, Google Material Design 3 (including its dark-theme elevation spec), Microsoft Fluent/Windows app design guidance, WCAG 2.2 (W3C), W3C internationalization/text-expansion guidance, and current (2026) UX-practice reporting from UXPin, Smashing Magazine, and related design/localization-industry publications. Platform guidelines evolve — before a major build, spot-check the live HIG/Material/Fluent/WCAG/W3C-i18n docs for anything that may have changed since this file was written (August 2026).
