-- Company capital position: deposited, withdrawn, profit, loss, in_cars, etc.
-- Mirrors investor_position() but for the company party.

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
  v_total        numeric(14,2);
  v_bank         numeric(14,2);
  v_in_cars      numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select p.id into strict v_company_id
    from parties p where p.kind = 'company' and p.deleted_at is null;

  -- Deposited: manual deposits
  select coalesce(sum(ce.amount), 0) into v_deposited
    from capital_entries ce
    where ce.category = 'deposit';

  -- Withdrawn: manual withdrawals (stored as negative, show absolute)
  select coalesce(sum(abs(ce.amount)), 0) into v_withdrawn
    from capital_entries ce
    where ce.category = 'withdrawal';

  -- Profit from car sales (ledger_entries for the company party)
  -- plus income categories in capital_entries (commission, park_sell, receivable)
  select
    coalesce(sum(le.amount), 0) into v_profit
    from ledger_entries le
    where le.party_id = v_company_id
      and le.deleted_at is null
      and le.type = 'profit_share';

  v_profit := v_profit + coalesce((
    select sum(ce.amount)
      from capital_entries ce
      where ce.category in ('commission', 'park_sell', 'receivable')
  ), 0);

  -- Loss from car sales (ledger_entries for company, stored as negative)
  -- plus expense categories (payable, office_expense)
  select
    coalesce(sum(abs(le.amount)), 0) into v_loss
    from ledger_entries le
    where le.party_id = v_company_id
      and le.deleted_at is null
      and le.type in ('loss_share', 'loss_absorbed');

  v_loss := v_loss + coalesce((
    select sum(abs(ce.amount))
      from capital_entries ce
      where ce.category in ('payable', 'office_expense')
  ), 0);

  -- Total capital (includes confidential profits)
  v_total := public._capital_total();
  v_bank  := public._capital_bank_total();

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
    v_total,
    v_in_cars,
    (v_total - v_in_cars)::numeric(14,2),  -- free_balance
    v_total,                                -- net_value = total_capital
    (v_total - v_bank)::numeric,            -- cash
    v_bank::numeric;                        -- bank
end;
$$;

-- ============================================================
-- Grants
-- ============================================================
revoke execute on function public.company_capital_position()
  from public, anon;

grant execute on function public.company_capital_position()
  to authenticated;
