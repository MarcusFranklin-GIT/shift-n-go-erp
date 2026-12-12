# Shift N GO ERP

A private, owner-only ERP for a used-car business. It tracks every car, who funded it, what it cost, and how the sale money is split between the company and investors. It also handles Park & Sell cars, company income and expenses, and investor PDF statements.

> **Status: planning only.** No application code exists yet. This repository holds the agreed requirements, the V1 build plan, and the Claude Code setup (`CLAUDE.md` + `.claude/`) that the build will use.

## What is in this repo

| Path | What it holds |
| --- | --- |
| [`docs/requirements.md`](docs/requirements.md) | Agreed business rules |
| [`docs/build-plan.md`](docs/build-plan.md) | V1 scope and milestones M0 to M7, in build order |
| [`docs/data-model.md`](docs/data-model.md) | Tables and key columns |
| [`docs/worked-examples.md`](docs/worked-examples.md) | Profit engine rules with rupee examples (these become tests) |
| [`docs/security.md`](docs/security.md) | Owner-only protection, confidential profit, keys |
| [`docs/test-strategy.md`](docs/test-strategy.md) | How the app will be tested |
| [`docs/open-questions.md`](docs/open-questions.md) | Questions to answer before the money milestones |
| [`CLAUDE.md`](CLAUDE.md) | Rules Claude Code follows in every session |
| [`.claude/`](.claude) | Agents, slash commands, skills, settings and hooks for Claude Code |

## Planned stack (assumption, not yet confirmed)

- **Next.js** (App Router, TypeScript), Tailwind + shadcn/ui
- **Supabase**: Postgres, Auth, row-level security, private Storage for PDFs
- **Tests**: pgTAP (SQL), Vitest (TypeScript), Playwright (screens)
- **Hosting**: Vercel

## Build order at a glance

| Milestone | What | Start before client feedback? |
| --- | --- | --- |
| M0 | Project setup | Yes |
| M1 | Owner login and locked database | Yes |
| M2 | Company items (commissions, office expenses, receivables/payables) | Yes |
| M3 | Park & Sell | Yes |
| M4 | Cars, investors and funding | Wait |
| M5 | Record sale and profit engine | Wait |
| M6 | Confidential profit page | Wait |
| M7 | Dashboard and investor PDF statements | Wait |

See [`docs/build-plan.md`](docs/build-plan.md) for what "done" means for each.

## Using the Claude Code setup

Open this folder in Claude Code. It reads `CLAUDE.md` automatically. Useful commands once the app exists:

- `/new-migration <name> <what>`: create a database migration with security and tests
- `/add-worked-example <scenario>`: add a profit example and its test
- `/check-rls`: confirm every table is owner-only
- `/review-money`: review a change for money and security mistakes before merging
- `/milestone-status`: see progress against the plan
