# Split error by the save button: new investor and add car

Same bug as fixed for expenses and contributions in 11f3008; the owner approved this fix on 2026-12-24.

**Cause:** both forms stop saving on a Cash and Bank split error, but show it only under the split, which can be scrolled out of view on a phone.

- [x] Failing tests in `src/test/car-money-split-error.test.tsx`.
- [x] `investors-list.tsx`: pass the split error to the drawer once submitted.
- [x] `add-car-form.tsx`: the same, naming the funder ("Investor 1: Only ₹… in cash"), in the drawer and on `/cars/new`.
- [x] Feature docs.

No change to money rules, server code or data.
