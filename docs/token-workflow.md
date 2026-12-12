# Token-efficient build workflow

Goal: spend Opus tokens on thinking (plans, money review), Sonnet on writing code, Haiku on chores, and keep the main session's context small.

## Model per agent

| Agent | Model | Effort | Job | Why this model |
| --- | --- | --- | --- | --- |
| planner | Opus | high | Writes `docs/plans/Mx.md` for one milestone | Planning mistakes are the most expensive to fix |
| profit-engine-reviewer | Opus | high | Read-only review of money code before merge | A wrong split costs real money |
| db-builder | Sonnet | medium | Migrations, RLS, SQL functions, pgTAP | Follows a written plan |
| ui-builder | Sonnet | medium | Next.js screens and forms | Follows a written plan |
| test-writer | Sonnet | medium | Tests first, from worked examples | Follows examples |
| security-auditor | Sonnet | medium | Owner-only checklist | Checklist, not design |
| explorer | Haiku | low | Find files/usages, 10-line answer | Search only; skips CLAUDE.md |
| test-runner | Haiku | low | Run tests, return failures only | Chore; skips CLAUDE.md |
| small-edit | Haiku | low | Fully specified tiny edits | No reasoning needed |

Main session: `opusplan` (Opus while in plan mode, Sonnet when executing), default effort `medium`.

## Session loop (one milestone per session)
1. `/progress` (Haiku) to see where we are.
2. `/plan-milestone M3` once per milestone. Review the plan file yourself; edit it if needed.
3. `/build-step M3` repeatedly. Each run does ONE step with the cheap agent named in the plan, then `test-runner` verifies.
4. Before merging money code: `/review-money`.
5. `/handoff` (Haiku) writes `docs/progress.md`, then `/clear`. Next session starts fresh.

## Built-in savings in this repo
- Lean `CLAUDE.md` (~30 lines). Details live in skills, which load only when needed or are preloaded only into the agent that needs them.
- `settings.json` denies reading `node_modules`, `.next`, lockfiles, generated types, maps, PDFs and `.env*`.
- `trim-output.sh` hook cuts test/lint/build/install output to the last 60 lines.
- Haiku agents use `omitClaudeMd: true` and low effort; every agent has `maxTurns` and a reply-length limit.
- Commands return summaries, not file contents.

## Habits
- Specific asks ("add zod check to `app/cars/new/actions.ts`") beat vague ones ("improve cars").
- Press Esc as soon as a run goes the wrong way; `/rewind` to go back.
- `/compact` only when you must keep the thread; otherwise `/handoff` + `/clear` is cheaper.
- Check `/usage` weekly and act on its recommendations.
- Keep MCP servers off unless needed; prefer `gh` and `supabase` CLIs.
