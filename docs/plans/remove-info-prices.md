# Remove expected and agreed prices

## Goal
Park & Sell (P&S) is a list of cars available with other dealers or people, kept to track and refer them. A listing has no price. Money is typed only when we sell the car (sold price, owner's money, our share); that flow is unchanged. Stock cars lose the expected price too.

**Done when:** no screen shows or asks for an expected or agreed price; new records do not store one; old records still open, edit and sell; every income, capital and investor figure is unchanged; tests, lint and typecheck pass; feature docs updated.

## What is involved
| Area | Where |
| --- | --- |
| Add car (drawer and `/cars/new`) | `src/app/(protected)/cars/add-car-form.tsx` 56, 103, 157, 197-202 |
| Car page tile | `cars/[id]/car-detail.tsx` 73-76 |
| Stock sale drawer prefill | `cars/[id]/sale-section.tsx` 45; `sale-drawer.tsx` 48, 56, 62 |
| P&S list, form, sale form | `park-sell/park-sell-list.tsx` 85-86, 181-206, 221-234, 241, 292 |
| Types | `src/lib/types.ts` 46-47 (`PsCar`), 79 (`Car`) |
| Services and actions | `src/server/cars/{service,actions}.ts`; `src/server/park-sell/{service,actions}.ts` |
| Validators | `src/server/db/schema.ts` 295 (`cars`), 494-495 (`ps_cars`) |

- Locks and gateway hooks: no change. Indexes: none on these fields.
- Not used by: cars list, Home, statements, investors, capital, sales service, seed script, e2e test. There is no showroom, search or export.
- `listed_price` exists only in the conversion tool, its test and docs.

## Figures do not depend on either field (checked)
- P&S income: `final_price - owner_paid` (`park-sell/service.ts` 79). Home uses the same function.
- Company capital: `final_price - owner_paid` (`capital/hooks.ts` 36-39 and 114-115).
- Stock cars: no reader of `expected_price` outside `cars/service.ts`. Cost, sale result, shares and investor balances never read it.
- One exception, history only: `convert-prices.ts` turns the agreed price of a pre-2026-12-24 Sold P&S car into `owner_paid`, once.

## Design choice
**(a) Keep in the database as legacy, off every screen and input.**
**(b) Drop completely.** Validators are strict (`additionalProperties: false`, level strict, action error), so MongoDB would then reject every update of a document that still holds a field, with error 121, even if the update does not touch it:
- `cars`: contributions, expenses, sales, sale edits and holding charges all bump `lock_v` on the car first (`db/locks.ts` 19), so all of them fail on an old car.
- `ps_cars`: edit, reserve, sell and cancel fail. Reads still work.
- Cleanup would be: stop the app, back up, `pnpm db:setup`, `$unset` on both collections (soft-deleted rows too), start the new code. `$unset` before setup fails, because today both fields are *required*.
- `audit_log` (there is no `write_log`) stores free-form copies. It is insert-only, not affected, and would keep the old prices anyway.
- `convert-prices` would break: it writes `expected_price` after applying the validators. It and PS9 would need a rewrite.

**Recommended: (a), with the fields moved from required to optional in the validators.** `strict()` already supports `optional` (used for `lock_v`). The fields leave the types, services, actions and screens; new records do not have them. No cleanup, no lost data, no failing old records. `convert-prices` and its test stay as they are.

### Old stored values
- Editing a P&S listing must not wipe them: `fields()` returns only name and phone, so `$set` never touches the prices. (Leaving `price(undefined)` there would silently store null.)
- Reserve, sell and cancel leave them too. Stock cars have no edit form.
- They stay in the database and audit history, but no screen shows them.

### Order when deploying
`pnpm db:setup` first, then the new code. New code on old validators cannot add any car (error 121: missing field). Old code works with the new validators. Do not roll back to older code once a new P&S listing exists: the old list fails on the missing field (`toRupees(undefined)`). The live database is not in use yet and starts empty, so this matters only for local databases.

## Behaviour that follows
- Stock sale drawer: the sale price starts empty (it was prefilled from the expected price). Editing a sale still prefills the saved price.
- P&S sale form: the sold price starts empty and the "Agreed: ..." hint goes. Two-way fill, split, confirm and cancel are unchanged.

## Steps
1. **small-edit: examples.** `docs/worked-examples.md` 68, 180, 206-216 and the same lines in `docs/fix-plan.md` 302, 371, 397-407.
   - Drop "agreed" and "expected" wording from the P&S example, CP5, the intro, PS1 and PS2 (all amounts stay). PS9 stays (history).
   - PS7: "An old listing with saved prices: editing, reserving, selling and cancelling leave them as saved, and income and capital ignore them."
   - PS8: "New stock cars and P&S listings store no expected or agreed price."
   - PS10: "A listing needs only the owner's name. Sold 9,40,000, owner 9,20,000, share 20,000: income 20,000. Cancelled: Available, no sale amounts."
   - Check: PS amounts are the same before and after.
2. **test-writer: failing tests.**
   - `src/server/test/rows.ts`: remove the fields from `cars` and `ps_cars` (the "missing field" test loops over these rows).
   - `db/schema.test.ts`: replace the test at 294: rows with and without the old fields are accepted, and an old `cars` row still accepts a `lock_v` update. Keep the "zero price" cases.
   - `park-sell/service.test.ts`: drop the inputs; PS7 (insert an old row directly, then edit, reserve, sell, cancel), PS8, PS10 as above; `list` returns neither field.
   - `park-sell/actions.test.ts` 60-74: remove. `cars/service.test.ts` 198-214, 226, 870: PS8, field absent.
   - Drop the inputs in `capital/position.test.ts` 306-339, `holding-charges/actions.test.ts` 50, `test/story.ts` 91-92, `src/test/car-expense-payers.test.tsx` 33.
   - `src/test/sale-drawer-split.test.tsx`: no `expectedPrice` prop; a new sale starts empty, then type 690000.
   - Leave alone: `convert-prices.test.ts`, `write.test.ts`, and raw rows in the capital, dashboard and investors tests (they show old values are harmless).
   - Check: the new assertions fail for the expected reason.
3. **ui-builder: screens.** The five screen files above. Remove fields, columns, tile, prop, prefill and hint; make the car page tiles three across at `lg`. Apply question 2 if approved.
   - Check: `sale-drawer-split` passes; lint clean; no `expected` or `agreed` price text left in `src/app`. Do not use the app until step 4 is done (saving a P&S edit would clear old prices).
4. **db-builder: server.** `schema.ts`: both fields to `optional`, still `nullable(positive)`, with a "legacy, no longer written" comment (`cars` keeps `lock_v`). Remove them from `types.ts`, both services and both actions, with unused helpers and imports.
   - Check: `pnpm test`, `pnpm typecheck`, `pnpm lint` all pass; `convert-prices.test.ts` passes unedited.
5. **test-runner, then main session: verify.** `pnpm db:setup` on the local database, then in a browser at 360px and 1440px: add a stock car, open its sale drawer, add and edit a listing, sell and cancel it. Also open, edit and reserve an old listing.
6. **small-edit: docs.** Behaviour, data, rules and one change-log line in `docs/features/{park-and-sell,add-car,car-detail,car-sale}.md` (`capital.md` only has a dated log line: leave it). Also `docs/data-model.md` 40 and 49 (legacy, optional), `docs/requirements.md` 34, `docs/fix-plan.md` 97, `.claude/skills/profit-engine/SKILL.md` 29, `docs/progress.md` (one line, with the `db:setup` order).
   - Check: "agreed price" and "expected price" remain only in history, PS9, conversion and legacy notes.

## Risks
- `pnpm db:setup` forgotten on a database: no car can be added there until it is run.
- `docs/fix-plan.md` wins over other docs, so its rule at line 97 must change in this same change.

## Owner's answers (2026-12-31)
1. Build it, **and erase the prices already saved** (see below; this overrides "they stay in the database" above).
2. Car details on a P&S entry: yes, as the next separate change.
3. Empty text: yes, "Add a car available with another dealer or owner."

## Erasing the old prices
- Keep choice (a): validators optional, so records work before, during and after the erase.
- New one-off tool, same pattern as `convert-prices`: `src/server/db/erase-info-prices.ts`, `scripts/db/erase-info-prices.ts`, `pnpm db:erase-info-prices [--apply]`. Without `--apply` it only prints counts.
- `$unset` `expected_price` on `cars`; `$unset` `expected_price` and `owner_price` on `ps_cars`. Soft-deleted rows too. Nothing else changes (not `owner_paid`, `final_price`, `lock_v` or timestamps).
- It must refuse, changing nothing, if any document in either collection still has `listed_price`: an old Sold car's agreed price is the only source of `owner_paid` until `db:convert-prices` has run.
- Safe to repeat. `audit_log` is insert-only and is not touched, so its history copies keep the old prices.
- Order per database: `pnpm db:setup`, new code, dry run, owner confirms the counts, `--apply`. It cannot be undone.

### Extra steps
- **2b. test-writer:** `src/server/db/erase-info-prices.test.ts`: dry run changes nothing and counts; apply removes only these fields, soft-deleted rows included; P&S income and capital are the same before and after; `listed_price` present stops it; a second run changes nothing.
- **4b. db-builder:** the tool, the script and the `package.json` entry. Check: 2b passes.
- **5b. main session:** dry run on the local database, show the counts to the owner, `--apply` only after a clear yes.
