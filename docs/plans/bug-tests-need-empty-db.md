# bug-tests-need-empty-db: pgTAP suite fails on a local DB that holds data

**Goal:** all 18 files in `supabase/tests/` (494 tests) pass whether or not the local DB already holds data. Only test files change: no new migrations, no changes to triggers or policies, no changed assertions. Existing data is left as it was (every file runs in `begin ... rollback`).
**Done when:** `supabase test db` is green (1) after `supabase db reset` and (2) on a DB seeded with representative data (3+ investors, a sold car with a company contribution, capital entries, confidential profit, office expense template). Row counts and sums of every business table are the same before and after the run. CI is still green.

## Root cause
Tests set up their data on top of whatever is in the DB and assert totals that are only true on an empty DB.
- `00008:16`, `00009:105`, `00010:13`, `00011:13` delete the company party's `car_contributions` so they can re-insert the company with a fixed uuid. `block_sold_car_contrib` (`20261217000000_car_funding_v2.sql:27-50`) correctly refuses deletes on a Sold car, so setup aborts.
- `00009:84,93` expect exactly 2 rows from `investor_positions()` / `investors_with_free_balance()`; `00009:44-45` and `00010:39` look up investors by name (`Ravi`, `Meena`), so a real "Ravi" clashes.
- `00014` / `00015`: `company_capital()` starts at 0 (`00014:26`), `capital_log` `balance_after` / `total_count` and Cash/Bank `cash_after` / `bank_after` assume no earlier `capital_entries`. They delete `private.confidential_profits` but cannot delete `capital_entries` (`capital_entries_immutable`, `20261222000000_company_capital.sql:59`).
- `00013:69-77`: `generate_due_office_expenses()` must return exactly 1. Real templates add more.
- `00010:72`, `00014`, `00015` look up cars by fixed `reg_no` (`KA-01`, `MH-01`, `MH-12`, `TN-10`). These collide with real cars that have the same number.
- Data-free already: 00000-00003, 00005-00007 (schema checks or own rows only). 00004 needs the seeded company row. 00012, 00016 and 00017 reuse the company row and scope their checks to their own rows. All of these still get the shared step, so every file follows one pattern.

## Approach: clean-slate block at the top of every file
Right after `begin; select plan(n);`, put each file back into the state `supabase db reset` leaves (the only seeded row is the company party, `20241204000000_parties.sql:31`). Everything is undone by the file's `rollback`.

```sql
-- clean slate: same state as after `supabase db reset`; undone by the rollback below
set local app.clean_slate = 'on';
do $$
begin
  if current_setting('app.clean_slate', true) is distinct from 'on' then
    raise exception 'clean slate must run inside begin ... rollback';
  end if;
  truncate public.car_sale_shares, public.car_sales, public.statement_lines, public.statements,
           public.ledger_entries, public.car_contributions, public.car_expenses, public.cars,
           public.parties, public.ps_cars, public.commissions, public.office_expenses,
           public.office_expense_templates, public.receivables_payables, public.capital_entries,
           private.confidential_profits;
  insert into public.parties (kind, name) values ('company', 'Shift N GO');
end $$;
```
Why it is safe (checked against migrations):
- TRUNCATE does not fire row-level triggers (`block_sold_car_*`, `capital_entries_immutable`, `capital_sync`, `audit_*`). It does not change them either, and no table has an ON TRUNCATE trigger. Inside a transaction it is rolled back completely.
- The list covers every table that holds business data. Every foreign key between them points inside the list: contributions, expenses, sales, ledger, shares, `statement_lines`, `office_expenses.template_id`, `confidential_profits.car_id`, and the self-reference `capital_entries.corrects_entry_id`. No CASCADE, so a future table that references these fails loudly instead of being wiped silently.
- Left alone: `audit_log` (no test reads it; immutable log), `app_owner` (tests add their own owner; more than one row is allowed, `user_id unique` only), `auth.users`. No RESTART IDENTITY: `capital_entries.seq` keeps counting and tests only use it for ordering.
- Guard: `SET LOCAL` outside a transaction block does nothing (it only warns). The DO block then raises before TRUNCATE, so a file that lost its `begin` can never wipe data.
- It must run before any insert. The deferred `car_sales` capital trigger would otherwise leave pending events, and TRUNCATE refuses to run while a table has them.
- Once the block runs, the existing company delete/re-insert lines in 00008-00011 find no contributions and work unchanged. They stay as they are; no assertion changes.

**Shared file vs inline (unverified, see Q1).** `supabase test db` runs `pg_prove --ext .pg --ext .sql -r` through psql, so `\ir _shared/clean_slate.psql` would work. A `.psql` extension keeps pg_prove from treating the helper as a test. I believe, but have not checked, that the CLI bind-mounts only the paths it is given. If so, `supabase test db supabase/tests/00009_...sql` would not see `_shared/`, and the include would break single-file runs on Windows/Docker. Recommendation: put the block inline in all 18 files (about 15 lines each) and mark it with a fixed comment so one Grep finds every copy.

