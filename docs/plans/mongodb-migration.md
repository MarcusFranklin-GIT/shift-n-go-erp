# Move the whole app from Supabase to MongoDB

**Goal:** same screens, same money rules, no Supabase anywhere (database, login, tests, tooling, CI).
**Done when:** every worked example (W1-W16, C1-C10, B1-B12) passes as a Vitest test on MongoDB; `rg -i supabase` finds only history (`docs/plans/`, `docs/progress.md`, `docs/build-plan.md`, `docs/doc-review.md`); lint, typecheck, build and the Playwright flow pass; `profit-engine-reviewer` and `security-auditor` report clean.
**Not in scope:** new features, UI redesign, fixing listed known issues (except where a line below says so).
Written from reading the code; nothing was run. Library and Atlas details marked (verify) are from general knowledge.

## 1. What exists today

**Tables (18):** `app_owner`, `audit_log`, `parties`, `cars`, `car_contributions`, `car_expenses`, `car_sales`, `car_sale_shares`, `ledger_entries`, `statements`, `statement_lines`, `capital_entries`, `ps_cars`, `commissions`, `office_expense_templates`, `office_expenses`, `receivables_payables`, `private.confidential_profits`.

**Live SQL functions (63; newest definition wins):**

| Component | Functions |
| --- | --- |
| Owner, audit (3) | `is_owner`, `audit_trigger_fn`, `audit_log_immutable` |
| Capital (23) | `record_capital_deposit/withdrawal/transfer`, `reverse_capital_entry`, `company_capital`, `company_capital_accounts`, `capital_log`; helpers `_capital_total/_bank_total/_inr/_split/_check/_post/_fill_split/_entries_immutable/_block_id_change`; `_capital_sync_*` for 7 source tables |
| Investors (8) | `create_investor`, `record_investor_deposit/withdrawal`, `investor_position(s)`, `investors_with_free_balance`, `_investor_free_balance`, `investor_balances` (unused by screens: do not port) |
| Cars (11) | `create_car`, `add/update/remove_car_contribution`, `add/update/remove_car_expense`, `car_capital_summary`, `_block_if_car_sold_contrib/_expense`, `_protect_car_fields` |
| Sale (6) | `preview_car_sale`, `record_car_sale`, `edit_car_sale`, `edit_sale_entry_date`, `_sale_changed_parties`, `today_ist` |
| Statements (3) | `create_statement`, `approve_statement`, `investor_report` |
| Park & Sell (2), Confidential (4) | `record/cancel_ps_sale`; `record/list/remove_confidential_profit(s)`, `company_earnings_private` |
| Home, items (3) | `dashboard_summary`, `company_items_summary`, `generate_due_office_expenses` |

**What the database enforces for us (each needs a replacement):**
- Owner only: RLS on every table, `is_owner()` in every RPC, no `anon` execute.
- Triggers: audit on 15 tables (not `car_sale_shares`, `statement_lines`, `audit_log`); `audit_log` and `capital_entries` immutable; contributions and expenses locked on a sold car; purchase price and Sold status only via sale functions; cash/bank split filled and checked on 6 tables; capital log synced from 7 tables (sale one deferred to commit); row id fixed on 4 tables.
- Checks: enums, amount > 0, split both-null or both >= 0, `capital_split_check`, deposit/withdrawal reasons, Sold P&S needs price and date, `period_to >= period_from`. Unique: one active company. Foreign keys on car, party, sale, statement, template ids.
- Locks: car row, party rows (sorted), one advisory lock for company capital.
- Append-only `ledger_entries`: only by revoked grants, no trigger.

**Gaps today that the port closes at no extra cost:** nothing stops two active sales on one car (no unique index); two Home loads at once could create the same monthly reminder twice; approving a statement does not lock the investor; concurrency is only tested by matching SQL source text (`00014`), never by real parallel calls.

**Login:** Supabase email + password; `src/middleware.ts`, `src/lib/supabase/*`, `(protected)/layout.tsx`, `login-form.tsx`, `sign-out-button.tsx`, `auth/callback/route.ts`.
**Storage:** none in use. No photos, uploads or PDF files; statements print from the browser; `statements.file_path` is always empty. **No storage replacement is needed.** If photos come later: private Vercel Blob or S3, not MongoDB.
**Browser calls that must move to the server:** all writes, plus sale preview and entry date (17 client files, plus login and sign-out). Pages already load on the server.

