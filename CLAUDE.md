# Shift N GO ERP

Owner-only ERP for a used-car business. Status: V1 (M0-M7) and fix milestones F0-F8 merged; open bugs are listed in `docs/features/`.
**What each screen does today: `docs/features/README.md`** (with known bugs). Business rules: `docs/fix-plan.md`; it wins over older docs.
Stack: Next.js 16 App Router + TypeScript, Supabase (Postgres, Auth, RLS, Storage), shadcn/ui on base-ui, Tailwind 4, Vercel.

## How we work (token budget matters)
- One milestone or change per session. Start with `/progress`, end with `/handoff`, then `/clear`.
- Plan with `/plan-milestone F1` (Opus planner writes `docs/plans/F1.md`). Build with `/build-step F1` (Sonnet/Haiku agents, one step per run).
- Delegate: finding things -> `explorer`, running tests -> `test-runner`, trivial edits -> `small-edit`. Don't read big files or run full suites in the main session.
- Grep/Glob before Read; read line ranges, not whole files. Never read node_modules, lockfiles, generated types or build output.
- Domain terms: `domain` skill. Money rules: `profit-engine` skill. RLS pattern: `supabase-rls` skill. Rupee formatting: `inr-money` skill.
- UI work: follow `docs/design/` (start with `project-profile.yaml` and `README.md`). Build a screen with `/ui <screen>`, audit one with `/ui-review <route>`.
- Keep replies short: what changed, result, next step.

## Feature docs: every change (required)
1. **Plan first:** the `planner` agent reads `docs/features/README.md` and the feature files the change touches, then plans.
2. **Build:** read the feature file before editing that screen.
3. **Update:** in the same change, update the feature file (behaviour, data, rules, known issues, change log). Not done until then.

## Code graph (code-review-graph MCP)
- Use it to narrow scope before Grep/Read: `get_minimal_context_tool` first, then `semantic_search_nodes_tool`, `query_graph_tool` (callers_of, tests_for) or `get_impact_radius_tool`. Pass `detail_level="minimal"`.
- Before a review, run `detect_changes_tool`. It doesn't replace `profit-engine-reviewer` or `security-auditor`.
- The graph is a hint; source wins. Read the code and tests before changing money, RLS or SQL.
- Don't trust an empty result: `supabase.rpc("...")` calls, RLS policies, grants and triggers may not be linked. Grep migrations too. "Test gap" may miss pgTAP coverage.
- Skills: `explore-codebase`, `review-changes`, `debug-issue`, `refactor-safely`. Rebuild by hand: `python -m code_review_graph build`.

## Workflow: every feature and bug (required, however small)
1. **Identify first:** the `planner` agent finds everything involved (for a bug: the root cause) and writes `docs/plans/<id>.md`. No code edits before the plan exists.
2. **Ask:** put the plan's open questions, and any doubt of your own, to the owner with `AskUserQuestion`. Don't guess. Build only after they are answered and the owner approves the plan.
3. **Execute:** hand the plan's steps to the builder agents, one at a time. A new doubt mid-build = stop and ask.
4. **Commit:** when the steps are done and tests pass, commit this change's files only (branch first if on `main`). No push unless asked.

## Reusable UI components (required)
Screens are built from `src/components/app/` (barrel `@/components/app`). Don't hand-roll markup a component already covers; if something is missing, add a prop or a component there first, then use it.

| Need | Use |
| --- | --- |
| Create or edit form | `FormDrawer` (or `Drawer` + `FormActions`); not a new page or a modal |
| Short task / yes-no on money, delete, approve | `Modal` / `ConfirmDialog` (name the amounts, verb on the button) |
| Fields | `TextField`, `MoneyField`, `DateField`, `SelectField`, `FormField`, `FormSection` |
| Supabase write | `useAction` (never ignore an error); `useDialog` for open state |
| Page frame | `AppShell` (already in the layout), `PageHeader`, `Section` |
| Cards, lists, tables | `SurfaceCard`, `StatCard`, `ListCard`, `DataTable`, `EmptyState` |
| Status, messages, amounts | `ToneBadge`, `StatusChip`, `Alert`, `Money` |

- Colour comes from one tone set (`src/lib/tones.ts`: neutral, primary, success, warning, danger, info) via a `tone` prop. No raw colour classes in screens.
- Navigation entries live only in `src/lib/nav.ts`.
- Amount text goes through `toRupeeString` / `src/lib/paise.ts` (never `parseFloat`); dates through `src/lib/date.ts` (IST, never `toISOString()`).
- `src/components/ui/` is the shadcn base layer: screens use it only for `Button` and `Input`.

## Golden rules
1. Money is `numeric(14,2)` rupees. No JS float sums; do money maths in SQL.
2. Every table: RLS on + `using (is_owner())` policy, in the same migration.
3. Confidential profit lives in schema `private`; never in investor views, statements, the car page or dashboard tiles. Only exception (owner's decision, 2026-12-14): it is included in the company capital total and its Cash and Bank balances on Home and `/capital` (never shown as a separate confidential figure).
4. Money writes only via SQL functions (`record_car_sale`, `record_investor_withdrawal`, ...); each one starts with an `is_owner()` check and is not executable by `anon`. Ledger is the source of truth and is never updated or deleted (corrections = reversing rows).
5. Sale shares are typed by the dealer and must sum exactly to the profit (or loss). Investor total capital never negative (block). Free balance is derived, never stored.
6. New money rule = worked example in `docs/worked-examples.md` -> failing pgTAP test -> code.
7. Migrations are append-only. Service-role key server-only. Never read `.env*`.

## Commands
`pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `supabase start` · `supabase db reset` · `supabase test db`

## Compact instructions
When compacting, keep: current milestone and step, files changed, failing tests with errors, decisions made. Drop: file contents already written, passing test output, exploration results.
