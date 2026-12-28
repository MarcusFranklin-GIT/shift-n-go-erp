# Progress log

One short entry per session, newest last. Written by `/handoff`.

- 2026-12-12 · Planning: requirements, build plan, data model, worked examples and Claude Code setup committed. Next: answer open questions, then `/plan-milestone M0`.
- 2026-12-13 · First build M0-M7 committed (8586122).
- 2026-12-14 · Review + new investor/sale rules. Wrote `docs/fix-plan.md`; updated requirements, data model, worked examples, skills. Next: F0 then `/plan-milestone F1`.
- 2026-12-14 · F0: CI green, progress file created (PR #2).
- 2026-12-14 · F1: Security lockdown — is_owner() on all functions, select-only money tables, confidential leak fix (PR #3).
- 2026-12-14 · F2: UI foundation — font fix, teal theme, mobile-first shell, shared components (PR #4).
- 2026-12-14 · F3: Investor accounts — deposits, withdrawals, derived positions (PR #5).
- 2026-12-14 · F4: Car funding v2 — create_car with funding, free-balance checks (PR #6).
- 2026-12-14 · F5: Sale engine v2 — preview, record, edit with share allocation (PR #7).
- 2026-12-14 · F6: Frozen statements — statement_lines snapshot, investor_report (PR #8).
- 2026-12-14 · F7: Dashboard polish — SQL totals, generate_due_office_expenses, dashboard tiles (PR #9).
- 2026-12-14 · F8: E2E tests and cleanup — Playwright setup, dead code removal, PayoutForm→withdrawal (PR #10).
- 2026-12-15 · Company capital Cash and Bank (`docs/plans/capital-cash-bank.md`): steps 1-7 (tests, migrations, UI, docs) written, not committed; screens not checked in a browser; `supabase test db` and lint/typecheck still to run.
- 2026-12-14 · Company capital (`docs/plans/capital.md`): migration, pgTAP C1-C10, `/capital` UI and docs written, not committed. Next: verify lint, typecheck, `supabase test db`, manual C1/C7/C8; apply CLAUDE.md golden rule 3 wording.
- 2026-12-15 · Edit car sale fix (`docs/plans/bug-edit-car-sale.md`): migration and UI (entry date, prefilled shares, current-share Distribution) written, not committed; not checked in a browser.
- 2026-12-15 · Tests no longer need an empty DB (`docs/plans/bug-tests-need-empty-db.md`): clean-slate block in all 18 pgTAP files, sample seed script, seeded CI job; 494 pass on empty and seeded DB locally, CI job not yet run; not committed.
- 2026-12-22 · MongoDB port (`docs/plans/mongodb-migration.md`) steps 1-24 on `feature/mongodb-migration`: Supabase replaced by MongoDB, better-auth and server-only access; docs updated. Most screens not checked in a browser. Next: step 25, go live (Atlas, app and admin users, `pnpm db:setup`, owner, Vercel variables, tested backup), then merge.
- 2026-12-22 · Company capital position fix on Supabase (`docs/plans/capital-pct.md`): figures, percentage badges and "Use full balance" on `ui/brand-refresh`.
- 2026-12-24 · The same work on MongoDB (`docs/plans/capital-pct-mongodb.md`): `capital/position.ts` and investor `totals` (CP1-CP9), `ui/brand-refresh` merged, `supabase/` files dropped; money and security reviews passed; affected screens checked in a browser; 578 tests, lint, typecheck and the end-to-end test pass. Next: step 25 (go live).
- 2026-12-24 · Park & Sell owner's money (`docs/plans/ps-owner-payout.md`): built, tested, reviewed and checked in a browser on test data; conversion (`pnpm db:convert-prices`) not run on any real database.
- 2026-12-24 · Investor cash and bank on MongoDB (`docs/plans/investor-cash-bank.md`): transfer, Cash and Bank split on investor money, investor sale returns; docs updated; money and security reviews passed; Home, investors, transfer, withdraw and car sale checked in a browser on a local test database, and later the add car, contribution and expense forms; not deployed. Before go-live `pnpm db:setup` must run on each database, since old code works with the new validators but new code fails on the old ones.
- 2026-12-24 · Logo theme (`docs/plans/ui-logo-theme.md`, branch `ui/logo-theme`, based on `feature/mongodb-migration`): steps 1-9 built and committed. All 18 pages opened at 360 and 1440: no console errors, overflow or small targets; wording and figures unchanged. Steps 10-14 done: 70 drawer openings, one- and three-page statement prints, 664 tests, build, e2e and the confidentiality review all pass; feature docs updated. Not merged or pushed. Forms opened but not saved are listed in `docs/features/README.md`.
- 2026-12-24 · Two-way sale split (`docs/plans/sale-two-way-split.md`, W18) on `fix/sale-two-way-split`: the company share can be typed and suggests equal investor shares; money review passed. Merged into `feature/mongodb-migration`; checked in a browser on a local test database; end-to-end test passes.
- 2026-12-24 · Expense payers (`docs/plans/expense-car-investors.md`) on `fix/expense-car-investors`: an investor payer needs a live contribution in the car (enforced in `addExpense`); older rows may differ. Money review and 593 tests passed. Merged into `feature/mongodb-migration`; checked in a browser on a local test database; end-to-end test passes.
- 2026-12-25 · Logo theme merged with the newer `feature/mongodb-migration` (two-way sale split, vehicle number format, expense payers): only notes files conflicted. 773 tests, lint, typecheck, build, all 18 pages, 66 drawer openings and the end-to-end test pass. Not pushed.
- 2026-12-25 · Holding charge receivable (`docs/plans/holding-charge-receivable.md`) on `feature/holding-charge-receivable`: built and tested (833 tests, end-to-end test, lint, typecheck); money and security reviews passed; Add Car, receivables, car, sale, investor, capital and statement screens checked in a browser on test data; not deployed. Before going live `pnpm db:setup` must run on each database, and do not roll back to older code once a car-linked charge exists.