## 2. Target design

**Layout.** `src/server/` is the only place that touches the database (`import "server-only"`, plus an ESLint `no-restricted-imports` rule for `mongodb` and `@/server/db/*` elsewhere).
`src/server/db/{client,schema,tx,write,locks}.ts`, `src/server/auth/{owner,action}.ts`, `src/server/money.ts`, and per component `src/server/<component>/{service,actions}.ts` + `service.test.ts`. Native `mongodb` driver, no Mongoose: validation lives in the database and types already exist in `src/lib/types.ts`.

| Topic | Decision |
| --- | --- |
| Money | **Integer paise, stored as int64 (`Long`)**. Exact in `$sum` and in TypeScript; the largest value today (`numeric(14,2)`, 10^14 paise) is far under the JS safe limit (9 x 10^15); the UI already works in paise (`src/lib/paise.ts`). Decimal128 is also exact but JS cannot add it without another library, and it turns into strings everywhere. Always write through one `toDbPaise()` (the driver would otherwise store big integers as doubles; the validator rejects those). Rupees appear only at the edge: services return the shapes in `types.ts` (rupee numbers), so screens do not change |
| Ids, dates | UUID strings as `_id` (URLs, `ledgerNote` and e2e rely on them), returned as `id`. Business dates stay `YYYY-MM-DD` strings; timestamps are BSON dates, one `now` per transaction from an injectable clock |
| Collections | One per table, same names and fields (`confidential_profits` loses the schema prefix), `deleted_at: null` stored explicitly. No embedding: keeps rules comparable line by line and a data copy simple. New: `locks`; `ledger_entries.line_no` (order within one transaction); better-auth's own collections |
| Validation | Strict `$jsonSchema` (`additionalProperties: false`, `bsonType: "long"` for money, enums, minimums) plus `$expr` for cross-field checks, for every collection, `validationAction: "error"` |
| Foreign keys | Services load the parent inside the transaction. Nothing is ever hard-deleted, so parents cannot vanish |
| Transactions | Every write runs in `session.withTransaction` (snapshot read, majority write). **Needs a replica set everywhere**: Atlas is one; local Docker runs a single-node one; tests use `MongoMemoryReplSet`. The callback may run again on a conflict, so it does only session work; no `Promise.all` inside |
| Locks | Snapshot isolation alone allows two transactions to both pass a balance check. So each write first does `$inc: { lock_v: 1 }` on: the car, then every party whose ledger, contributions or expenses it reads or writes (sorted), then `locks/company_capital`. A second transaction then conflicts and is retried on fresh data. This is a rule for **every** writer, including deposits, removals, confidential entries and statement approval |
| Triggers | One **write gateway** (`db/write.ts`: `insert`, `update`) runs per-collection hooks in the same transaction: split fill, sold-car lock, car field guard, fixed id, audit row, capital sync. The sale sync is queued and runs just before commit. Services never call the driver's write methods directly (lint rule + test) |
| Capital log order | `seq` comes from the locked `locks/company_capital` document, so it has no gaps or races. Running balances use `$setWindowFields` |
| Append-only | `ledger_entries`, `capital_entries`, `audit_log`, `statement_lines`, `car_sale_shares`: the gateway offers insert only, **and** the app's database user has a custom role with only `find` + `insert` on them, and no `remove` on any business collection. Setup uses a separate admin user. Custom roles on the free Atlas tier (verify in step 2) |
| Owner only | No RLS exists, so the server is the gate. `requireOwner()` runs inside `ownerRead()` and `ownerAction()`, the only ways to get a database handle. Pages must use `ownerRead` themselves: a layout check does not protect a page. Server Actions are public endpoints, so every input is parsed with zod (also blocks `{ "$gt": "" }` style injection) |
| Errors | `ownerAction` returns `{ data, error: { message } | null }`, the shape `useAction` already expects. Business errors use `UserError` with **today's exact wording**; anything else is logged and shown as a generic message |
| Confidential | Only `src/server/confidential/` and the capital total may import that collection (lint rule). A test runs every other read with a marker amount and fails if it appears |
| Login | **better-auth** with its MongoDB adapter: email + password, sign-up disabled, database sessions, login rate limit, authenticator-app plugin available later. Auth.js is weaker for password login (no database sessions); hand-written auth is not worth the risk. The owner is created by a script and recorded in `app_owner` (fixed `_id: "owner"`, so only one can exist) |
| Indexes | Unique partial: one active company; one active `car_sales` per `car_id`. Unique: `capital_entries.seq`. Normal: `car_sale_shares (sale_id, version)`, ledger `(party_id, date, created_at)`, `(car_id)`, `(ref)`; contributions and expenses `(car_id)`, `(party_id)` / `(paid_by_party_id)`; capital `(source_table, source_id)`, `(category)`, `(entry_date)`, `(corrects_entry_id)`; statements `(party_id, status, period_to)`; statement_lines `(statement_id)`; office_expenses `(template_id, due_on)`; audit `(table_name, row_id)` |

