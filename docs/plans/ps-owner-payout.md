# Plan: ps-owner-payout (MongoDB version)

## Goal
1. "Listed price" becomes an optional "Expected price" everywhere: Park & Sell (P&S) and our own stock cars.
2. Selling a P&S car asks for sold price, owner's money and our share. Typing one of the last two fills the other.
3. P&S income = sold price - owner's money. It can never be a loss.

**Done when:** PS1-PS10 pass in Vitest, CP5 and C6 pass as rewritten below, `parity.json` is untouched and green, feature files are updated.
**Out of scope:** P&S car details (make, model, reg no), choosing the sale date, editing a sale in place (cancel and sell again).

## Owner's decisions (final)
- Sold price = owner's money + our share, exactly. Owner's money is never more than the sold price; our share is 0 or more (0 is rare but allowed).
- The agreed owner price is information only; it does not drive income.
- Owner's money and our share start empty on the sale form. The agreed price may show as a hint.
- Expected price is optional on both kinds of car.

## Answered 2026-12-24 (plan approved by the owner)
1. The owner's money cannot be 0: blocked.
2. The agreed owner price is **optional** when adding or editing a P&S car. Blank is stored as null; a typed 0 is rejected.

## What is involved
| Place | Today | Change |
| --- | --- | --- |
| `src/server/db/schema.ts:125-131` `psSoldCheck` | Sold needs price and date | also `owner_paid`, and `owner_paid <= final_price`; all three null otherwise |
| `schema.ts:220` cars, `:412` ps_cars | `listed_price` (ps_cars: required) | `expected_price: nullable(positive)`; ps_cars gets `owner_paid: nullable(positive)`, and `owner_price` (`:411`) becomes `nullable(positive)` |
| `src/server/capital/hooks.ts:35-38, 95` | final - `owner_price` | final - `owner_paid`; null `owner_paid` counts as not Sold (`x - null` is `x` in JS) |
| `src/server/capital/service.ts:101` `inr` | private | export it for the new message |
| `src/server/park-sell/service.ts` | income `:75`, fields `:85`, sale `:124`, cancel `:146`, list `:46` | see Design |
| `src/server/park-sell/actions.ts:19-60` | `savePsCar`, `recordPsSale` | optional `expected_price` and `owner_price`; `owner_paid`, `our_share` |
| `src/server/cars/service.ts:36,169,420`, `cars/actions.ts:44,56` | `listed_price` | `expected_price`; 0 or less gives `AMOUNT_ERROR` (today a typed 0 is stopped only by the validator) |
| `src/lib/types.ts:47,78` | `listed_price` | `expected_price: number \| null`; `PsCar.owner_paid` and `PsCar.owner_price`: `number \| null` |
| `eslint.config.mjs:66` | direct writes allowed in `locks.ts` | also allow the conversion module |
| `dashboard/service.ts`, `capital/position.ts` | use `income()` and the log | none |
| UI | `park-sell/park-sell-list.tsx`, `cars/add-car-form.tsx`, `cars/[id]/{car-detail,sale-section,sale-drawer}.tsx` | see steps 6, 7 |
| Test data | `src/server/test/{rows,story}.ts` (`story.ts` is also `pnpm db:seed`) | rename, `owner_paid: null` |
| Tests | `park-sell`, `cars` (:204, :672), `capital/service` (:125, :181, :505, :521), `capital/position` (:285-305), `dashboard` (:83), `investors` (:99), `db/schema` (:36, :97-105, :188), `db/write` (:53, :68) | see step 2 |

No change: `parity.json` (its P&S car is unsold and no price field is recorded), `e2e/full-flow.spec.ts`, app role privileges (no new collection). This branch has no Supabase migrations or SQL tests left to change.

## Design
- **Store `owner_paid`; derive our share** as `final_price - owner_paid`. The two can never disagree. Set only by a sale, cleared by a cancel.
- **`recordSale` takes `{ id, final_price, owner_paid, our_share, cash?, bank? }`** in paise. Checks in order:
  1. Sold price above zero (message as today).
  2. Owner's money above zero: "The owner's money must be above zero."
  3. `owner_paid > final_price` or `our_share < 0`: "The owner's money cannot be more than the sold price."
  4. Not equal: "Owner's money ₹9,20,000 + our share ₹30,000 must equal the sold price ₹9,40,000."
  5. The car is Available or Reserved (as today).
- **Zero share:** Sold, no capital row, no split. The Cash + Bank split still covers our share only; the owner's money never enters company capital.
- **Rename the stored field, not just the label.** `ps_cars` documents must be converted anyway because `owner_paid` is a new required field, and by the project docs the app is not live yet, so this is the cheapest time. A relabel would leave a wrong name in the schema for good.
- **Old documents:** `pnpm db:setup` succeeds with old documents present, but every later change to them is refused (strict validator: missing and unknown fields). They must be converted, or a local database re-created and seeded.

