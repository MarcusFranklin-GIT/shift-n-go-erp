# Car details on Park & Sell listings

## Goal
A Park & Sell (P&S) listing says which car it is: make, model, year and an optional registration number. Today it holds only owner name, phone and status, so two cars from one owner look the same. No price returns to a listing.

**Done when:** a listing can be added and edited with these details; the list shows the car first, then its owner (table and phone cards); old listings without details still open, edit, reserve, sell and cancel; sale figures are unchanged; tests, typecheck and lint pass; checked at 360px and 1440px; docs updated.

**Out of scope:** any price on a listing, linking to stock `cars`, search, customer matching.

The steps follow the owner's answers of 2026-12-31, listed at the end.

## What is involved
| Area | Where | Change |
| --- | --- | --- |
| Validator | `src/server/db/schema.ts` 488-507 (`ps_cars`) | four `optional` fields |
| Service | `src/server/park-sell/service.ts` 21-24, 50-60, 83-104 | input, `list`, `fields`, `create`, `update` |
| Action | `src/server/park-sell/actions.ts` 19-30 | four inputs |
| Type | `src/lib/types.ts` 42-52 (`PsCar`) | four nullable fields |
| Year check | `src/lib/car.ts`; today inline at `src/app/(protected)/cars/add-car-form.tsx` 103 | shared `yearError` |
| Screen | `src/app/(protected)/park-sell/park-sell-list.tsx` 82-84, 149-167, 176-206, 277 | columns, form, sale and cancel texts |
| Sample data | `src/server/test/story.ts` 88-92 (also used by `pnpm db:seed`) | give the sample listing details |

- **Locks:** none; the sale and status functions are untouched. **Indexes:** none.
- **Gateway:** no change. `fillSplit` and `syncCapital` read only status and amounts, so an edit of details posts nothing. The audit row copies the whole document, so it includes the details.
- **Other readers of `ps_cars`:** Home (status counts, income) and `income` use no names. Only `src/server/capital/hooks.ts` 147-153 uses the owner: label "Park & Sell: Suresh's car", counterparty "Suresh". Reversals copy the original label. Left as is (Q5).
- **Not affected:** `/capital` screen, receivables, statements, investors, `convert-prices`, `erase-info-prices` tool, `parity.json` (only P&S income), e2e (does not visit P&S).

## Rules
- **New listing:** owner name, make, model and year required; registration optional (Q1).
- **Edit:** the same, except that a listing stored without a make may be saved with all four details blank. Once any detail is typed, make, model and year are needed. Details already saved cannot be cleared back to nothing (Q2).
- Reserve, sell and cancel never look at the details and never change them.
- **Year:** 1900-2099, "Enter a 4-digit year" (the Add car check; there it may stay blank).
- **Registration:** blank, or a valid plate. The server cleans it with `cleanRegNo` and checks it with `regNoError`. Stock cars check only in the form, because old stock cars have other formats; P&S has no old numbers, so a server check is safe. It goes in the service, not the validator.
- **Same number twice:** allowed (Q4).
- **Messages:** "Enter the make." / "Enter the model." / "Enter the year."

## Design notes
- The new fields go in `optional` as `make`, `model`, `reg_no`: `textOrNull`, `year`: `nullable(int())`. As required fields, every update of an old document would fail with error 121.
- **Do not add them to `goodRows.ps_cars`** (`src/server/test/rows.ts`): `schema.test.ts` 204 expects every field there to be required.
- `list` uses `row.make ?? null` and so on, because old documents lack the fields.
- `carTitle` returns "Car" with no details, so the screen tests `car.make` first.

## Steps
1. **small-edit: worked examples.** `docs/worked-examples.md` 216-217 and the same list in `docs/fix-plan.md` 407 onwards.
   - PS10 now says "A listing needs only the owner's name", which this change makes untrue. New start: "A listing needs the owner's name, make, model and year, and no price." Amounts stay.
   - PS12: "A listing for a 2019 Hyundai Creta, KA01AB1234, sold 9,40,000 with 9,20,000 to the owner: income 20,000. The details are the same after the sale and after it is cancelled."
   - PS13: "An old listing without car details can be edited, reserved, sold (4,30,000, owner 4,00,000, income 30,000) and cancelled without adding them."
   - Check: no amount in PS1-PS11 changed.
