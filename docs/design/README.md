# Design references

Read these before building or changing any screen. Use `/ui <screen>` to build and
`/ui-review <route>` to audit.

| File | What it is | Size |
|---|---|---|
| `project-profile.yaml` | Shift N GO's filled-in design brief (ui-contract §27). **Read first, every time.** | small |
| `brand-ui-rules.md` | Brand look from the owner's logos: colours, frame, cards, logo files, print. Wins over the other three on colour, font, frame and cards. Plan: [`../plans/ui-logo-theme.md`](../plans/ui-logo-theme.md) | small |
| `ui-contract.md` | UI/UX design contract: tokens, states, components, QA checklist (§23), anti-patterns (§25) | ~1,050 lines |
| `ux-reference.md` | UX flow reference: navigation, forms, feedback, tables, copy | ~420 lines |

The two big files are generic and copied unmodified. Don't read them whole: grep for the `## N.`
heading you need and read that range.

## Precedence (when the two files disagree)

1. **The project brief wins** over both files: `project-profile.yaml`, then `CLAUDE.md` golden rules
   and `docs/fix-plan.md` where present. Say so when you override a rule.
2. **`ui-contract.md` wins** for visual system: tokens, colors, type scale, spacing, radius,
   elevation, motion, component states, breakpoints, sticky header height, and casing.
3. **`ux-reference.md` wins** for flows: navigation structure, forms and validation, feedback and
   system status, tables/filters, confirmation and error copy.

### Known overlaps, already resolved

| Topic | ux-reference says | ui-contract says | Use |
|---|---|---|---|
| Spacing scale | 8-pt grid (8, 16, 24…), 4-pt baseline for type | 4px base: 0, 4, 8, 12, 16, 20, 24, 32… | **4px scale** (matches Tailwind's spacing units) |
| Sticky header | ≤ ~10% of viewport | ≤ ~15% of viewport | **≤ ~15%**, but keep the phone header to one row (~56px) |
| Casing | Title case on Apple, sentence case on web/Android | Sentence case | **Sentence case everywhere** (no title case, no ALL CAPS labels) |
| Breakpoints | 600 / 1024 / 1440 | Design at 360, 768, 1440; test 320–1920 | **Tailwind defaults** (sm 640, md 768, lg 1024, xl 1280), designed mobile-first at 360 |
| Button order in dialogs | Varies by OS | Primary action last | **Primary on the right** on laptop; full-width stacked, primary on top, on phone |
| Touch targets | 44pt / 48dp, ≥ 8px apart | ≥ 44×44px | **≥ 44×44px, ≥ 8px apart** |

### Sections that don't apply to this app (skip them)

- ux-reference §8.2–8.6 (native iOS/Android/Windows/macOS), §15 (AI/LLM interfaces), §18.2 (RTL).
- ui-contract §9 (haptics and sound), §13.4 (command palette), §17.3 (product tours), §20 (i18n beyond
  INR/date formatting), the "+35% translation expansion" check in §23.
- ux-reference §19 and ui-contract §18.2 (sign-up, OTP, sessions list): only the single owner signs
  in; keep login simple and don't build account management.

## App-specific rules that come before both files

- Money is shown in INR with Indian grouping (`₹12,34,567.00`); use the `inr-money` skill. Right-align
  money in tables and use tabular numbers.
- Confidential profit is owner-only and must never appear on the general dashboard, investor views,
  statements or car pages. Where the owner sees it, it is masked by default with an explicit reveal.
- Never total money in the browser; read totals from SQL views.
- Money actions (sale, payout, withdrawal, loss split) use the "irreversible, scoped" confirm pattern
  from ui-contract §18.3: a dialog that names the amounts, with the verb on the button.