### Rebalancing rule (sale form)
- The side typed last ("owner" or "share") is **held**; the other side is always sold price - held side.
- Typing in the filled side makes that side the held one.
- **Changing the sold price keeps the held side and moves the other.**
- Clearing the held side empties both. Before anything is typed, both are empty.
- If the held side is more than the sold price, the other side is empty, an error shows, and Review is blocked. The error names the side that was typed ("Our share cannot be more than the sold price.").
- Sold price is prefilled with the expected price when there is one, as today with the listed price. Integer paise only.

### Conversion: `src/server/db/convert-prices.ts`, run by `scripts/db/convert-prices.ts` (`pnpm db:convert-prices`)
Admin connection, written directly and not through the gateway, so no capital, audit or `updated_at` change. Prints the host and database first. Without `--apply` it only reports.
1. Find documents that still have `listed_price` in `cars` and `ps_cars` (soft-deleted ones too).
2. If any Sold one has `owner_price > final_price`, list them and stop **before changing anything**. That sale has to be cancelled in the old version first.
3. `applySchema(db)`, so the new validators accept the new shape.
4. One `updateMany` pipeline per collection: `expected_price` = old `listed_price`, remove `listed_price`; in `ps_cars` also `owner_paid` = `owner_price` if Sold, else null.
5. Check that P&S income and the `capital_entries` count and total are the same as before; print them.

**Safe to repeat:** only documents that still have `listed_price` are touched, so a second run changes nothing and an interrupted run can be finished. Income is unchanged because Sold cars get exactly the amount used until now.

## Worked examples (new section "Park & Sell sale", after CP9)
Agreed 9,50,000, expected 10,00,000. Start: deposit 1,00,000 = C 60,000 + B 40,000 (C cash, B bank, T total). PS1-PS5 run on.
- **PS1** Sold 10,00,000, owner 9,50,000, share 50,000 (cash): C 1,10,000 / B 40,000 / T 1,50,000. Cancelled: reversal -50,000, T 1,00,000, owner's money empty, agreed price still 9,50,000.
- **PS2** Sold 9,40,000 (below the agreed price), owner 9,20,000, share 20,000 (C 5,000 + B 15,000): C 65,000 / B 55,000 / T 1,20,000, P&S income 20,000. Split C 5,000 + B 10,000: BLOCKED "Cash ₹5,000 + bank ₹10,000 must equal ₹20,000."
- **PS3** Second car, sold 9,40,000, owner 9,20,000, share 30,000: BLOCKED "Owner's money ₹9,20,000 + our share ₹30,000 must equal the sold price ₹9,40,000." With paise, 9,40,000.50 = 9,20,000.25 + 20,000.25 is allowed (then cancelled).
- **PS4** Second car sold 9,50,000, owner 9,50,000, share 0: Sold, no capital row, T 1,20,000. Typed cash 1: BLOCKED "Cash ₹1 + bank ₹0 must equal ₹0." Cancelled: no row.
- **PS5** Sold 9,40,000, owner 9,50,000, share -10,000: BLOCKED "The owner's money cannot be more than the sold price." Owner's money 0: BLOCKED. The car stays Available, T 1,20,000.
- **PS6** (form) Sold 9,40,000, share typed 20,000: owner 9,20,000. Sold changed to 9,60,000: share stays 20,000, owner 9,40,000. Owner typed 9,45,000: share 15,000. Sold changed to 9,50,000: owner stays 9,45,000, share 5,000. Sold changed to 9,40,000: share empty, error.
- **PS7** Changing the agreed price of a Sold car changes neither income nor capital.
- **PS8** Both kinds of car are saved without an expected price; expected price 0 is rejected.
- **PS10** A P&S car is saved without an agreed price (stored empty; 0 is rejected). Sold 9,40,000, owner 9,20,000, share 20,000: works the same, income 20,000. Cancelled: agreed price still empty.
- **PS9** Conversion: an old Sold car (agreed 4,00,000, sold 4,30,000, listed 4,50,000) gets owner's money 4,00,000 and expected price 4,50,000; income 30,000 and capital unchanged; a second run changes nothing. An old sale at 3,90,000 stops the run and nothing changes.

**Changed:** W10 "agreed 4,00,000, sold 4,30,000, owner paid 4,00,000 → company income 30,000". CP5, last part: "A Park & Sell car (agreed 4,00,000) sold 3,90,000 with 4,00,000 to the owner is BLOCKED; with 3,85,000 to the owner, share 5,000: profit 73,000, loss stays 27,000, total 10,46,000; cancelled: profit 68,000, total 10,41,000." C6 keeps its numbers.

