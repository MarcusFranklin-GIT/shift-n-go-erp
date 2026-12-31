# Add car
**Route:** `/cars/new`
**Files:** `src/app/(protected)/cars/{add-car-form,load-add-car}`, `cars/new/page.tsx`

## Today
- One form, used by the drawer on `/cars` and the `/cars/new` page: reg no, year, make, model, purchase price, purchase date (IST today).
- The company amount follows what investors do not cover until it is typed; "Fill the remainder" restores that.
- Investor rows list investors with free balance.
- Shared card, field and drawer look.
- The registration number keeps only English letters and digits, in capitals, as it is typed or pasted (while a keyboard is composing, it is cleaned when composing ends).
- Shows what is left or over (whole paise). Amounts accept Indian commas; invalid text is rejected. Opens the new car after saving.
- "Does the price include a refundable holding charge?" No / Yes. Yes shows "Holding charge amount" (more than 0, less than the purchase price) and "To receive from (optional)", blank = Seller. The charge is part of the price, so funding does not change. It is saved in the same write as the car, so a bad charge creates no car.

## Data
MongoDB, via `src/server/cars/`: `addCarData` through `ownerRead`; `createCar` Server Action (`actions.ts`: zod-checked, typed rupee text parsed on the server, blank text stored as nothing).

## Rules
- Funding must equal the purchase price exactly.
- The registration number may be blank; otherwise it must be like `KA01AB1234` (0 to 3 series letters, 4 final digits), a one-digit Delhi plate (`DL1CAB1234`) or a Bharat plate (`22BH1234AA`). Checked in the form only.
- An investor cannot fund more than their free balance (the service locks and checks).
- No profit% or loss% fields.
- A party, the company included, has at most one funding row (W17).
- The company amount lowers [company capital](capital.md); the car is not created if there is not enough, and the message shows by the submit button.
- The holding charge waits on Receivables and payables until the car is sold. It is not a funding row.
- The company row and each investor row have a Cash + Bank split (empty = all cash). An investor's cash or bank cannot go below 0 while free balance is 0 or more, so an existing investor (cash 0 until moved with Transfer) must type bank or move money first.
- An investor cannot put in more than the other investors leave of the purchase price: the field says the most it can be, and nothing is saved.
- An all-cash or all-bank split follows its amount when that changes, for example when the company amount drops as an investor is added. A mixed split stays as typed and must be corrected.

## Known issues
- An investor row can be typed above that investor's free balance; only the server check reports it.
- The server does not check the registration number format.
- The registration field is not yet checked on an Android phone.
- The holding charge fields are not yet checked in a browser.

## Change log
- 2026-12-25: optional holding charge (Yes/No, amount, To receive from), saved with the car in one write. Checked in a browser on a throwaway test database.
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: fixed commas, float totals, company pre-fill and labels.
- 2026-12-14: company funding lowers company capital; inline errors; commas accepted.
- 2026-12-15: company funding takes a Cash + Bank split. Not yet checked in a browser.
- 2026-12-22: MongoDB port step 10: create goes through a Server Action. Not checked in a browser.
- 2026-12-22: MongoDB port step 9: car service (`src/server/cars/service.ts`), tested on MongoDB.
- 2026-12-22: MongoDB port: the car service rejects a party listed twice in the funding (W17).
- 2026-12-22: "Use full balance" button added to each investor row, fills the investor's entire free balance as their contribution amount.
- 2026-12-22: fixed the button filling 1/100th of the balance. Not yet checked in a browser.
- 2026-12-24: "Listed price" renamed "Expected price" and made optional (plan ps-owner-payout).
- 2026-12-24: merged into the MongoDB version.
- 2026-12-24: "Use full balance" and creating a car checked in a browser on MongoDB.
- 2026-12-24: investor rows take a Cash + Bank split (empty = all cash); "Use full balance" fills it. Not yet checked in a browser.
- 2026-12-24: shared card, field and drawer look. Checked (production build, sample data, 360px and 1440px): page and drawer opened with no console errors, overflow or clipped text; Add car drawer opened, fitted the screen, took focus and closed with Esc; add car with investor funding saved end-to-end at phone size (WebKit).
- 2026-12-24: registration number cleaned to capitals and digits and format checked. Checked in a browser on a local test database.
- 2026-12-24: a Cash and Bank split error is also shown by the save button, naming who it is for (it could be scrolled out of view). Investor split, its checks and this message checked in a browser on a local test database.
- 2026-12-25: "Use full balance" removed and investor amounts limited to the purchase price; an all-cash or all-bank split now follows its amount (the company bank field kept the full price after an investor was added). Checked in a browser on a local test database.
- 2026-12-31: expected price removed; new cars do not store one (plan remove-info-prices). Checked in a browser on a throwaway test database.
