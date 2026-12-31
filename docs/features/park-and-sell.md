# Park and Sell
**Route:** `/park-sell`
**Files:** `src/app/(protected)/park-sell/{page,park-sell-list}.tsx`, `src/server/park-sell/{service,actions}.ts`

## Today
Cars available with another dealer or owner, kept to track and refer to customers. A listing names the car (make, model, year, optional registration number) and has no price; amounts are typed only when we sell the car.

Income total, list (cards on phone, table at lg+): car (year, make, model, with the registration number under it; old listings show "No car details"), owner, phone, status, sold price, paid to owner, our share. Add/edit in a drawer: make, model, year, registration number (optional), owner name and phone; each field shows its own error. The sale drawer and the sale and cancel confirms name the car and owner ("Suresh's car" for an old listing). Reserve, Unreserve, Mark unavailable, Relist directly; Sell (drawer, then a confirm naming sold price, owner's money, our share and the split) and Cancel sale (confirm). The sale drawer takes sold price, owner's money and our share; typing one of the last two fills the other. All three start empty. Tile icon. Row buttons wrap, so Edit stays inside the table at 1440px.

## Data
MongoDB `ps_cars`. Fields: `owner_name`, `owner_phone`, `make`, `model`, `year`, `reg_no` (absent or null on old listings; the number is cleaned and checked by the server), `status`, `final_price` (sold), `owner_paid` (owner's money, set only by a sale). Our share is `final_price - owner_paid`, never stored. Page: `list` and `income` through `ownerRead`. Writes: `savePsCar`, `setPsCarStatus`, `recordPsSale`, `cancelPsSale` (owner actions, one transaction each, through the write gateway).

Legacy: `owner_price` (agreed) and `expected_price` may exist on old documents. They are optional in the validator, never read or written; editing or selling leaves them. `pnpm db:erase-info-prices` (module `src/server/db/erase-info-prices.ts`) counts them, here and in `cars`; `--apply` erases them for good. It stops if any document still has `listed_price`, so run the conversion below first. It changes no other field; `audit_log` keeps its old copies. Not run on any real database yet.

Conversion: `pnpm db:convert-prices` (script `scripts/db/convert-prices.ts`, module `src/server/db/convert-prices.ts`). It renames `listed_price` to `expected_price` in `cars` and `ps_cars`, and sets `owner_paid` on Sold Park & Sell cars. Without `--apply` it only reports. It stops before changing anything if an old Sold car has an agreed price above its sold price. It writes directly, not through the gateway, so no capital, audit or `updated_at` change. Back up and stop using the app first. Run it together with the deploy of this version. It is safe to repeat.

## Rules
- Not stock and not an investment. Income = sold price - owner's money, only when Sold. It can never be a loss.
- Sold price = owner's money + our share, exactly. Owner's money is above zero and not more than the sold price. Our share is 0 or more.
- A listing has no expected or agreed price.
- A new listing needs the owner's name, make, model and year (1900-2099); the registration number is optional and may repeat. A listing saved without car details may be saved with all four blank; once any is typed, make, model and year are needed. Saved details cannot be cleared back to nothing. Reserve, sell and cancel ignore them.
- A Sold car with a share of 0 has no capital row and no split. The owner's money never enters company capital.
- Statuses: Available, Reserved, Sold, Unavailable.
- The income of a Sold car is added to [company capital](capital.md). Cancelling the sale reverses it and is blocked if the money is already spent.
- The sell drawer takes a Cash + Bank split of our share (empty = all cash), shown only when our share is above 0, and repeated in the confirm.
- Owner's money and our share start empty on the sale form. Changing the sold price keeps the side typed last and moves the other.
- Only Available or Reserved cars can be sold, only Sold cars cancelled. Status buttons never set or clear Sold, and do nothing if the car's status changed meanwhile.
- The sale is dated today in India; so is the reversal on cancel.
- Run `pnpm db:setup` before this version, or adding or editing a car is refused. Do not go back to older code once a listing without prices exists.

## Known issues
- Sold listings cannot be given car details on screen (no Edit button).
- The sale date cannot be chosen; it is always today.
- The server allows editing a Sold car (the screen offers no Edit button for it).
- Editing a sale in place is not possible; cancel and sell again.
- The conversion has not been run on any real database.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: sale and cancel confirms, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: Cash + Bank split on sale.
- 2026-12-22: moved to MongoDB; sale and reversal dates are India time (was UTC).
- 2026-12-24: tile icon; row buttons wrap so Edit no longer spills outside the table at 1440px. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; add car and Reserve saved at 1440px; sell drawer and confirm, cancel-sale confirm and edit drawer opened and closed with Esc, not saved.
- 2026-12-24: owner's money and our share on sale (plan ps-owner-payout); income = sold price - owner's money, never a loss; expected price and agreed price optional; `pnpm db:convert-prices` added.
- 2026-12-31: agreed and expected price removed from the list, form and sale drawer; new empty-list text; `pnpm db:erase-info-prices` added (plan remove-info-prices). Checked in a browser on a throwaway test database.
- 2026-12-31: car details (make, model, year, registration number) on listings, form, list and sale and cancel texts (plan park-sell-car-details); a long car name wraps, so the row buttons stay inside the table. Checked in a browser on a throwaway database at 360px and 1440px: add, edit, sell and cancel; an old listing edited without details, reserved, sold and cancelled.
