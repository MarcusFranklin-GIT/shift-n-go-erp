-- Fix company_capital_position() and add investor_totals().
-- Worked examples CP1-CP9 (docs/worked-examples.md).
--
-- free = _capital_total() = cash + bank (car money is already taken out);
-- total capital = net value = free + in cars.
-- Capital rows are summed signed, by effective category: a reversal counts
-- under the category of the row it corrects.

create or replace function public.company_capital_position()
returns table (
  deposited     numeric,
  withdrawn     numeric,
  profit        numeric,
  loss          numeric,
  total_capital numeric,
  in_cars       numeric,
  free_balance  numeric,
  net_value     numeric,
  cash          numeric,
  bank          numeric
)
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  v_company_id   uuid;
  v_deposited    numeric(14,2);
  v_withdrawn    numeric(14,2);
  v_profit       numeric(14,2);
  v_loss         numeric(14,2);
  v_free         numeric(14,2);
  v_bank         numeric(14,2);
  v_in_cars      numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select p.id into strict v_company_id
    from parties p where p.kind = 'company' and p.deleted_at is null;

  -- Car sale profit and loss shares (losses are stored negative)
  select coalesce(sum(le.amount) filter (where le.type = 'profit_share'), 0),
         coalesce(-sum(le.amount) filter (where le.type in ('loss_share', 'loss_absorbed')), 0)
    into v_profit, v_loss
    from ledger_entries le
    where le.party_id = v_company_id
      and le.deleted_at is null;

  -- Capital log. Only reversal rows look through corrects_entry_id:
  -- replacement rows set it too. Receivables and payables are not counted.
  select coalesce(sum(e.amount) filter (where e.category = 'deposit'), 0),
         coalesce(-sum(e.amount) filter (where e.category = 'withdrawal'), 0),
         v_profit + coalesce(sum(e.amount) filter (where e.category in ('commission', 'park_sell')), 0),
         v_loss - coalesce(sum(e.amount) filter (where e.category = 'office_expense'), 0)
    into v_deposited, v_withdrawn, v_profit, v_loss
    from (
      select ce.amount,
             case when ce.category = 'reversal' then o.category else ce.category end as category
        from capital_entries ce
        left join capital_entries o on o.id = ce.corrects_entry_id
    ) e;

  -- Money available now (includes confidential profit)
  v_free := public._capital_total();
  v_bank := public._capital_bank_total();

  -- In cars: company contributions + expenses for unsold cars
  select coalesce(sum(sub.amt), 0) into v_in_cars
    from (
      select cc.amount as amt
        from car_contributions cc
        join cars c on c.id = cc.car_id
        where cc.party_id = v_company_id
          and cc.deleted_at is null
          and c.status <> 'Sold'
          and c.deleted_at is null
      union all
      select ce.amount as amt
        from car_expenses ce
        join cars c on c.id = ce.car_id
        where ce.paid_by_party_id = v_company_id
          and ce.deleted_at is null
          and c.status <> 'Sold'
          and c.deleted_at is null
    ) sub;

  return query select
    v_deposited,
    v_withdrawn,
    v_profit,
    v_loss,
    (v_free + v_in_cars)::numeric,   -- total_capital
    v_in_cars,
    v_free,                          -- free_balance
    (v_free + v_in_cars)::numeric,   -- net_value
    (v_free - v_bank)::numeric,      -- cash
    v_bank;                          -- bank
end;
$$;

-- investor_totals: sums over all investors; one row, zeros when there are none
create or replace function public.investor_totals()
returns table (
  deposited  numeric,
  profit     numeric,
  loss       numeric,
  net_return numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select
      coalesce(sum(ip.deposited), 0),
      coalesce(sum(ip.profit), 0),
      coalesce(sum(ip.loss), 0),
      coalesce(sum(ip.profit - ip.loss), 0)
    from public.investor_positions() ip;
end;
$$;

-- ============================================================
-- Grants
-- ============================================================
revoke execute on function public.company_capital_position()
  from public, anon;
revoke execute on function public.investor_totals()
  from public, anon;

grant execute on function public.company_capital_position()
  to authenticated;
grant execute on function public.investor_totals()
  to authenticated;
