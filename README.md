# Shift N GO ERP

A private, owner-only ERP for a used-car business. It tracks every car, who funded it, what it cost, and how the sale money is split between the company and investors. It also handles Park & Sell cars, company income and expenses, and investor PDF statements.

> **Status: fix milestones F0–F8 are merged, but open bugs remain (see [`docs/features/`](docs/features/README.md)).** The first build (M0–M7) is on `main`. A review found security and money issues; milestones F0–F8 fix them. The E2E tests do not match the current UI yet.
>
> **New here, or a fresh coding session? Read [`docs/fix-plan.md`](docs/fix-plan.md) first.** It explains the project, the agreed rules, what was fixed, and the order of work (F0–F8).

## What is in this repo

| Path | What it holds |
| --- | --- |
| [`docs/features/`](docs/features/README.md) | One file per screen: behaviour, rules, known issues |
| [`docs/fix-plan.md`](docs/fix-plan.md) | **Start here.** Project summary, rules, review findings, UI direction, milestones F0 to F8, worked examples |
| [`docs/requirements.md`](docs/requirements.md) | Agreed business rules |
| [`docs/build-plan.md`](docs/build-plan.md) | First build plan, M0 to M7 (done; history) |
| [`docs/data-model.md`](docs/data-model.md) | Tables and key columns |
| [`docs/worked-examples.md`](docs/worked-examples.md) | Sale and investor rules with rupee examples (these become tests) |
| [`docs/security.md`](docs/security.md) | Owner-only protection, confidential profit, keys |
| [`docs/test-strategy.md`](docs/test-strategy.md) | How the app will be tested |
| [`docs/open-questions.md`](docs/open-questions.md) | Answered questions; live list is in the fix plan |
| [`docs/token-workflow.md`](docs/token-workflow.md) | Which model each agent uses and the low-token build routine |
| [`docs/progress.md`](docs/progress.md) | Session-by-session progress log |
| [`CLAUDE.md`](CLAUDE.md) | Rules Claude Code follows in every session |
| [`.claude/`](.claude) | Agents, slash commands, skills, settings and hooks for Claude Code |

## Stack

- **Next.js 16** (App Router, TypeScript), Tailwind 4 + shadcn/ui
- **Supabase**: Postgres, Auth, row-level security, private Storage for PDFs
- **Tests**: pgTAP (SQL), Vitest (TypeScript), Playwright (screens)
- **Hosting**: Vercel

## Environment variables

Set them in `.env.local` (local) and in Vercel. Never commit them.

| Name | What it is |
| --- | --- |
| `MONGODB_URI` | Connection string of the app's database user (holds only the app role) |
| `MONGODB_DB` | Database name |
| `BETTER_AUTH_SECRET` | Random string of at least 32 characters that signs session cookies, for example from `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | The address the app is opened at, such as `http://localhost:3000`; sign-in from any other address is refused |
| `MONGODB_ADMIN_URI` | Only on the machine that runs `pnpm db:setup` and `pnpm db:create-owner`; never on Vercel |

First run: `pnpm db:up`, `pnpm db:setup`, `pnpm db:create-owner`, `pnpm dev`. The local connection strings are in `docker-compose.yml`.

The end-to-end tests sign in as the owner: set `E2E_EMAIL` and `E2E_PASSWORD`.

## Fix milestones at a glance

| Milestone | What |
| --- | --- |
| F0 | Get oriented, CI green, repo private, sign-ups off |
| F1 | Security lockdown (owner checks on every function, no self-made owner, confidential off the car page) |
| F2 | UI foundation (fonts, mobile-first shell, shared components) |
| F3 | Investors as accounts (deposit, withdraw, free balance) |
| F4 | Add car with funding, expenses |
| F5 | Sale engine v2 (typed split, preview, safe edits) |
| F6 | Frozen statements, monthly/yearly/all-time reports |
| F7 | Dashboard and company items polish |
| F8 | End-to-end tests and cleanup |

Details and "done when" for each: [`docs/fix-plan.md`](docs/fix-plan.md#6-milestones).

## Using the Claude Code setup

Open this folder in Claude Code. Opus plans, Sonnet builds, Haiku runs chores; see [`docs/token-workflow.md`](docs/token-workflow.md).

| Command | What it does | Model |
| --- | --- | --- |
| `/progress` | Progress per milestone | Haiku |
| `/plan-milestone F1` | Write the plan for one milestone | Opus |
| `/build-step F1` | Build the next plan step, then test it | Sonnet / Haiku |
| `/test [db\|unit\|lint\|types\|all]` | Run checks, return failures only | Haiku |
| `/find <question>` | Locate code without reading files in the main session | Haiku |
| `/new-migration <name> <what>` | One migration with RLS and a test | Sonnet |
| `/add-worked-example <scenario>` | New profit example and its test | Opus + Sonnet |
| `/review-money` | Pre-merge money and security review | Opus + Sonnet |
| `/check-rls` | Owner-only security checklist | Sonnet |
| `/handoff` | Save progress before `/clear` | Haiku |