## Steps
**P** = can run at the same time as the step named. Agents run Vitest (in-memory database) only, never `pnpm db:*`.
- [x] **1. small-edit: rules first.** Examples above into `docs/worked-examples.md` and `docs/fix-plan.md`; rule text in `docs/fix-plan.md:95` and `docs/requirements.md:34`: "Income = sold price − money given to the owner; never a loss". *Check: both copies match.*
- [x] **2. test-writer: failing server tests.** Files in the table above. PS1-PS5 and PS7 in `park-sell/service.test.ts`, replacing "a price below the owner's price lowers capital"; PS8 and PS10 there, PS8 also in `cars/service.test.ts`; PS9 in new `src/server/db/convert-prices.test.ts` (validator removed with `collMod` to insert old rows); CP5 in `capital/position.test.ts`; schema cases: Sold without `owner_paid`, `owner_paid` above `final_price`, `owner_paid` while not Sold, zero expected price. In the dashboard test use an agreed price different from `owner_paid`. *Check: only the missing code makes them fail.*
- [x] **3. test-writer: failing form test (P with 2).** `src/test/ps-sale.test.ts` for `balanceSale(sold, held, typed)` returning `{ owner, share, error?, values: { final_price, owner_paid, our_share } | null }`: PS1-PS6, commas, paise, blank and invalid text, zero share. *Check: red.*
- [x] **4. db-builder: server.** Schema, hooks, `inr` export, P&S and cars services and actions, `src/lib/types.ts`, the conversion module, its script, the `package.json` command, and the conversion module added next to `locks.ts` in `eslint.config.mjs:66` (it writes past the gateway on purpose). *Check: step 2, `parity.test.ts` and `lint-rules.test.ts` green. The screens fail typecheck until 6 and 7.*
- [x] **5. ui-builder: helper (P with 4).** `src/lib/ps-sale.ts`. *Check: step 3 green.*
- [x] **6. small-edit: stock car screens (after 4; P with 7).** `add-car-form.tsx` (state, error, payload, label "Expected price"), `car-detail.tsx:74-75` (tile), `sale-section.tsx:45` and `sale-drawer.tsx:35,43,49` (prop; the prefill stays). *Check: no `listed` left under `cars/`.*
- [x] **7. ui-builder: P&S screen (after 4 and 5; P with 6).** `park-sell-list.tsx`.
  - Form: optional "Agreed owner price" and optional "Expected price".
  - List: agreed price ("—" if none), expected price ("—" if none), status, sold price, paid to owner, our share.
  - Sale drawer: sold price, "Owner's money" (hint: agreed price, no hint if none), "Our share"; `CashBankSplit` only when our share is above 0. The loss warning goes.
  - Confirm names sold price, owner's money, our share and the split. Cancel confirm uses `owner_paid`.
- [x] **8. test-runner:** `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- [x] **9. profit-engine-reviewer and security-auditor (P with each other).** Focus: hooks, validator, message order, and the lint exemption for the conversion.
- [x] **10. small-edit: docs (P with 9).** Behaviour, rules, known issues, change log: `docs/features/park-and-sell.md`, `add-car.md`, `car-detail.md`, `car-sale.md`, `capital.md:35`, `home.md`. Also `docs/data-model.md:38,47`, `docs/progress.md`, `.claude/skills/domain/SKILL.md:12`, `.claude/skills/profit-engine/SKILL.md:28`, and `docs/plans/mongodb-migration.md` step 26 (a copy from Supabase must map `listed_price` and `owner_paid` in the same way).
- [x] **11. Main session: browser check** of PS1, PS2, PS4, PS5, PS6 and one stock car, at phone and desktop width, on the local Docker database. The owner first confirms `.env.local` points at localhost and approves the `pnpm db:*` commands.
- [x] **12. Main session: commit** this change's files only.

**Owner-run, for each real database that already has cars:** back up; stop using the app; `pnpm db:convert-prices` and read the report; `pnpm db:convert-prices --apply`; then deploy this version. A new, empty database needs only `pnpm db:setup`.

## Risks
- **Conversion and deploy belong together.** Old code fails on converted documents, and new code cannot change unconverted ones (a stock car could not be sold).
- If `pnpm db:setup` from this version runs before the conversion, an old loss sale can no longer be cancelled from the old version. Run the conversion command first.
- `hooks.ts` serves six collections; `capital/service.test.ts` (C and B examples) must stay green.
- `audit_log` keeps the old field name in old entries. That is correct history.
- The Supabase version keeps its old behaviour until the MongoDB version goes live.
