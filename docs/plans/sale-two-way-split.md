# Two-way sale profit split (`sale-two-way-split`)

**Status:** approved by the owner on 2026-12-24 (answers relayed by the coordinating session; see Decisions).
**Goal:** in Record sale / Edit sale, the owner can type the company share as well as the investor shares; the other side recalculates at once.
**Done when:** examples W18a-W18l below pass; every split still sums to the paisa; typing investor shares works exactly as today; no server rule change.
**Branch note:** the branch has since moved to MongoDB. The drawer calls the Server Actions in `src/server/sales/actions.ts` and the checks are in `src/server/sales/service.ts`; the file and line references under Findings, and the steps, describe the Supabase version this was first built on.

## Findings
- `src/lib/sale-shares.ts:12-48` `buildSaleShares()`: investors as typed (blank = 0), company = total - sum, in whole paise. Anything typed for the company is ignored (tested, `src/test/sale-shares.test.ts:58`).
- `src/app/(protected)/cars/[id]/sale-drawer.tsx:268-276`: company field is `readOnly`; `:50` holds the typed text; `:71-76` builds the shares and the preview key. This was an owner decision of 2026-12-15 (`fix-sale-confirm-commas.md:43`); this plan replaces it.
- `sale-drawer.tsx:45`, `src/lib/sale.ts:8`: parties = those with money in the car, company last. This order is the "displayed order" below.
- `sale-drawer.tsx:88-121`: a new price refetches cost and result; new shares trigger a debounced preview. Both already work from derived values, so the new direction needs no new effect.
- Before the MongoDB port, SQL was the authority: `preview_car_sale` (`20261224000000_flow_bug_fixes.sql:103-116,182`) checks party has money in the car, share >= 0, share <= total, sum = total; `:150-164` blocks negative total capital and warns on negative free balance. `record_car_sale` (`20261225000000_fix_edit_car_sale.sql:136-140`) and `edit_car_sale` (`20261226000000_approve_ended_periods.sql:62`) run it again.
- Fix-plan 3.3 (split independent of how much each party invested) and the `profit-engine` "never pro-rata" rule both stay as written: the suggestion never looks at amounts invested.

**Affected:** screen `/cars/[id]` sale drawer only. Collections, server functions, access rules: none. Tests: `src/test/sale-shares.test.ts`, `e2e/full-flow.spec.ts`. Not affected: Park & Sell and commissions (company only, no split); confidential profit (the form reads only the car capital summary and the `previewSale` action, neither returns confidential profit).

