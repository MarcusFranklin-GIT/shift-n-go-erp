# Plan: bug-edit-car-sale

**Goal:** sale edits follow rule 5 and W9: reversing rows then new rows on an owner-selectable **entry date**; edit checks and the edit preview no longer count the old shares; no future dates.
**Done when:** `00016_edit_car_sale` and the rewritten `00012` pass with the whole suite; W6 re-split is no longer blocked; the edit dialog prefills the shares and the entry date; feature docs updated.

## Owner decisions (final, they replace the earlier recommendations Q1-Q6)
1. Edit sale has a user-selectable **entry date**, used for reversal rows, new ledger rows **and** company capital entries. Default = the sale date in the form.
2. If that default is inside an approved statement period of an affected investor, the default is **today (IST)**. Any entry date inside such a period is refused with a clear error.
3. No future dates: entry date and `sold_on` must be <= today in IST (today allowed). Enforced in SQL for record and edit.
4. Car page "Distribution" shows current shares only. The edit dialog prefills the old shares. An edit that changes no shares posts no ledger rows. No statement "Adjustment" label.

5. (Added at build) The entry date must be **after** the latest approved `period_to` of every investor whose share changes (not only outside approved periods), and <= today IST. Default = the sale date if allowed, else today. This replaces the narrower "inside a period" wording in decision 2 and in the rules below.

## Root cause (latest code: `supabase/migrations/20261223000001_capital_cash_bank_rpcs.sql`)
1. Dates: `edit_car_sale` :717-723 inserts each reversal with `rec.date`; :743 new rows use `p_sold_on`. An edit can change an approved period, so the next statement's opening no longer equals the approved closing. `00012` T14-T17 tested for this.
2. Double count: `edit_car_sale` :682-684 runs `preview_car_sale` while the old shares are still in the ledger (preview :453-455). W6 then edit Meena to 90,000 gives a false BLOCK. The edit form calls the same preview on a Sold car, where :458-473 also takes the money in the car off again, so free balance is too high.
3. Noise: the :717 loop reverses every row with `ref = sale id`, including earlier reversals (rows grow 2, 6, 14).
4. Capital: `_capital_sync_car_sale` (`20261223000000_capital_cash_bank.sql`:410) dates everything with `sold_on`. Cash/bank split logic stays.
5. There is no IST "today" in SQL (`current_date` is UTC); no future-date check anywhere.
6. UI: `cars/[id]/page.tsx` never loads `car_sale_shares`; `SaleForm` shares start `{}`; "Distribution" lists every ledger row.

## Signatures (builders: use these exactly)
New migration `supabase/migrations/20261224000000_fix_edit_car_sale.sql`.

```sql
-- today in India; invoker, stable
public.today_ist(p_at timestamptz default now()) returns date
  -- (p_at at time zone 'Asia/Kolkata')::date

alter table public.car_sales add column entry_date date;   -- null = sold_on

-- the default the UI prefills; plpgsql, stable, security definer, is_owner() first
public.edit_sale_entry_date(
  p_car_id uuid, p_sale_price numeric, p_sold_on date, p_shares jsonb
) returns date

-- drop the 7-arg version first, then create
public.edit_car_sale(
  p_car_id uuid, p_sale_price numeric, p_sold_on date, p_buyer text, p_shares jsonb,
  p_return_cash numeric default null, p_return_bank numeric default null,
  p_entry_date date default null            -- null = edit_sale_entry_date(...)
) returns void

public.record_car_sale(...)    -- signature unchanged, adds the sold_on check
public.preview_car_sale(uuid, numeric, jsonb)   -- signature unchanged
```

Grants: `today_ist`, `edit_sale_entry_date`, the new `edit_car_sale`: revoke from `public, anon`, grant to `authenticated`.