**Schema changes from now on:** edit `src/server/db/schema.ts`, run `pnpm db:setup` (creates or updates validators and indexes; safe to repeat; adds the company party and lock document). Data fixes are one-off scripts in `scripts/db/`.

**Quirks to keep, not fix:** removing an expense does not recompute `cars.kind`; a date-only edit posts no capital row; a P&S sale below the owner's price lowers capital; an all-cash split follows a changed amount; break-even edits keep their share rows.

## 3. Test strategy

- `vitest.config.ts` gets two projects: `unit` (jsdom, today's tests) and `server` (node, `src/server/**/*.test.ts`, `server-only` stubbed, one replica set per run, one database per file, cleared before each test). `pnpm test` runs both; Docker is not needed for tests.
- Test names start with the example id (`W6`, `C7`, `B8`). Money steps are test first: `test-writer` writes them failing, then the builder makes them pass. Amounts, dates and messages come from `docs/worked-examples.md` and the pgTAP files.
- Mapping of the 18 pgTAP files (494 checks): `00000`, `00002`, `00004` to schema tests; `00001`, `00008` to security; `00003` to park-sell; `00005` retired (1 placeholder); `00006` to confidential; `00007`, `00012` to statements; `00009` to investors; `00010` to cars; `00011`, `00016`, `00017` to sales; `00013` to dashboard and office expenses; `00014`, `00015` to capital. Each new file lists the pgTAP checks it drops (grants, policies, source-text matches) and what replaces them.
- New: real parallel tests (two withdrawals, two sales of one car, contribution against sale, two capital withdrawals, approve against sale edit), each run many times.
- **Parity check:** the same sample story runs on Supabase (step 4, saved as JSON) and on MongoDB (step 22); every number must match.

## 4. Steps

Every step: read the named feature file first and update it in the same step (data, rules, known issues, change log); finish with `pnpm lint`, `pnpm typecheck`, `pnpm test`; one commit. Follow golden rules as rewritten in step 1. **Never run `supabase db reset`: this worktree shares the local Supabase database with the main checkout.**

**While porting:** `main` stays on Supabase and is merged into only once, at the end. On this branch the app keeps running after every step: `requireOwner()` uses the Supabase login until step 21. A ported screen shows MongoDB data and an unported one shows Supabase data, so numbers on different screens will not agree. Between steps 10 and 14 the Sell and Edit sale buttons do not work. Do not enter real data on this branch.

### Foundation
1. **Rules and agents for the port** (small-edit). Section 5, "in step 1" list. Done: no agent or skill tells a builder to write SQL, a migration or pgTAP. Work from a session opened in this worktree so these versions load.
2. **Database, schema and test setup** (db-builder). `package.json`, `pnpm-workspace.yaml`, `docker-compose.yml` (single-node replica set), `src/server/db/{client,schema}.ts`, `scripts/db/setup.ts`, `vitest.config.ts`, `src/server/test/*`, CI job `server-tests`. All 18 collections plus `locks`, all validators and indexes, and the app role. Tests: each validator accepts a good row and rejects each bad one; setup runs twice cleanly; with the app user, update and delete on append-only collections fail. Reuse one client across requests, small pool.
3. **Owner gate, transactions, write gateway** (db-builder). `src/server/auth/*`, `db/{tx,write,locks}.ts`, `src/server/money.ts`, `eslint.config.mjs`. Hooks here: audit, fixed id, sold-car lock, car field guard. Tests: signed-out and non-owner rejected; every export of every `actions.ts` is an `ownerAction`; audit rows match before and after; error rolls everything back; two parallel writers on one lock never both pass; paise parsing (`0.10 + 0.20`, 12 digits, 3 decimals rejected, objects rejected).
4. **Record Supabase's answers** (db-builder). Run the story in `scripts/db/seed-sample-data.sql` inside `begin` + clean-slate block ... `rollback`, using a temporary copy; save positions, capital log, accounts, report and dashboard output (no ids or times) to `src/server/test/parity.json`. Done: file committed, local Supabase data unchanged.

### Money core (in order)
5. **Capital engine** (test-writer, then db-builder). `src/server/capital/service.ts`: check, split, post, accounts, log, deposit, withdrawal, transfer, reverse; split and sync hooks for all 7 sources. Tests: C1, C6-C9, B1, B2, B7-B10, B12, using direct gateway rows for sources not ported yet. This finishes all shared files, so later steps touch only their own folder.
6. **Capital screen** (ui-builder). `capital/actions.ts`, `(protected)/capital/{page,capital-forms}.tsx`. `capital.md`.
7. **Investor accounts** (test-writer, then db-builder). `src/server/investors/service.ts`: create, deposit, withdraw, position(s), free balances, history. Tests: W8, C10 (deposit and withdrawal), B11, parallel withdrawals.
8. **Investor screens** (ui-builder). `investors/{page,investors-list,money-movement-drawer}.tsx`, `investors/[id]/page.tsx`. `investors.md`, `investor-detail.md`.
9. **Cars and funding** (test-writer, then db-builder). `src/server/cars/service.ts`: create car, 6 contribution and expense functions, capital summary, list, car page loader. Tests: W1, C2, C7 (car), B3, sold-car blocks.
10. **Car screens** (ui-builder). `cars/{page,load-add-car,add-car-form}.ts*`, `cars/[id]/{page,contributions-section,expenses-section}.tsx`. Take total cost from the summary instead of a fake 1-rupee preview. `cars-list.md`, `add-car.md`, `car-detail.md`.
11. **Sale: preview and record** (test-writer, then db-builder). `src/server/sales/service.ts`. Lock car, parties with money in it, capital; then preview; then write. Tests: W2-W7, W15 (record), C3, C5, B4, B6, C10 (sale), two sales at once.
12. **Statements** (test-writer, db-builder, then ui-builder). `src/server/statements/*`: create, approve, report; `statements/{page,approve-button,statement-drawer}.tsx`, `statements/[id]/page.tsx`. Tests: W16, frozen lines and totals. `statements.md`, `statement-detail.md`.
13. **Sale: edit** (test-writer, then db-builder). Changed parties, entry date, edit. Tests: W9, W11-W15, C4, B5, edit equals fresh sale, approve against edit in parallel.
14. **Sale screen** (ui-builder). `cars/[id]/sale-drawer.tsx`. Next runs one Server Action at a time, so keep the preview debounced and ignore stale answers. `car-sale.md`.

### Company items (15-18 are independent of each other and need only step 5)
15. **Commissions** (db-builder + ui-builder). `src/server/commissions/*`, `commissions/{page,commissions-list}.tsx`. Tests: C6, C7, B7. `commissions.md`.
16. **Office expenses** (same). `src/server/office-expenses/*`, `expenses/{page,expense-form,expenses-list,template-manager}.tsx`. The reminder generator reads first and opens a transaction with a lock only if a row is missing. Tests: C6, C7, B7, day 31 in short months, two loads at once. `office-expenses.md`.
17. **Receivables and payables** (same). `src/server/receivables-payables/*`, `receivables-payables/{page,rp-list}.tsx`. Tests: C6, B8. `receivables-payables.md`.
18. **Park & Sell** (same). `src/server/park-sell/*`, `park-sell/{page,park-sell-list}.tsx`. Tests: W10, C6. `park-and-sell.md`.
19. **Confidential** (same; after 9). `src/server/confidential/*`, `confidential/{page,confidential-list}.tsx`. Tests: W10, C9, B10, B11. `confidential.md`.
20. **Home** (same; after 7-19). `src/server/dashboard/*`, `dashboard/{page,dashboard-view}.tsx`. Tests: `00013` totals, marker amount absent. `home.md`.

### Switch over
21. **Login** (db-builder, then ui-builder). `src/server/auth/*`, `src/app/api/auth/[...all]/route.ts`, `scripts/db/create-owner.ts`, `src/middleware.ts` (becomes `src/proxy.ts` in Next 16; verify), `(protected)/{layout,sign-out-button}.tsx`, `login/*`; delete `auth/callback` and, if unused, `lib/safe-path.ts` with its test. The proxy only checks that a cookie exists; `/login` does the real "already signed in" check, otherwise an expired cookie loops between `/` and `/login`. Tests: wrong password, sign-up refused, non-owner refused, expired session, rate limit. `login-and-shell.md`. Can be built any time after 3 but is switched on here.
22. **Review** (test-writer, then `profit-engine-reviewer` and `security-auditor`). Parity test against `parity.json`; confidential marker test over every read; every action refused when signed out and as a non-owner; checklist that all 38 examples and all pgTAP files are covered. Done: both reviewers clean.
23. **Remove Supabase** (small-edit). Delete `supabase/`, `src/lib/supabase/`, `scripts/db/seed-sample-data.sql`, the 3 packages, both Supabase CI jobs, ignore-file entries; add `scripts/db/seed.ts` and a CI job that runs the Playwright flow on a seeded database. Fix the comment in `use-action.tsx`. Done: build and `e2e/full-flow.spec.ts` pass with no Supabase running. Do step 26 first if data is to be kept.
24. **Docs** (small-edit). Section 5, "in step 24" list.
25. **Go live** (owner with main session). Atlas project in Mumbai, app and admin users, `pnpm db:setup`, create owner, Vercel variables and region, one tested backup and restore, then merge.
26. **Optional: copy data** (db-builder; only if question 2 says so). `scripts/db/copy-from-supabase.ts`, about 150 lines because collections match tables: read in id order, rupees to paise, keep ids and `seq`, set `locks/company_capital.seq`, insert as admin, then compare every total. Map `listed_price` to `expected_price`; on Sold Park & Sell cars set `owner_paid` = `owner_price`, else null. The owner sets a new password. Small job, not a big overhead.

**Parallel:** 15, 16, 17, 18 with each other and with 7-14; the login build (21) alongside anything after 3. Use a separate worktree per parallel builder. Otherwise go in order.

## 5. Rules, docs and tooling to change

**In step 1:**
- `CLAUDE.md` stack, commands (`pnpm db:up`, `db:setup`, `db:seed`), "Supabase write" row, code-graph note, and golden rules: **1** money is whole paise (int64), integer maths only in `src/server`, rupees only at the UI edge; **2** every collection has a strict validator and indexes in `schema.ts`, and all access goes through `ownerRead` / `ownerAction`; **3** confidential profit only in `confidential_profits`, imported only by its module and the capital total (exception unchanged); **4** money writes only through service functions, in one transaction, through the write gateway, taking the locks; ledgers insert-only; **5** unchanged; **6** example, failing Vitest test, code; **7** schema changes only via `schema.ts` + `db:setup`; connection strings server-only; never read `.env*`.
- Agents `db-builder`, `test-writer`, `test-runner`, `ui-builder`, `profit-engine-reviewer`, `security-auditor`, `small-edit`, `explorer`, `planner`. Skills: `supabase-rls` becomes `owner-access`; `inr-money`; `profit-engine`. Commands: `new-migration` becomes `schema-change`, `check-rls` becomes `check-owner-access`; `test`, `ui`, `add-worked-example`.
- `.claude/settings.json`: add `pnpm db:*` as "ask" (it could point at the live database). Hook `guard-migrations.sh` keeps its `.env` guard.

**In step 24:** `README.md`, `docs/{data-model,security,test-strategy,open-questions,token-workflow,progress}.md`, `docs/features/README.md`, `docs/design/project-profile.yaml`; a note at the top of `docs/fix-plan.md` that SQL names there are history (rules still win); remove `supabase` entries from hooks. Deny rules in `.claude/settings.json` are left for the owner to remove.

**Packages:** add `mongodb`, `better-auth`, `zod`, `server-only`; dev `mongodb-memory-server`, `tsx`. Remove `@supabase/ssr`, `@supabase/supabase-js`, `supabase`. Check that better-auth supports the chosen driver version first.
**Environment** (documented in `README.md`; the owner edits `.env.local` and Vercel): add `MONGODB_URI`, `MONGODB_DB`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`; `MONGODB_ADMIN_URI` only on the machine that runs setup. Remove `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Nothing database-related reaches the browser any more.
**MCP:** the repo's `.mcp.json` has no Supabase entry; that connector is on the owner's Claude account. Do not add a MongoDB MCP server.

## 6. Risks and size

- **The security net gets thinner.** Today a website bug cannot leak data because Postgres refuses. After the port one missed check could. The single handle, lint rules, tests and restricted user reduce this but do not equal RLS.
- **Money rules are rewritten, not moved.** About 60 functions and 37 triggers become TypeScript. The likeliest bugs are a forgotten lock or a skipped hook; the gateway, parallel tests and parity check target exactly those.
- **Token saving is not from the database.** Usage comes from the Supabase connector's tools and their output; switching that connector off saves the same tokens without a port, and a MongoDB connector would cost similar amounts. The port itself is a large token spend.
- **Atlas network:** Vercel has no fixed outgoing address on ordinary plans, so Atlas must accept connections from anywhere, protected by TLS, a long random password and the restricted user.
- **Backups:** the free Atlas tier has none (verify); do not keep real accounts there without a scheduled `mongodump`.
- **Builder friction:** `AGENTS.md` says to read Next docs in `node_modules`, but `.claude/settings.json` denies it. Builders use the public Next 16 docs instead.
- **Existing gap, unchanged:** a deposit or withdrawal can still be dated inside an approved statement period.
- **Size (estimate):** 26 steps, about 35 builder runs; roughly 2,500 lines of server code, 3,000 of tests, about 40 app files edited, 8,000 lines of SQL and 3,600 of pgTAP deleted.

## Owner's decisions (2026-12-22)

These settle the questions below.

1. Atlas free tier while building; a paid tier with backups before real accounts go in. Mumbai region. Local Docker copy for development.
2. Only test data: start empty. Step 26 is skipped.
3. Accepted: owner-only protection moves into server code.
4. Login is password only for now (default, not asked). Authenticator code later.
5. Automatic dates use India time (default, follows `CLAUDE.md`).
6. Yes: step 1 may change `CLAUDE.md`, agents, skills and commands on this branch. In `.claude/settings.json` it only adds an "ask" rule; no deny rule is removed.

The plan itself is not yet approved for building.

## Questions for the owner

1. **Where should MongoDB run?** Atlas *is* MongoDB's own online service, so "Atlas" and "online MongoDB" are the same thing. (a) Atlas free tier now, paid tier with backups before real accounts go in; (b) Atlas paid from day one; (c) your own server, where you handle updates, security and backups. **Recommended: (a)**, Mumbai region, with a free local copy in Docker for development.
2. **Is there any data worth keeping, on this computer or in online Supabase?** (a) No, only test data: start empty, skip step 26; (b) yes: do step 26 before step 23. **Recommended: (a)** unless you have entered real cars or investors.
3. **Do you accept that owner-only protection moves from the database into the app's server code?** (a) Yes, with the checks in section 2; (b) no, then the app should stay on Postgres. MongoDB has no equivalent of today's row rules. **Recommended: (a)** if leaving Supabase is final.
4. **Login: password only, or also an authenticator app code?** (a) Password only, as today, code later; (b) add the code now (one more step after 21). **Recommended: (a)** to keep the port like for like, then (b) soon after, because the login now protects everything.
5. **Which "today" should automatic dates use?** Park & Sell sale dates, capital reversal dates, monthly reminders and "sold this month" use UTC now, so before 5:30 am they fall on the previous day. (a) India time everywhere; (b) keep UTC. **Recommended: (a).**
6. **May step 1 change `CLAUDE.md`, the agents, skills, commands and `.claude/settings.json` on this branch?** The current ones tell builders to write Supabase SQL. (a) Yes; (b) no, you edit them. **Recommended: (a).**