## Rule
The side typed last stays; the other side is calculated. Every figure stays editable.
1. **Investor typed:** company = total - investors (today's behaviour).
2. **Company typed:** rest = total - company, shared among the investors:
   - typed investor amounts stay, and blank investors split what is left equally;
   - if there is no blank investor, or the typed amounts already exceed the rest, the typed amounts scale in proportion to each other (blank ones get 0);
   - if every investor is typed as 0, the rest is split equally.
3. **Paise:** round each amount down to the paisa; leftover paise go one each, in displayed order, to the investors sharing the amount (never to one whose typed amount is 0 while others scale).
4. Then typing an investor freezes the other investors at the amounts shown, and the company takes the remainder again.
5. A frozen amount that was only a suggestion counts as blank the next time the company share is typed. A typed amount that was scaled, and the saved shares of an existing sale, count as typed.

| Case | Behaviour |
| --- | --- |
| No investor (company only) | Company field stays read-only with the whole result |
| No company money in the car | Unchanged: no company field, every share typed (default, D3) |
| One investor | Investor = total - company |
| Loss | Same maths on the size of the loss; the server still blocks an investor going below zero (W6) |
| Company share above the total | Error on the company field, investors not recalculated, Review disabled |
| Company field cleared | Counts as 0 (as blank investors do); field stays empty while typing |
| Invalid company text | Error, investors not recalculated, Review disabled |
| Sale price or cost changes | Side typed last stays, other side follows the new result (default, D2). No reset when profit turns to loss, because typing a price passes through a loss |
| Expense changed elsewhere while the drawer is open | Reopening reloads; a stale split is refused by the server (sum check) |
| Edit sale | Opens with stored investor shares as typed, company calculated; a stored 0 is a typed 0, not blank |

## Worked examples (W18; add before code)
W4 car: company 2,00,000, Ravi 3,00,000, Meena 1,00,000; profit 90,000; displayed order Meena, Ravi, company.
- **a** (owner's example) Nothing typed, company 45,000: rest 45,000 -> Meena 22,500, Ravi 22,500, whatever each invested.
- **b** Ravi 30,000, Meena 15,000, then company 60,000: rest 30,000 at 2:1 -> Ravi 20,000, Meena 10,000.
- **c** Ravi 30,000, Meena blank, company 50,000 -> Ravi stays 30,000, Meena 10,000. Company 70,000 instead: 30,000 exceeds the rest 20,000 -> Ravi 20,000, Meena 0.
- **d** Ravi 0, Meena 0 typed, company 45,000 -> 22,500 each.
- **e** Paise: nothing typed, company 44,999.99: rest 45,000.01 -> Meena 22,500.01, Ravi 22,500.00 (leftover paisa to the first displayed).
- **f** After (a), price falls to 6,80,000 (profit 80,000): company stays 45,000; rest 35,000 -> 17,500 each.
- **g** Company 1,00,000 -> error "Company share cannot be more than the total ₹90,000.00"; nothing recalculated.
- **h** After (a), Ravi typed 30,000: Meena stays 22,500, company becomes 37,500.
- **i** W6 loss 1,50,000 (company + Meena): company 50,000 -> Meena 1,00,000, allowed. Company 30,000 -> Meena 1,20,000, BLOCKED by the server with the W6 message.
- **j** Three investors (Arun, Meena, Ravi) and the company, profit 90,000: Ravi 30,000 typed, company 40,000 -> Ravi stays 30,000, Arun 10,000, Meena 10,000.
- **k** After (a), Ravi typed 30,000, then company 50,000 -> Ravi 30,000, Meena 10,000.
- **l** Company 90,000 (both 0), Ravi 10,000, then company 60,000 -> Ravi 10,000, Meena 20,000.

## Function
In `src/lib/sale-shares.ts`; `buildSaleShares` is unchanged and takes the returned `typed`:
```ts
export function fillInvestors(
  parties: { party_id: string; party_kind: string }[],
  typed: Record<string, string>,
  result: number,
  companyTyped: string,
): { typed: Record<string, string>; error: string | null }
```
Returns the investors' amounts as text ("22500.00"). On error, `typed` comes back unchanged. Invalid investor text counts as blank; blank `companyTyped` counts as 0.

## Steps
- [x] 1. **small-edit** - `docs/worked-examples.md` (rule 2, add W18) and `docs/fix-plan.md` (3.3 second bullet; the W18 text is in `docs/worked-examples.md` only): add only "typing the company share fills the investors with an editable suggestion, split equally". Leave the "independent of how much each party invested" bullet as is. Check: the wording matches W18.
- [x] 2. **test-writer** - `src/test/sale-shares.test.ts`: failing tests for `fillInvestors` (list below). Check: new tests red, existing ones green.
- [x] 3. **ui-builder** - `src/lib/sale-shares.ts`: add `fillInvestors` as above. Use `toRupeeString`, `toPaise`, `fromPaise`; do the scaling `rest * typed / typedSum` with `BigInt(...)` (crore amounts in paise overflow a JS number; the target is ES2017, so no `1n` literals). Check: step 2 green.
- [x] 4. **ui-builder** - `src/app/(protected)/cars/[id]/sale-drawer.tsx`, following `docs/features/car-sale.md`:
  - state `companyTyped: string | null` (null = calculated). When set, `shown = fillInvestors(...).typed`, else `typed`. Derive it during render, with no effect, so repeated keystrokes always start from the same typed amounts and never drift;
  - company `onChange` sets `companyTyped`; investor `onChange` sets `typed` to `{ ...shown, [id]: value }` and `companyTyped` to null;
  - company field editable when the car has at least one investor; `value` = `companyTyped` or the calculated amount;
  - on a fill error, `built` carries that error with no shares, so no preview runs and Review is disabled; show the error on the company field once, not also in the alert;
  - select the text on focus for a calculated field (easy overtyping on a phone); hints: "takes the remainder" on the calculated company, "calculated, you can change it" on calculated investors.
  - Check: `pnpm typecheck`, `pnpm lint`, `pnpm test`; browser at 390 px: W18 a, b, c, f, g, h, i and one Edit sale; the confirm dialog names the same amounts as the fields.
- [x] 5. **test-writer** - `e2e/full-flow.spec.ts` sale step (profit 80,000, one investor): fill the company share (last field matching / share$/) with 35,000, expect the investor field 45000.00; then fill the investor with 40,000 and expect the company 40000.00. Check: rest of the flow unchanged. Also added `src/test/sale-drawer-split.test.tsx` (6 cases, mocked, now against the Server Actions). Not run: the e2e spec.
- [x] 6. **test-runner** - `pnpm lint`, `pnpm typecheck`, `pnpm test` (must pass with no edits to `src/server/sales/`); e2e locally if the stack is running. Done 2026-12-24 without e2e or a browser check.
- [x] 7. **profit-engine-reviewer** - review the diff: sums, paise, unchanged Server Action payload, no use of invested amounts, no confidential data.
- [x] 8. **small-edit** - `docs/features/car-sale.md` (Today, Rules, change log); one line in `docs/progress.md`. The `profit-engine` skill is not changed.

## Tests to add (step 2)
- W18 a, b, c (both), d, e, f, g, i, j; h by passing the frozen amounts to `buildSaleShares`.
- Leftover paise: rest 100.00 over three blank investors -> 33.34, 33.33, 33.33 in displayed order.
- One investor, profit and loss; company = total -> investors 0; company blank -> investors take all; invalid company text -> error.
- Result 0: company 0 is fine, company 1 is an error.
- Large amounts: total 99,99,99,999.99 with three typed investors scales and sums exactly.
- Every success case: pass the output to `buildSaleShares`; sum = |result| in paise and company = typed amount.
- Server tests: none new. The saved rule in `src/server/sales/service.ts` is unchanged.

## Risks
- On a loss, an equal split can give an investor with little capital more than they can take. The server blocks it and names the investor and the most they can take; the dealer then changes the figures.
- Changing the company share can change investor amounts the owner typed earlier (W18b). To fix every figure, type the investors and let the company follow.
- Merge: the parallel items may also touch `docs/worked-examples.md`, `docs/fix-plan.md`, `docs/progress.md`. **W18 is taken here**; others should use W19 or later. No shared code files expected (`car-detail.tsx` is not edited here).
- Droppable: steps are self-contained; dropping this change affects nothing else.

## Decisions
- **D1, answered by the owner 2026-12-24:** the suggestion between investors is **equal shares**, not by money in the car; any figure can still be changed (W18a). Go-ahead to build given the same day.
- **D2, default, not asked:** when the price or cost changes, the side typed last stays and the other side adjusts (W18f).
- **D3, default, not asked:** a car with investors only (no company money) works as today; every share is typed and the company cannot take one.
- **D4, rule set by the coordinating session, no separate owner answer seen:** amounts already typed stay, and scale in proportion when no investor is blank or they exceed the rest (W18 b, c). **Note (2026-12-24):** the owner did approve scaling: the option they chose that day stated that if all investor amounts are filled, they rise or fall in the same proportion.