## Steps
1. **test-writer:** spike, no commit. On a reset DB, paste the block into a scratch copy of `00009`. Confirm that `postgres` may TRUNCATE all 16 tables (including `private.confidential_profits`) and that the file passes. Then run the block outside `begin` with psql and confirm it raises and truncates nothing. If Q1 = include, also test `\ir` for a full run and a single-file run on Windows and in CI. **Check:** report the results; stop and ask if TRUNCATE is denied.
2. **test-writer:** add the block to 00008, 00009, 00010 and 00011 right after `select plan(...)`. No other edits. **Check:** `supabase db reset` then `supabase test db`: 18 files, 494 tests pass.
3. **test-writer:** add the same block to the other 14 files (00000-00007, 00012-00017). **Check:** same as step 2; `git diff --stat` touches only `supabase/tests/`; `git diff` shows no edited assertion lines (only added lines).
4. **test-writer:** add `scripts/db/seed-sample-data.sql` (committed, dev only, see Q2). As postgres with owner claims, it calls the real RPCs: 3 investors with deposits (Ravi, Meena, Asha); a capital deposit; car `KA-01` funded by the company and Ravi, with company and investor expenses, sold with shares; an unsold car `MH-01`; a confidential profit; a monthly office expense template; a commission; a P&S car; an approved statement. Real RPCs are used, so the seeding passes the triggers.
5. **test-runner:** verification. `supabase db reset`, run the seed, then snapshot `count(*)` and `sum(amount)` (where present) for the 16 tables plus `audit_log` count. Run `supabase test db` and take the same snapshot again. **Check:** 494/494 pass; business-table snapshots identical (`audit_log` may differ only if a test committed, which must not happen). Repeat once on the owner's current local DB if they agree (Q3). Finish with `supabase db reset` and a full run.
6. **small-edit:** docs. In `docs/test-strategy.md`, add a "Test isolation" rule: every pgTAP file starts with the clean-slate block, must run inside begin/rollback, and must not depend on data outside its transaction. Add the same rule to `.claude/agents/test-writer.md`. Add a line to `docs/progress.md`. No feature file changes (see below).

## SQL objects
No new tables, functions or policies. Test-only TRUNCATE of 16 existing tables (listed above), followed by re-insert of the company party.

## Tests first
No new worked example (no money rule changes). The failing "tests" are the existing 00008-00011, 00009 counts, 00013 and 00014/00015 on a seeded DB. Step 5 reproduces them before step 2 if run first. Optional: run steps 4-5 before step 2 to record the failures.

## Feature files affected
None: no screen, table, function or policy behaviour changes. `docs/features/README.md` lists no related known issue. Docs that change: `docs/test-strategy.md`, `.claude/agents/test-writer.md`, `docs/progress.md`.

## Risks
- TRUNCATE takes ACCESS EXCLUSIVE locks for each file's duration. A running `pnpm dev` waits on queries while tests run. pg_prove runs files one after another (not verified for the current CLI; if it ran them in parallel, files would serialise on locks but not fail).
- `supabase test db --linked` against the remote DB would truncate production tables inside a rolled-back transaction: no data loss, but app requests block during the run. See Q4.
- TRUNCATE skips the immutability triggers by design. The owner may see that as bending rule 4 even though it is rolled back (Q5).
- Fixed `auth.users` ids and emails (`a0000000-...`, `owner14@test.com`; 00010, 00012, 00014, 00017 insert without `on conflict`) would clash only if the same ids or emails exist locally. Not handled; very unlikely.
- Unverified: TRUNCATE privilege on `private.confidential_profits` for the test role, and the `\ir` / bind-mount behaviour (step 1 checks both).

## Questions for the owner
1. **Shared include file or inline block?** Recommended: inline in each file. Single-file runs may not mount a shared file, and inline has no Docker/Windows path risk. The cost is about 15 duplicated lines per file.
2. **Commit the sample seed script (`scripts/db/seed-sample-data.sql`) and add a second CI job that runs the suite on seeded data?** Recommended: commit the script, and add the CI job (about 2 minutes) so this cannot come back.
3. **May step 5 also run the suite once against your current local DB (3 investors, sold car)?** It is rolled back. Recommended: yes, after a `pg_dump` backup of the local DB.
4. **Should the block refuse to run on a non-local DB** (for example, raise unless `current_setting('cluster_name', true)` / host looks local)? Recommended: no guard now; never run `supabase test db --linked`. State that in `docs/test-strategy.md`.
5. **Is TRUNCATE inside a rolled-back test transaction acceptable,** given rule 4 (ledger and capital log never deleted)? Recommended: yes. Nothing is committed and no trigger or policy changes. The alternative is rewriting assertions to be relative, which the brief rules out.
