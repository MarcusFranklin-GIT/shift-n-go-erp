# Plan: vehicle-number-format (registration number: capitals and digits only)

**Goal:** on Add car, the registration number can only hold A-Z and 0-9, and must look like an Indian plate.
**Done when:** typing or pasting `ka-01 ab 1234` leaves `KA01AB1234` in the field; `KA01AB12` shows a clear message on submit and nothing is sent; the saved car shows `KA01AB1234` everywhere; blank still saves; `pnpm test`, `typecheck` and `lint` pass.
**Migration:** none. UI validation only (reasons below).
**Moved to MongoDB (2026-12-24):** the branch now sits on the MongoDB version. Saving goes through the `createCar` Server Action (`src/server/cars/actions.ts`), not a Supabase rpc, and there is no `supabase/` folder. Findings and steps below are updated to match.
**Feature files:** `add-car.md` (main), `cars-list.md`, `car-detail.md`. `park-and-sell.md` was checked and does not change.
`docs/fix-plan.md` has no rule on the format (only "reg no" as a card field, :147), so nothing there conflicts.

## Findings
Paths under `src/app/(protected)/` unless given in full.

**Entered (one place)**
- `cars/add-car-form.tsx`, field "Registration no.". Before this change it was a plain `TextField` that sent `regNo.trim() || null`, with no uppercase and no format check. The same form serves the drawer on `/cars` and the `/cars/new` page, so one fix covers both.

**Edited:** nowhere. No screen or Server Action updates `reg_no` (`docs/features/car-detail.md`: "no editing of car details"). So an old row in another format is never re-validated, and a wrong number typed today cannot be corrected in the app.
**Park & Sell:** has no registration field or column (known issue in `park-and-sell.md`). No other form takes one.
**Searched:** nowhere; there is no search or filter on it.

**Displayed (as stored, no formatter; no change needed)**
- `cars/cars-list.tsx:47`, `cars/[id]/car-detail.tsx:64`, `src/lib/car.ts:7`, `confidential/confidential-list.tsx:30`, `investors/[id]/investor-detail.tsx:128`, `statements/[id]/page.tsx:77`.

**Database**
- `src/server/db/schema.ts`, `cars` validator: `reg_no` is text or null. No pattern and no unique index on it.
- `createCar` trims it (blank becomes null) and `create` in `src/server/cars/service.ts` stores it as given.
- Read-only uses: statements (`src/server/statements/service.ts`) and capital log text (`src/server/capital/hooks.ts`). None parse the format.

**Existing stored formats**
- The seed and the server tests use short hyphenated values such as `KA-01` and `MH-01` (`src/server/test/story.ts`, used by `scripts/db/seed.ts`). They call the service, not the form, so the rule does not touch them.
- `e2e/full-flow.spec.ts` typed `KA-E2E-<run>` through the form. The new rule would block it, so it was changed.
- Real data was not inspected; assume some rows have spaces, hyphens or lowercase.

**Why no check in the database**
- A pattern on `reg_no` in the `cars` validator would also be tested on later updates of a car (selling and funding changes update it), so an old car stored as `KA-01` could no longer be sold.
- Checking in `createCar` or the service would mean changing the numbers in the seed story and many server tests. The app has one user and one entry form, so the gain is small.

## The rule
Clean on every change: remove everything except letters and digits, then uppercase.
```ts
value.replace(/[^a-z0-9]/gi, "").toUpperCase()
```
Check on submit (blank is allowed):
```ts
/^(?:[A-Z]{2}[0-9]{2}[A-Z]{0,3}[0-9]{4}|DL[0-9][A-Z]{1,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/
```
| Plate | Owner's literal rule (2 letters + 2 digits) | This regex |
| --- | --- | --- |
| `KA01AB1234`, `MH12A1234`, `DL01CAB1234` | yes | yes |
| `KA011234` (older, no series letters) | yes | yes |
| `DL1CAB1234` (Delhi, one-digit code) | **no** | yes, Delhi only |
| `22BH1234AA` (Bharat series) | **no** | yes |
| `GJ1AB1234` (one-digit code outside Delhi) | no | no; type `GJ01AB1234` |
| `KA01AB7` (short number) | unclear | no; type `KA01AB0007` |
| `MEX1234` (pre-1989), temporary plates | no | no; leave blank |

Exactly 4 final digits catches a half-typed number, which matters because it cannot be edited later.
Error text: `Enter it like KA01AB1234 (use 0007 for 7)`. State codes are not checked against a list.