### Rules inside them
- **Affected investor:** an investor whose new share for this sale (signed: + profit, - loss, by type) differs from the current net of their ledger rows with `ref = sale id`. An investor whose share does not change gets no rows and is not affected.
- **`edit_sale_entry_date`:** `d := p_sold_on`. If `d > today_ist()`, or an affected investor has a statement with `status = 'approved'`, `deleted_at is null` and `period_to >= d`, return `today_ist()`; else `d`. It does not write.
- **`edit_car_sale`, in order:** `is_owner()`; lock car; price check; `p_sold_on <= today_ist()`; entry date := `coalesce(p_entry_date, edit_sale_entry_date(...))`, must be `<= today_ist()`; preview errors; if any affected investor has an approved statement with `period_to >=` the entry date, raise (also when the default is today). Then, per party whose net changes: reverse the **net per type** and post the new row, both dated the entry date. Version +1, shares written for all parties, `car_sales.entry_date` set.
- **No share change:** no ledger rows, no period check (no affected investor); version +1.
- **`record_car_sale`:** `p_sold_on <= today_ist()`; ledger and capital stay dated `sold_on`; `entry_date` stays null.
- **`_capital_sync_car_sale`:** date = `coalesce(v_sale.entry_date, v_sale.sold_on)` for both the reversal and the new row.
- **`preview_car_sale`:** current total capital leaves out ledger rows with `ref` = the car's active sale id; in-cars leaves out `c.id = p_car_id` and no longer subtracts `v_cap_in_car`.

### Error messages (exact)
- `Sale date cannot be in the future.`
- `Entry date cannot be in the future.`
- Entry date before (not inside) an approved period: `Entry date %s is before %s's approved statement (%s to %s). Pick a later date.`
- `format('Entry date %s is inside %s''s approved statement (%s to %s). Pick another date.', ...)`, dates as `to_char(d, 'DD Mon YYYY')`.

### How the UI gets the default date (edit mode only)
- Call `rpc('edit_sale_entry_date', {p_car_id, p_sale_price, p_sold_on, p_shares})` next to the preview call, whenever price, sale date or shares change. Put the result in an "Entry date" date input until the owner types in it; after that keep the typed value.
- Send it to `edit_car_sale` as `p_entry_date`. Show the SQL error text as it is.
- Sale date and entry date inputs get `max` = today in IST (`new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Kolkata'}).format(new Date())`). SQL stays the authority.

## Affected
Screens: `/cars/[id]` sale section, `/statements`, `/capital`. Tables: `car_sales` (new column), `ledger_entries`, `car_sale_shares`, `capital_entries`. Functions: as above. Tests: 00012 (T14-T23), new 00016.

## Steps
1. **Done:** worked examples (`docs/worked-examples.md`, `docs/fix-plan.md` section 7: rule 5, W9, W11-W15, C4).
2. **Done:** failing `supabase/tests/00016_edit_car_sale.test.sql`; `00012` T14-T23 rewritten.
3. **db-builder:** the migration above. Check: tests green (without resetting the owner's database; apply with `supabase migration up`).
4. **ui-builder:** `cars/[id]/page.tsx` loads `car_sale_shares` for the active sale at `sale.version`; `car-detail.tsx` passes `initialShares` to `SaleForm` (company still fills the remainder), adds the Entry date input and `max` dates; "Distribution" shows current shares only. Check: `pnpm typecheck`, `pnpm lint`; the edit dialog opens with the old shares and Confirm is enabled without retyping.
5. **small-edit:** `docs/features/car-sale.md` (remove fixed issues, add behaviour and change log), `capital.md` (car sale row date: sale date, edits: entry date), `statement-detail.md`, `docs/progress.md`; "dated today" in `.claude/skills/profit-engine` is stale.

## Risks and open points
- If an affected investor's approved period ends today or later, no entry date is allowed: the edit is blocked until the day after that period ends.
- An entry date before the sale date is allowed if it is after every affected investor's approved periods.
- `record_car_sale` with a `sold_on` inside an approved period is still allowed (the period rule is for edits only).
- A capital reversal is checked against the current cash/bank balance, so it can block with a message that surprises the owner.
