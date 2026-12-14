-- F3: Investor accounts — deposits, withdrawals, derived positions.
-- Rules 3.1: total_capital = deposits - withdrawals + profit - loss
-- Amount in cars = contributions + expenses on unsold cars
-- Free balance = total_capital - in_cars. Net value = total_capital.

-- Add new ledger types for the account model
alter table public.ledger_entries
  drop constraint if exists ledger_entries_type_check;

alter table public.ledger_entries
  add constraint ledger_entries_type_check
  check (type in (
    'capital_in', 'capital_return', 'profit_share', 'loss_share',
    'loss_absorbed', 'payout', 'reinvest', 'confidential',
    'deposit', 'withdrawal'
  ));

-- ============================================================
-- create_investor: party + initial deposit in one transaction
-- ============================================================
create or replace function public.create_investor(
  p_name    text,
  p_phone   text default null,
  p_notes   text default null,
  p_initial_amount numeric default 0,
  p_date    date default current_date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_party_id uuid := gen_random_uuid();
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_name is null or trim(p_name) = '' then
    raise exception 'investor name is required';
  end if;

  insert into parties (id, kind, name, phone, notes)
    values (v_party_id, 'investor', trim(p_name), p_phone, p_notes);

  if p_initial_amount > 0 then
    insert into ledger_entries (party_id, type, amount, date, ref)
      values (v_party_id, 'deposit', p_initial_amount, p_date, 'initial_deposit');
  end if;

  return v_party_id;
end;
$$;

-- ============================================================
-- record_investor_deposit
-- ============================================================
create or replace function public.record_investor_deposit(
  p_party_id uuid,
  p_amount   numeric,
  p_date     date default current_date,
  p_note     text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_party record;
  v_id    uuid := gen_random_uuid();
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  select * into strict v_party
    from parties where id = p_party_id and deleted_at is null;
  if v_party.kind <> 'investor' then
    raise exception 'deposits are for investors only';
  end if;

  insert into ledger_entries (id, party_id, type, amount, date, ref)
    values (v_id, p_party_id, 'deposit', p_amount, p_date, coalesce(p_note, 'deposit'));

  return v_id;
end;
$$;

-- ============================================================
-- record_investor_withdrawal
-- Locks the party row to prevent concurrent over-withdrawals.
-- Amount must be <= free balance.
-- ============================================================
create or replace function public.record_investor_withdrawal(
  p_party_id uuid,
  p_amount   numeric,
  p_date     date default current_date,
  p_note     text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_party        record;
  v_total_capital numeric(14,2);
  v_in_cars       numeric(14,2);
  v_free_balance  numeric(14,2);
  v_id            uuid := gen_random_uuid();
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  -- Lock the party row to serialize concurrent withdrawals
  select * into strict v_party
    from parties where id = p_party_id and deleted_at is null
    for update;

  if v_party.kind <> 'investor' then
    raise exception 'withdrawals are for investors only';
  end if;

  -- Total capital from ledger
  select coalesce(sum(amount), 0) into v_total_capital
    from ledger_entries
    where party_id = p_party_id and deleted_at is null;

  -- Amount in unsold cars (contributions + expenses)
  select coalesce(sum(sub.amt), 0) into v_in_cars
    from (
      select cc.amount as amt
        from car_contributions cc
        join cars c on c.id = cc.car_id
        where cc.party_id = p_party_id
          and cc.deleted_at is null
          and c.status <> 'Sold'
          and c.deleted_at is null
      union all
      select ce.amount as amt
        from car_expenses ce
        join cars c on c.id = ce.car_id
        where ce.paid_by_party_id = p_party_id
          and ce.deleted_at is null
          and c.status <> 'Sold'
          and c.deleted_at is null
    ) sub;

  v_free_balance := v_total_capital - v_in_cars;

  if p_amount > v_free_balance then
    raise exception 'withdrawal exceeds free balance (free: %)', v_free_balance;
  end if;

  insert into ledger_entries (id, party_id, type, amount, date, ref)
    values (v_id, p_party_id, 'withdrawal', -p_amount, p_date, coalesce(p_note, 'withdrawal'));

  return v_id;
end;
$$;

-- ============================================================
-- investor_position: full position for one investor
-- ============================================================
create or replace function public.investor_position(p_party_id uuid)
returns table (
  party_id      uuid,
  party_name    text,
  deposited     numeric,
  withdrawn     numeric,
  profit        numeric,
  loss          numeric,
  total_capital numeric,
  in_cars       numeric,
  free_balance  numeric,
  net_value     numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_name         text;
  v_deposited    numeric(14,2);
  v_withdrawn    numeric(14,2);
  v_profit       numeric(14,2);
  v_loss         numeric(14,2);
  v_total_capital numeric(14,2);
  v_in_cars      numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select p.name into strict v_name
    from parties p where p.id = p_party_id and p.deleted_at is null and p.kind = 'investor';

  -- Deposits (positive amounts with type 'deposit' or old 'capital_in')
  select coalesce(sum(case when le.type in ('deposit', 'capital_in') then le.amount else 0 end), 0),
         -- Withdrawals (negative amounts with type 'withdrawal' or old 'payout')
         coalesce(sum(case when le.type in ('withdrawal', 'payout') then abs(le.amount) else 0 end), 0),
         -- Profit shares
         coalesce(sum(case when le.type = 'profit_share' then le.amount else 0 end), 0),
         -- Loss shares (stored as negative)
         coalesce(sum(case when le.type in ('loss_share', 'loss_absorbed') then abs(le.amount) else 0 end), 0)
    into v_deposited, v_withdrawn, v_profit, v_loss
    from ledger_entries le
    where le.party_id = p_party_id and le.deleted_at is null;

  v_total_capital := v_deposited - v_withdrawn + v_profit - v_loss;

  -- Amount in unsold cars
  select coalesce(sum(sub.amt), 0) into v_in_cars
    from (
      select cc.amount as amt
        from car_contributions cc
        join cars c on c.id = cc.car_id
        where cc.party_id = p_party_id
          and cc.deleted_at is null
          and c.status <> 'Sold'
          and c.deleted_at is null
      union all
      select ce.amount as amt
        from car_expenses ce
        join cars c on c.id = ce.car_id
        where ce.paid_by_party_id = p_party_id
          and ce.deleted_at is null
          and c.status <> 'Sold'
          and c.deleted_at is null
    ) sub;

  return query select
    p_party_id,
    v_name,
    v_deposited,
    v_withdrawn,
    v_profit,
    v_loss,
    v_total_capital,
    v_in_cars,
    v_total_capital - v_in_cars,  -- free_balance
    v_total_capital;              -- net_value = total_capital
end;
$$;

-- ============================================================
-- investor_positions: all investors at once
-- ============================================================
create or replace function public.investor_positions()
returns table (
  party_id      uuid,
  party_name    text,
  deposited     numeric,
  withdrawn     numeric,
  profit        numeric,
  loss          numeric,
  total_capital numeric,
  in_cars       numeric,
  free_balance  numeric,
  net_value     numeric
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
      p.id as party_id,
      p.name as party_name,
      coalesce(ledger.deposited, 0) as deposited,
      coalesce(ledger.withdrawn, 0) as withdrawn,
      coalesce(ledger.profit, 0) as profit,
      coalesce(ledger.loss, 0) as loss,
      coalesce(ledger.deposited, 0) - coalesce(ledger.withdrawn, 0)
        + coalesce(ledger.profit, 0) - coalesce(ledger.loss, 0) as total_capital,
      coalesce(cars_amt.in_cars, 0) as in_cars,
      coalesce(ledger.deposited, 0) - coalesce(ledger.withdrawn, 0)
        + coalesce(ledger.profit, 0) - coalesce(ledger.loss, 0)
        - coalesce(cars_amt.in_cars, 0) as free_balance,
      coalesce(ledger.deposited, 0) - coalesce(ledger.withdrawn, 0)
        + coalesce(ledger.profit, 0) - coalesce(ledger.loss, 0) as net_value
    from parties p
    left join lateral (
      select
        sum(case when le.type in ('deposit', 'capital_in') then le.amount else 0 end) as deposited,
        sum(case when le.type in ('withdrawal', 'payout') then abs(le.amount) else 0 end) as withdrawn,
        sum(case when le.type = 'profit_share' then le.amount else 0 end) as profit,
        sum(case when le.type in ('loss_share', 'loss_absorbed') then abs(le.amount) else 0 end) as loss
      from ledger_entries le
      where le.party_id = p.id and le.deleted_at is null
    ) ledger on true
    left join lateral (
      select sum(sub.amt) as in_cars from (
        select cc.amount as amt
          from car_contributions cc
          join cars c on c.id = cc.car_id
          where cc.party_id = p.id
            and cc.deleted_at is null
            and c.status <> 'Sold'
            and c.deleted_at is null
        union all
        select ce.amount as amt
          from car_expenses ce
          join cars c on c.id = ce.car_id
          where ce.paid_by_party_id = p.id
            and ce.deleted_at is null
            and c.status <> 'Sold'
            and c.deleted_at is null
      ) sub
    ) cars_amt on true
    where p.kind = 'investor' and p.deleted_at is null
    order by p.name;
end;
$$;

-- ============================================================
-- investors_with_free_balance: for the car funding dropdown
-- Only investors with free_balance > 0
-- ============================================================
create or replace function public.investors_with_free_balance()
returns table (
  party_id     uuid,
  party_name   text,
  free_balance numeric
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
    select ip.party_id, ip.party_name, ip.free_balance
    from public.investor_positions() ip
    where ip.free_balance > 0;
end;
$$;

-- ============================================================
-- Grants for new functions
-- ============================================================
grant execute on function public.create_investor(text, text, text, numeric, date) to authenticated;
grant execute on function public.record_investor_deposit(uuid, numeric, date, text) to authenticated;
grant execute on function public.record_investor_withdrawal(uuid, numeric, date, text) to authenticated;
grant execute on function public.investor_position(uuid) to authenticated;
grant execute on function public.investor_positions() to authenticated;
grant execute on function public.investors_with_free_balance() to authenticated;
