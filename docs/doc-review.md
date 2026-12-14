# Markdown review, 2026-12-14

| File | Problem | Status |
| --- | --- | --- |
| `README.md` | Said all milestones done including E2E; E2E does not match the UI | Fixed |
| `CLAUDE.md` | Said "now fixing it"; no rule to keep docs current | Fixed |
| `docs/fix-plan.md` | Section 2 reads as current but describes the pre-fix code | Marked historical |
| `docs/data-model.md` | Said `investor_balances` and `record_payout` were removed; both exist | Fixed |
| `docs/security.md` | Old "does not meet these notes" warning; claims MFA and PDF bucket | Fixed |
| `docs/test-strategy.md` | Describes PDF and CI screen tests that do not exist | Noted |
| `.claude/agents/ui-builder.md`, `commands/ui.md` | Asked for profit% fields, Server Actions, wrong folder | Fixed |
| `.claude/agents/{security-auditor,test-writer,profit-engine-reviewer}.md` | Wrong paths or old profit% wording | Fixed |
| `.claude/skills/{inr-money,supabase-rls}` | Missing `lib/money.ts`, percentage rule, wrong file names, one-policy-for-all pattern | Fixed |
| `docs/requirements.md`, `docs/design/` | Ask for things not built (PDF, sheets, tabs, masked confidential) | Listed as known issues in `features/` |
