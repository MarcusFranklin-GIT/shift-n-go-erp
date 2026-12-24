# MongoDB port: test coverage checklist (step 22)

Paths are under `src/server/`. A test is found by the example id at the start of its name.

## Worked examples (48: W1-W17, C1-C10, B1-B12, CP1-CP9)

| Id | Tests |
| --- | --- |
| W1 | cars/service, investors/service |
| W2 | sales/service, investors/service |
| W3, W4, W5 | sales/service |
| W6 | sales/service, sales/edit |
| W7 | sales/service, investors/service |
| W8 | investors/service |
| W9 | sales/edit, statements/service |
| W10 | park-sell/service, confidential/service, test/confidential-marker |
| W11, W12, W13, W14 | sales/edit |
| W15 | sales/service, sales/edit |
| W16 | statements/service |
| W17 | cars/service, sales/service, sales/edit |
| C1, C8 | capital/service |
| C2 | cars/service |
| C3, C5 | sales/service |
| C4 | sales/edit |
| C6 | capital, commissions, office-expenses, park-sell, receivables-payables (service) |
| C7 | capital, cars, commissions, office-expenses (service) |
| C9 | capital/service, confidential/service |
| C10 | cars, investors, sales (service) |
| B1, B9, B12 | capital/service |
| B2, B3 | capital/service, cars/service |
| B4, B6 | capital/service, sales/service |
| B5 | capital/service, sales/edit |
| B7 | capital, commissions, office-expenses (service) |
| B8 | capital/service, receivables-payables/service |
| B10 | capital/service, confidential/service |
| B11 | capital, cars, confidential, investors (service) |
| CP1-CP9 | capital/position |

## pgTAP files (19)

Each ported test file's header lists the checks it drops and what replaces them.

| `supabase/tests/` | Vitest |
| --- | --- |
| 00000_smoke | db/schema (setup runs; 18 tables and `locks`) |
| 00001_rls_owner_only | auth/action, auth/refused, auth/login, db/app-role |
| 00002_m2_tables | db/schema, db/audit |
| 00003_m3_ps_cars | park-sell/service |
| 00004_m4_tables | db/schema, db/audit, cars/service (summary, company party) |
| 00005_m5_profit_engine | retired (one placeholder) |
| 00006_m6_confidential | confidential/service, test/confidential-marker |
| 00007_m7_statements | statements/service, test/confidential-marker |
| 00008_security_lockdown | auth/refused, auth/action, db/app-role, test/confidential-marker, lint-rules |
| 00009_investor_accounts | investors/service |
| 00010_car_funding | cars/service, db/write |
| 00011_sale_engine_v2 | sales/service, sales/edit |
| 00012_statements_v2 | statements/service |
| 00013_dashboard_polish | dashboard/service, office-expenses/service |
| 00014_company_capital | capital/service and the car, sale and company item services |
| 00015_capital_cash_bank | capital/service and the car, sale and company item services |
| 00016_flow_bug_fixes | sales/edit, sales/service |
| 00017_edit_car_sale | sales/edit, statements/service (W16) |
| 00018_company_position | capital/position, test/confidential-marker, test/parity |

Method: files and examples were mapped by test names and file headers; the 494 pgTAP checks
were not matched one by one.

## Gaps found in step 22, now covered

| Gap | Test |
| --- | --- |
| Signed-out and non-owner calls were only tried on a sample action | auth/refused |
| No check that pages read through `ownerRead` | auth/refused |
| Audit rows were only checked for some tables | db/audit |
| Confidential marker was only checked on Home and statement reports | test/confidential-marker |
| No comparison with Supabase's figures | test/parity |

## Open

- test/parity passes. `parity.json` was re-recorded on Supabase: the first recording missed the
  KA-01 `car_sale_return` row (2,55,000), which a deferred trigger posts at commit. The
  recording now runs `set constraints all immediate; set constraints all deferred;` after
  `record_car_sale`.
- Known, not fixed: the investor position read takes ledger and car money without a shared
  snapshot, so a read during a concurrent write can show a stale free balance. Writes re-check
  under locks.
- Row order of capital summary and sale shares is not compared (`parity.json` lists them by name).
- No browser run here; `e2e/full-flow.spec.ts` belongs to step 23.