## Steps
- [x] **1. test-writer** (red first). New `src/test/reg-no.test.ts` for `cleanRegNo` and `regNoError` from `@/lib/reg-no` (cases V1-V4). Check: fails only because the module is missing.
- [x] **2. ui-builder** the helper and field.
  - New `src/lib/reg-no.ts`: `cleanRegNo(value: string): string` and `regNoError(value: string): string | undefined` (blank gives `undefined`).
  - `src/components/app/form-field.tsx`: add `RegNoField`, a thin wrapper on `TextField` with `value` and `onValueChange(value)`. It calls `cleanRegNo`, and sets `autoCapitalize="characters"`, `autoComplete="off"`, `autoCorrect="off"`, `spellCheck={false}`.
  - Keep the cursor in place when editing mid-text: new position = `cleanRegNo(text before the cursor).length`; write the cleaned text and the selection to the input before calling `onValueChange`. Otherwise React moves the cursor to the end and the next letter lands in the wrong place.
  - No `maxLength`: it would cut a pasted `KA-01-AB-1234` before cleaning.
  - Export `RegNoField` from `src/components/app/index.ts`.
  - Check: step 1 is green; `pnpm typecheck` and `pnpm lint` pass.
- [x] **3. ui-builder** `src/app/(protected)/cars/add-car-form.tsx`: use `RegNoField` at :124 (keep the label "Registration no."); add `regNo: regNoError(regNo)` to `errors` (:66), which already feeds `valid`; show it with `show(errors.regNo)` like the other fields; `:101` becomes `regNo || null`. Check: in the drawer and on `/cars/new`, a bad number shows the message and sends no request; a good one saves.
- [x] **4. test-writer** new `src/test/reg-no-field.test.tsx` (cases V5-V6), and `e2e/full-flow.spec.ts`: `:10` becomes a valid number, `KA01EE` + last 4 digits of `RUN`; `:63` types it in lowercase with hyphens; `:73` still expects `REG_NO`. Check: `pnpm test` is green.
- [x] **5. test-runner** `pnpm test`, `pnpm typecheck`, `pnpm lint`. Run e2e if the local app and database are up. Manual: on an Android phone, type quickly in the field and confirm no doubled letters; if not possible, note "not yet checked on a phone" in the feature file.
  - Done: `pnpm test` (127 passed), `typecheck` and `lint` pass. **Not run:** e2e (`e2e/full-flow.spec.ts` updated only; the local database is shared by all worktrees) and the Android phone check. These counts are from before the move to MongoDB.
- [x] **6. small-edit** docs:
  - `docs/features/add-car.md`: Today (cleaning), Rules (format, blank allowed, UI-only check), Known issues (the database does not check the format), change log.
  - `docs/features/cars-list.md`: change log line for the drawer.
  - `docs/features/car-detail.md`: known issue "older cars may show a number in another format; it cannot be edited".
  - `docs/data-model.md:37`: note that `reg_no` is stored without spaces or hyphens for new cars.

## Tests to add
- V1 clean: `ka-01 ab 1234`, `KA.01/AB_1234` and ` ka01ab1234 ` -> `KA01AB1234`; `---` -> empty; non-English letters are dropped.
- V2 accepted: `KA01AB1234`, `MH12A1234`, `KA011234`, `DL01CAB1234`, `DL1CAB1234`, `22BH1234AA`, `22BH1234A`, blank.
- V3 rejected: `KA`, `KA01`, `KA01AB`, `KA01AB123`, `KA01AB12345`, `K101AB1234`, `KA1AB1234`, `DL11234`, `MEX1234`, `KA01ABCD1234`, `22BH123AA`.
- V4 rejected if it reaches the check uncleaned: `ka01ab1234`, `KA-01-AB-1234`.
- V5 field: changing the input to `ka-01 ab 1234` calls `onValueChange` with `KA01AB1234`.
- V6 field: adding a lowercase letter mid-text keeps the cursor just after it.

## Overlap with the two parallel changes
- Sale profit split: expected in `cars/[id]/sale-drawer.tsx`, `sale-section.tsx`, `src/lib/sale-shares.ts`. Investor picker: expected in `cars/[id]/expenses-section.tsx`, `money-entry.tsx`, `page.tsx`, `car-detail.tsx`. This plan touches none of these.
- Possible small conflicts: `src/components/app/form-field.tsx` and `index.ts` (if they add a component or prop), `e2e/full-flow.spec.ts` (sale and expense steps), `docs/features/car-detail.md` (change log). All are additive and easy to merge.

## Risks
- Android keyboards can repeat letters when a field rewrites text while typing; `autoCapitalize="characters"` avoids most of it, step 5 checks it.
- A direct Server Action call or database script can still store any text. Accepted: owner-only app.

## Questions for the owner
1. **Delhi one-digit plates and Bharat plates.** Your format (2 letters, then 2 digits) would refuse `DL1CAB1234` and `22BH1234AA`, which are real plates. Allow these two as exceptions? *Recommended: yes.*
2. **What comes after the first 4 characters?** *Recommended: 0 to 3 letters, then exactly 4 digits (`KA01AB1234`; type 7 as `0007`).* This catches half-typed numbers.
3. **Can the number be left blank**, as today? *Recommended: yes, for cars whose plate is not known yet, or is temporary or very old.*
4. **Cars already saved with spaces, hyphens or small letters.** They keep working and keep showing as saved. Clean them up too? *Recommended: leave them for now; a one-time clean-up can be a separate change after looking at the real data.*
5. **A wrong number cannot be corrected after saving**, because there is no edit screen for car details. Add one? *Recommended: not in this change; plan it separately if you want it.*