2. **test-writer: failing server tests.**
   - `src/server/park-sell/service.test.ts`: `car()` gets a default make, model and year; line 125 passes them; PS10 renamed. Add PS12 and PS13 (raw insert of `goodRows.ps_cars()`, then edit, reserve, sell, cancel, using `expectPayouts`), plus:
     - values trimmed; registration optional and stored null; `ka-01 ab 1234` stored `KA01AB1234`;
     - refused with nothing written: no make, no model, no year, bad plate, year 19 and 20199;
     - old listing: all blank saves; any of make, model or year without the others, or only a number, is refused; full details save;
     - a listing with details cannot be saved without make, model and year;
     - two listings with the same number are both saved (Q4);
     - `list` returns nulls for an old document.
   - `src/server/park-sell/actions.test.ts`: add with all four fields; `addCar` and line 64 pass make, model and year.
   - `src/server/db/schema.test.ts`: `ps_cars` accepted with and without the four fields and with nulls; `bad.ps_cars` gets a fractional year and a number as make.
   - Pass make, model and year in `src/server/capital/position.test.ts` 306, `src/server/db/erase-info-prices.test.ts` 59 and `src/server/test/story.ts` 89 (sample: 2018 Maruti Swift).
   - New `src/test/car.test.ts`: `yearError` for blank, 1999, 2019, 19, 20199, 1899, "abcd".
   - Check: only the new assertions fail, for the expected reason.
3. **db-builder: server.** `schema.ts`, `types.ts`, `park-sell/service.ts`, `park-sell/actions.ts`, and `yearError(value: string): string | undefined` in `src/lib/car.ts`.
   - `PsCarInput`: the four fields optional and nullable. Action: `year` as in `cars/actions.ts` 43, the rest `z.string().nullish()`.
   - `update` reads the row with `find` first (keep "car not found") and passes whether details are required.
   - `setStatus`, `recordSale`, `cancelSale`, `income` and `capital/hooks.ts` stay unedited.
   - Check: step 2 is green, `pnpm typecheck` passes, `parity.test.ts` passes unedited.
4. **test-writer: failing screen test.** New `src/test/park-sell-list.test.tsx`, actions mocked as in `sale-drawer-split.test.tsx`.
   - The list shows "2019 Hyundai Creta", its number and the owner; an old listing shows "No car details" and the owner.
   - Add without make, model or year shows all three messages and calls nothing; a good form sends the cleaned number and a numeric year.
   - An old listing saves with details blank. The sale confirm names the car and the owner.
5. **ui-builder: screen.** `park-sell-list.tsx`, and `add-car-form.tsx` 103 uses `yearError` (same behaviour).
   - **Columns:** first "Car" (card title): `carTitle`, with the number on a muted second line; old listings show muted "No car details" (Q3). Then Owner and Phone (both `mobile: "subtitle"`). The rest is unchanged.
   - **Form:** Make, Model, Year (numeric keypad), Registration no. (optional, `RegNoField`) in a two-column grid as on Add car, then owner name and phone. `noValidate`, so every field shows its own message. Hint on an old listing: "Add the car details if you know them."
   - **Sale drawer description, sale confirm, cancel confirm:** one local helper gives "2019 Hyundai Creta (KA01AB1234) from Suresh", or "Suresh's car" for an old listing. Amounts and the rest of the text stay.
   - Check: step 4 is green, lint clean, `add-car-funding.test.tsx` passes.
6. **test-runner, then main session: verify.** `pnpm test`, `pnpm typecheck`, `pnpm lint`. Then on a **throwaway database** (see Risks), at 360px and 1440px: add with all details; add without a number; insert one old-style listing, then edit, reserve, sell and cancel it; sell and cancel a detailed one.
   - Check: no overflow or clipped text with a long model name; Edit stays inside the table at 1440px. If row buttons take more than two lines there, put the phone under the owner's name.
7. **small-edit: docs.**
   - `docs/features/park-and-sell.md`: Today, Data, Rules, the `db:setup` note; delete the "Records no car details" issue; add "Sold listings cannot be given details on screen"; change log.
   - `docs/data-model.md` 49: the four fields (optional; older listings lack them; number cleaned and checked by the server).
   - `docs/fix-plan.md` 97 and `docs/requirements.md` 32: a listing names the car and has no price.
   - `docs/progress.md`: one line, with the `db:setup` order.
   - `add-car.md` does not change (same behaviour).
   - Check: no doc still says a listing has no car details.

## Risks
- **`pnpm db:setup` must run before the new code** on each database, or adding or editing a listing fails (error 121). Older code still works on the new validators, but editing there leaves the details untouched and unseen.
- **Local database is shared.** `db:setup` from this worktree would replace validators another session may be changing (office expenses). Use a throwaway database for step 6; on the shared one, run it only after both changes are merged.
- **Merge:** the other session edits `schema.ts` and `types.ts` too. Ours are small additions in `ps_cars` and `PsCar`; expect an easy merge.
- **Old Sold listings** keep showing "No car details", because Sold rows have no Edit button. Accepted unless the owner objects.
- **Plates the check refuses** (temporary, very old): leave the number blank, as on Add car.

## Owner's answers (2026-12-31)
1. New listing: make, model and year required; registration number optional.
2. Editing an old listing without details: may be saved without adding them.
3. Old listing in the list: grey "No car details", then the owner's name.
4. Same registration number twice: allowed.
5. Company capital history label ("Park & Sell: Suresh's car"): leave as it is.

Plan approved by the owner on 2026-12-31.
