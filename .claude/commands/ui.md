---
description: Build or redesign one screen to the Shift N GO design contract (plan, wireframe, build, QA)
argument-hint: <screen or route, e.g. "add car form" or /cars/[id]>
---
Build or redesign: $ARGUMENTS

Work on ONE screen. Keep token use low: grep headings and read line ranges, never whole design files.

1. **Load the brief.** Read `docs/design/project-profile.yaml` and `docs/design/README.md` in full
   (precedence rules and skipped sections are there). If `docs/fix-plan.md` exists, grep it for the
   UI section and read only that part. Read only the existing files for this screen (Glob first). Read its file in `docs/features/` first.
2. **Pull the rules you need.** Grep `docs/design/ui-contract.md` and `docs/design/ux-reference.md`
   for `^## ` and read only the sections this screen touches (e.g. forms, tables, empty/loading/error
   states, confirmation ladder §18.3, sensitive data §18.1). Always read ui-contract §23 (QA
   checklist) and §25 (anti-pattern watchlist).
3. **Restate** in 2–3 lines: what Shift N GO is, who uses this screen and on what device, and the
   screen's one primary job.
4. **Design plan** (short): layout on phone (360px) and laptop (1024px+), the token roles used
   (colour, type, spacing), the primary action, and an ASCII wireframe for the phone layout (plus
   laptop if it differs). List the states you will build: empty, loading, error, loaded (and
   partial/read-only where relevant).
5. **Self-review** the plan against §25 and the README's app-specific rules (INR formatting, no
   confidential profit outside owner-only views, no money totals in the browser, confirm pattern for
   money actions). Fix anything that reads as a generic template default and say what changed.
6. **Implement** with existing shadcn/ui components and lucide icons only. Use tokens only: Tailwind
   classes backed by the CSS variables in `src/app/globals.css` and the 4px spacing scale; no raw hex,
   px or ms values in components. If a token is missing, add it to `globals.css` for light and dark.
   Build every state from step 4. Sentence case for all text. Use the `inr-money` skill for amounts.
   Money writes call the Server Actions in `src/server/<component>/actions.ts` through `useAction`; never compute totals client-side.
7. **Verify** with the test-runner agent: `pnpm lint` and `pnpm typecheck` (failures only).
8. **QA pass:** go through ui-contract §23 line by line for this screen. Mark each item pass, fail
   (then fix it) or n/a (sections listed as not applicable in the README).

9. Update the screen's file in `docs/features/`.

Reply in at most 15 lines: files changed, states covered, §23 items that failed or still need a
manual check (e.g. screen reader, 200% zoom, dark mode), and the next step.
