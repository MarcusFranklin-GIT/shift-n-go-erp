# Plan: give the ERP the look of the sales site

**Reference site (look only, never modify it): https://shift-n-go.web.app/**

This file is the plan. Do not write a new one. The owner's two decisions are already recorded in
[`../design/brand-ui-rules.md`](../design/brand-ui-rules.md) §2. The owner approves the plan by
telling you to start.

**Goal:** the ERP looks like it belongs to the same business as the sales site. Appearance only.

## 1. Read first, in this order

| # | File | Why |
| --- | --- | --- |
| 1 | `CLAUDE.md` | Project rules; they apply to you |
| 2 | `AGENTS.md` | This Next.js version differs from what you remember |
| 3 | `docs/design/brand-ui-rules.md` | **The look. Main reference for this work** |
| 4 | `docs/design/README.md` and `project-profile.yaml` | Existing design contract |
| 5 | `docs/features/README.md` and `login-and-shell.md` | What the screens do today |
| 6 | `src/app/globals.css`, `src/lib/tones.ts`, `src/components/app/index.ts` | Where the look lives |

Do not read `ui-contract.md` or `ux-reference.md` whole. Search them for a heading if you need one.

## 2. Work in a separate worktree

Do all work there. Never switch branches or edit files in the main checkout.

```bash
git fetch origin
git worktree add .claude/worktrees/ui-brand -b ui/brand-refresh origin/feature/company-capital
cd .claude/worktrees/ui-brand
pnpm install
```

- If `feature/company-capital` has been merged into `main`, branch from `origin/main` instead.
- To run the app you need `.env.local`. Ask the owner to copy it in. Never open or print it.
- If the worktree or branch already exists, stop and ask. Do not delete it.
- Other folders under `.claude/worktrees/` belong to other work. Leave them alone.

## 3. What you may change

| Allowed | For |
| --- | --- |
| `src/app/globals.css` | tokens |
| `src/app/layout.tsx` | font only |
| `src/lib/tones.ts` | the `primary` tone |
| `src/components/app/*` | frame, cards, header, `BrandMark` |
| `src/components/ui/button.tsx` | hover colour only |
| `src/app/login/page.tsx`, `login-form.tsx` | layout and classes only |
| `src/app/(protected)/sign-out-button.tsx` | classes, so it reads on the dark frame |
| `docs/design/project-profile.yaml`, `docs/features/login-and-shell.md` | records of the change |
| This file | tick the boxes |

**Never touch:** `supabase/`, any other file in `src/lib/`, `src/middleware.ts`, `e2e/`, `src/test/`,
`package.json`, lockfiles, `.env*`, `.claude/`, `CLAUDE.md`, `next-env.d.ts`, or the reference site.

No new dependencies. No refactors or tidying. No bug fixes: if you find a bug, write it in your final
report and leave it.

A screen under `src/app/(protected)/` should not need editing, because screens use shared components
and hold no raw colours. If one looks wrong, fix it in the shared component. If that is not possible,
stop and ask.

## 4. Steps

One step at a time. After each: run `pnpm lint` and `pnpm typecheck`, commit only that step's files,
tick the box.

- [x] **0. Baseline.** Run `pnpm lint`, `pnpm typecheck`, `pnpm test`. Note any failure that already
  exists. If the app runs, take screenshots of `/login`, `/dashboard`, `/cars`, one car, `/investors`
  and `/statements` at 360px and 1440px.
- [x] **1. Colours and font.** Set the tokens from rules §3 in `globals.css`. Swap Geist for Inter in
  `layout.tsx` and point `--font-sans` and `--font-heading` at it. Update `brand_color`,
  `neutral_family`, `type_family_ui` and `elevation_style` in `project-profile.yaml`.
- [x] **2. Red states.** Change `toneSurface.primary` in `tones.ts` as rules §4 says. Darken the
  default button hover in `button.tsx`. Check a focused field, an invalid field, a delete button and
  a loss all look different.
- [x] **3. Logo.** Add `src/components/app/brand-mark.tsx` (rules §8) and export it from the barrel.
- [x] **4. Frame.** Restyle `sidebar.tsx`, `app-shell.tsx` (phone header) and `bottom-nav.tsx` (rules
  §7). Keep every link, label, `aria-` attribute and `print:hidden`.
- [x] **5. Cards and titles.** Restyle `surface-card.tsx`, `stat-card.tsx`, `list-card.tsx`,
  `page-header.tsx`, `section.tsx`, and the table wrapper in `data-table.tsx` (rules §5 and §6).
- [x] **6. Login.** Dark backdrop and white card. Put the backdrop in a shared component so the page
  holds no colour values. Keep the field labels, the "Sign in" button text and the sign-in logic.
- [x] **7. Check every screen.** Open each route in `docs/features/README.md`, plus its drawers and
  dialogs, at 360px and 1440px. Print preview one statement. Go through rules §9.
- [x] **8. Record it.** Add a change log line to `docs/features/login-and-shell.md`.

## 5. When to stop and ask

- A step needs a file outside the allowed list.
- A change would alter behaviour, wording, money display or who sees what.
- A rule here conflicts with the code or with `CLAUDE.md`.
- A test or check fails that passed in step 0 and you cannot fix it inside the allowed files.

## 6. Finish

1. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Run `pnpm test:e2e` if local Supabase is
   up; if it is not, say it was not run.
2. Push `ui/brand-refresh` and open a pull request into the branch you started from. Do not merge.
3. Report: steps done, files changed, check results, what you could not verify, bugs you noticed, and
   before and after screenshots if you took them. Never say a screen was checked if you did not open it.
