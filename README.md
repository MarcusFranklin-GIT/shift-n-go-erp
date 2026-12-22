# Shift N GO ERP

A private, owner-only ERP for a used-car business. It tracks every car, who funded it, what it cost, and how the sale money is split between the company and investors. It also handles Park & Sell cars, company capital, income and expenses, and investor statements.

What each screen does today, with known bugs: [`docs/features/`](docs/features/README.md). Business rules: [`docs/fix-plan.md`](docs/fix-plan.md).

## Stack

- Next.js 16 (App Router, TypeScript), Tailwind 4 + shadcn/ui on base-ui
- MongoDB with the native driver (local Docker replica set; Atlas for hosting), better-auth for login, zod
- Tests: Vitest (unit, and server tests on an in-memory replica set), Playwright (end to end)
- Hosting: Vercel

## Setup from scratch

Needs Node 22, pnpm (version in `package.json`) and Docker.

1. `pnpm install`
2. Create `.env.local` with the variables below (never commit it). The local connection strings and passwords are in the comments of `docker-compose.yml`.
3. `pnpm db:up` starts MongoDB, a one-node replica set with auth, on `127.0.0.1:27017`.
4. `pnpm db:setup` makes collections, validators, indexes, the company party, the app role and the app user. Safe to repeat.
5. Make a login, one of:
   - `pnpm db:create-owner`: asks for email and password (12 characters or more). Refused if an owner exists.
   - `pnpm db:seed`: a test owner from `E2E_EMAIL` / `E2E_PASSWORD` plus sample data. Only for an empty database on this computer.
6. `pnpm dev`, then open `BETTER_AUTH_URL`.

## Environment variables

| Name | What it is |
| --- | --- |
| `MONGODB_URI` | Connection string of the app's database user (holds only the app role) |
| `MONGODB_DB` | Database name |
| `BETTER_AUTH_SECRET` | Random string of at least 32 characters that signs session cookies, for example from `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | The address the app is opened at, such as `http://localhost:3000`; sign-in from any other address is refused |
| `MONGODB_ADMIN_URI` | Only on the machine that runs `pnpm db:setup`, `db:create-owner` or `db:seed`; never on Vercel |
| `E2E_EMAIL`, `E2E_PASSWORD` | Test owner, for `db:seed` and the end-to-end test |

## Tests

| Command | What it runs |
| --- | --- |
| `pnpm lint`, `pnpm typecheck` | Includes the rules that keep database and confidential code where they belong |
| `pnpm test` | Unit and server tests. No Docker needed; the first run downloads a MongoDB binary |
| `pnpm test:server` | Server tests only |
| `pnpm test:e2e` | The full flow on a phone viewport |

End to end: on a freshly seeded database (steps 3 to 5 with `db:seed`), install the browser once with `pnpm exec playwright install webkit`, set `E2E_EMAIL` and `E2E_PASSWORD` in the shell (Playwright does not read `.env.local`), then `pnpm test:e2e`. It starts `pnpm dev` itself. The app allows 5 sign-ins a minute, so wait a minute before a second run.

CI (`.github/workflows/ci.yml`) has three jobs: lint, types and unit tests; server tests; end to end on a seeded MongoDB.

## Docs

| Path | What it holds |
| --- | --- |
| [`docs/features/`](docs/features/README.md) | One file per screen: behaviour, data, rules, known issues |
| [`docs/fix-plan.md`](docs/fix-plan.md) | Business rules, review findings, UI direction (its SQL names are history) |
| [`docs/worked-examples.md`](docs/worked-examples.md) | Money rules with rupee examples (these become tests) |
| [`docs/data-model.md`](docs/data-model.md) | Collections and key fields |
| [`docs/security.md`](docs/security.md) | Owner-only protection, confidential profit, keys |
| [`docs/test-strategy.md`](docs/test-strategy.md) | How the app is tested |
| [`docs/design/`](docs/design/README.md) | UI contract and design brief |
| [`docs/progress.md`](docs/progress.md) | Session-by-session log |
| [`docs/token-workflow.md`](docs/token-workflow.md) | Agents, models and the build routine |
| [`docs/requirements.md`](docs/requirements.md), [`docs/build-plan.md`](docs/build-plan.md) | Agreed rules and the first build plan (history) |
| [`CLAUDE.md`](CLAUDE.md), [`.claude/`](.claude) | Rules, agents, commands, skills and hooks for Claude Code |

## Claude Code commands

| Command | What it does |
| --- | --- |
| `/progress`, `/handoff` | Read or save progress |
| `/plan-milestone F1`, `/build-step F1` | Plan, then build one step at a time |
| `/test [server\|unit\|lint\|types\|e2e\|all]` | Run checks, return failures only |
| `/find <question>` | Locate code |
| `/schema-change <name> <what>` | One collection change with a test |
| `/add-worked-example <scenario>` | New money example and its test |
| `/review-money` | Pre-merge money and security review |
| `/check-owner-access` | Owner-only checklist |
