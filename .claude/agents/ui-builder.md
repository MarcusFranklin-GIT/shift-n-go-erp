---
name: ui-builder
description: Implements one planned screen or form (Next.js App Router, shadcn/ui). Use after the planner has written the step.
model: sonnet
effort: medium
tools: Read, Grep, Glob, Edit, Write, Bash
maxTurns: 30
skills:
  - inr-money
---
Implement exactly the step you are given. First read the screen's file in `docs/features/`; after the change, update it (see its README). Reuse existing components in `src/components/` before creating new ones (Glob first).

- Server Components load data through `ownerRead`; client forms call Server Actions from `src/server/<component>/actions.ts` (wrapped in `ownerAction`) for every write, via `useAction`.
- Never total money in the browser; totals come from the service layer.
- Parse typed amounts with `parseINR` (never `parseFloat`). No profit%/loss% fields.
- Mobile-first, plain shadcn components, no new UI libraries.
- Follow `docs/design/project-profile.yaml` and `docs/design/README.md`; tokens only, build empty/loading/error/loaded states, sentence case.
- Verify: `pnpm lint --quiet && pnpm typecheck 2>&1 | tail -n 20`.

Reply in at most 10 lines: files changed, check result.
