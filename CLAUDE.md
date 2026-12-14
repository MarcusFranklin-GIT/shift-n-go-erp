# Shift N GO ERP

Owner-only ERP for a used-car business. Status: planning done, no app code yet. Start at M0 in `docs/build-plan.md`.
Stack (assumed): Next.js App Router + TypeScript, Supabase (Postgres, Auth, RLS, Storage), shadcn/ui, Vercel.

## How we work (token budget matters)
- One milestone per session. Start with `/progress`, end with `/handoff`, then `/clear`.
- Plan with `/plan-milestone Mx` (Opus planner writes `docs/plans/Mx.md`). Build with `/build-step Mx` (Sonnet/Haiku agents, one step per run).
- Delegate: finding things -> `explorer`, running tests -> `test-runner`, trivial edits -> `small-edit`. Don't read big files or run full suites in the main session.
- Grep/Glob before Read; read line ranges, not whole files. Never read node_modules, lockfiles, generated types or build output.
- Domain terms: `domain` skill. Money rules: `profit-engine` skill. RLS pattern: `supabase-rls` skill. Rupee formatting: `inr-money` skill.
- UI work: follow `docs/design/` (start with `project-profile.yaml` and `README.md`). Build a screen with `/ui <screen>`, audit one with `/ui-review <route>`.
- Keep replies short: what changed, result, next step.

## Golden rules
1. Money is `numeric(14,2)` rupees. No JS float sums; do money maths in SQL.
2. Every table: RLS on + `using (is_owner())` policy, in the same migration.
3. Confidential profit lives in schema `private`; never in investor views, statements or the general dashboard.
4. Money writes only via SQL functions (`record_car_sale`, `record_payout`, ...). Ledger is the source of truth.
5. Sale payouts sum exactly to the sale price; rounding remainder to company. Investor balance never negative.
6. New money rule = worked example in `docs/worked-examples.md` -> failing pgTAP test -> code.
7. Migrations are append-only. Service-role key server-only. Never read `.env*`.

## Commands
`pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `supabase start` · `supabase db reset` · `supabase test db`

## Compact instructions
When compacting, keep: current milestone and step, files changed, failing tests with errors, decisions made. Drop: file contents already written, passing test output, exploration results.
