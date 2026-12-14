# Shift N GO ERP

Owner-only ERP for a used-car business. Status: V1 built (M0-M7, commit 8586122) and reviewed; now fixing it.
**Start here: `docs/fix-plan.md`** (rules, review findings, milestones F0-F8, worked examples). It wins over older docs.
Stack: Next.js 16 App Router + TypeScript, Supabase (Postgres, Auth, RLS, Storage), shadcn/ui on base-ui, Tailwind 4, Vercel.

## How we work (token budget matters)
- One milestone per session (F0, F1, ... from `docs/fix-plan.md`). Start with `/progress`, end with `/handoff`, then `/clear`.
- Plan with `/plan-milestone F1` (Opus planner writes `docs/plans/F1.md`). Build with `/build-step F1` (Sonnet/Haiku agents, one step per run).
- Delegate: finding things -> `explorer`, running tests -> `test-runner`, trivial edits -> `small-edit`. Don't read big files or run full suites in the main session.
- Grep/Glob before Read; read line ranges, not whole files. Never read node_modules, lockfiles, generated types or build output.
- Domain terms: `domain` skill. Money rules: `profit-engine` skill. RLS pattern: `supabase-rls` skill. Rupee formatting: `inr-money` skill.
- UI work: follow `docs/design/` (start with `project-profile.yaml` and `README.md`). Build a screen with `/ui <screen>`, audit one with `/ui-review <route>`.
- Keep replies short: what changed, result, next step.

## Golden rules
1. Money is `numeric(14,2)` rupees. No JS float sums; do money maths in SQL.
2. Every table: RLS on + `using (is_owner())` policy, in the same migration.
3. Confidential profit lives in schema `private`; never in investor views, statements or the general dashboard.
4. Money writes only via SQL functions (`record_car_sale`, `record_investor_withdrawal`, ...); each one starts with an `is_owner()` check and is not executable by `anon`. Ledger is the source of truth and is never updated or deleted (corrections = reversing rows).
5. Sale shares are typed by the dealer and must sum exactly to the profit (or loss). Investor total capital never negative (block). Free balance is derived, never stored.
6. New money rule = worked example in `docs/worked-examples.md` -> failing pgTAP test -> code.
7. Migrations are append-only. Service-role key server-only. Never read `.env*`.

## Commands
`pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `supabase start` · `supabase db reset` · `supabase test db`

## Compact instructions
When compacting, keep: current milestone and step, files changed, failing tests with errors, decisions made. Drop: file contents already written, passing test output, exploration results.
