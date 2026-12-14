-- F1: Security lockdown (R1, R2, R7, R9)
-- Goal: only the owner can read or change anything, even by calling the API directly.

-- ============================================================
-- R2: Fix app_owner policy — select only, no self-insert
-- ============================================================
drop policy if exists "owner_only" on public.app_owner;

create policy "owner_select_only" on public.app_owner
  for select
  using (user_id = auth.uid());

revoke insert, update, delete on public.app_owner from anon, authenticated;

-- ============================================================
-- R9: Money tables become select-only for clients
-- ============================================================

-- ledger_entries: select only
drop policy if exists "owner_only" on public.ledger_entries;
create policy "owner_select_only" on public.ledger_entries
  for select
  using (public.is_owner());
revoke insert, update, delete on public.ledger_entries from anon, authenticated;

-- car_sales: select only
drop policy if exists "owner_only" on public.car_sales;
create policy "owner_select_only" on public.car_sales
  for select
  using (public.is_owner());
revoke insert, update, delete on public.car_sales from anon, authenticated;

-- statements: select only
drop policy if exists "owner_only" on public.statements;
create policy "owner_select_only" on public.statements
  for select
  using (public.is_owner());
revoke insert, update, delete on public.statements from anon, authenticated;

-- car_contributions and car_expenses stay writable until F4

-- ============================================================
-- R7: Confidential profit must not leak to public tables
-- ============================================================

-- Soft-delete any existing 'confidential' rows in public.ledger_entries
-- so they never appear in car page or any public query.
update public.ledger_entries
  set deleted_at = now(), updated_at = now()
  where type = 'confidential' and deleted_at is null;

-- ============================================================
-- R1: Add is_owner() check to every security definer function
-- ============================================================

-- Helper: owner check that raises (used at top of every function)
-- _distribute_sale — internal helper, add is_owner() since it's security definer
create or replace function public._distribute_sale(
  p_car_id    uuid,
  p_sale_ref  text,
  p_sale_price numeric,
  p_sold_on   date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id       uuid;
  v_profit_pct       numeric(5,2);
  v_loss_pct         numeric(5,2);
  v_total_capital    numeric(14,2);
  v_company_capital  numeric(14,2);
  v_investor_capital numeric(14,2);
  v_result           numeric(14,2);
  v_investor_pool    numeric(14,2);
  v_share            numeric(14,2);
  v_absorbed         numeric(14,2) := 0;
  v_inv_payout_sum   numeric(14,2) := 0;
  v_company_payout   numeric(14,2);
  rec                record;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select id into strict v_company_id
    from parties where kind = 'company' and deleted_at is null;

  select profit_pct_company, loss_pct_company
    into v_profit_pct, v_loss_pct
    from cars where id = p_car_id;

  drop table if exists _sale_cap;
  create temp table _sale_cap as
    select p.id as pid,
      coalesce(
        (select sum(amount) from car_contributions
         where car_id = p_car_id and party_id = p.id and deleted_at is null), 0
      ) + coalesce(
        (select sum(amount) from car_expenses
         where car_id = p_car_id and paid_by_party_id = p.id and deleted_at is null), 0
      ) as cap
    from parties p
    where p.deleted_at is null;
  delete from _sale_cap where cap = 0;

  select coalesce(sum(cap), 0) into v_total_capital from _sale_cap;
  v_company_capital := coalesce((select cap from _sale_cap where pid = v_company_id), 0);
  v_investor_capital := v_total_capital - v_company_capital;
  v_result := p_sale_price - v_total_capital;

  if v_result >= 0 then
    v_investor_pool := v_result - round(v_result * v_profit_pct / 100, 2);

    for rec in select pid, cap from _sale_cap where pid <> v_company_id loop
      if v_investor_capital > 0 then
        v_share := round(v_investor_pool * rec.cap / v_investor_capital, 2);
      else
        v_share := 0;
      end if;

      insert into ledger_entries (party_id, car_id, type, amount, date, ref)
        values (rec.pid, p_car_id, 'capital_return', rec.cap, p_sold_on, p_sale_ref);
      if v_share > 0 then
        insert into ledger_entries (party_id, car_id, type, amount, date, ref)
          values (rec.pid, p_car_id, 'profit_share', v_share, p_sold_on, p_sale_ref);
      end if;
      v_inv_payout_sum := v_inv_payout_sum + rec.cap + v_share;
    end loop;

    v_company_payout := p_sale_price - v_inv_payout_sum;
    if v_company_capital > 0 then
      insert into ledger_entries (party_id, car_id, type, amount, date, ref)
        values (v_company_id, p_car_id, 'capital_return', v_company_capital, p_sold_on, p_sale_ref);
    end if;
    if v_company_payout - v_company_capital <> 0 then
      insert into ledger_entries (party_id, car_id, type, amount, date, ref)
        values (v_company_id, p_car_id, 'profit_share',
                v_company_payout - v_company_capital, p_sold_on, p_sale_ref);
    end if;

  else
    declare
      v_loss          numeric(14,2) := abs(v_result);
      v_inv_loss_pool numeric(14,2) := v_loss - round(v_loss * v_loss_pct / 100, 2);
      v_co_total_loss numeric(14,2);
      v_co_own_loss   numeric(14,2);
    begin
      for rec in select pid, cap from _sale_cap where pid <> v_company_id loop
        if v_investor_capital > 0 then
          v_share := round(v_inv_loss_pool * rec.cap / v_investor_capital, 2);
        else
          v_share := 0;
        end if;

        if v_share > rec.cap then
          v_absorbed := v_absorbed + (v_share - rec.cap);
          v_share := rec.cap;
        end if;

        insert into ledger_entries (party_id, car_id, type, amount, date, ref)
          values (rec.pid, p_car_id, 'capital_return', rec.cap, p_sold_on, p_sale_ref);
        if v_share > 0 then
          insert into ledger_entries (party_id, car_id, type, amount, date, ref)
            values (rec.pid, p_car_id, 'loss_share', -v_share, p_sold_on, p_sale_ref);
        end if;
        v_inv_payout_sum := v_inv_payout_sum + rec.cap - v_share;
      end loop;

      v_company_payout := p_sale_price - v_inv_payout_sum;
      v_co_total_loss  := v_company_capital - v_company_payout;
      v_co_own_loss    := v_co_total_loss - v_absorbed;

      if v_company_capital > 0 then
        insert into ledger_entries (party_id, car_id, type, amount, date, ref)
          values (v_company_id, p_car_id, 'capital_return', v_company_capital, p_sold_on, p_sale_ref);
      end if;
      if v_co_own_loss > 0 then
        insert into ledger_entries (party_id, car_id, type, amount, date, ref)
          values (v_company_id, p_car_id, 'loss_share', -v_co_own_loss, p_sold_on, p_sale_ref);
      end if;
      if v_absorbed > 0 then
        insert into ledger_entries (party_id, car_id, type, amount, date, ref)
          values (v_company_id, p_car_id, 'loss_absorbed', -v_absorbed, p_sold_on, p_sale_ref);
      end if;
    end;
  end if;

  drop table if exists _sale_cap;
end;
$$;

-- record_car_sale
create or replace function public.record_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_buyer      text default null,
  p_sold_on    date default current_date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_car     record;
  v_sale_id uuid := gen_random_uuid();
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_sale_price is null or p_sale_price <= 0 then
    raise exception 'sale_price must be positive';
  end if;

  select * into strict v_car from cars where id = p_car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'car already sold';
  end if;

  insert into car_sales (id, car_id, sale_price, sold_on, buyer, version)
    values (v_sale_id, p_car_id, p_sale_price, p_sold_on, p_buyer, 1);

  update cars set status = 'Sold', updated_at = now() where id = p_car_id;

  perform _distribute_sale(p_car_id, v_sale_id::text, p_sale_price, p_sold_on);

  return v_sale_id;
end;
$$;

-- recompute_car_sale
create or replace function public.recompute_car_sale(p_car_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale record;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into strict v_sale
    from car_sales where car_id = p_car_id and deleted_at is null;

  update ledger_entries
    set deleted_at = now(), updated_at = now()
    where car_id = p_car_id
      and ref = v_sale.id::text
      and deleted_at is null;

  update car_sales
    set version = version + 1, updated_at = now()
    where id = v_sale.id;

  perform _distribute_sale(p_car_id, v_sale.id::text, v_sale.sale_price, v_sale.sold_on);
end;
$$;

-- record_ps_sale
create or replace function public.record_ps_sale(
  p_car_id     uuid,
  p_final_price numeric
)
returns public.ps_cars
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.ps_cars;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_final_price is null or p_final_price <= 0 then
    raise exception 'final_price must be positive';
  end if;

  update public.ps_cars
  set
    status      = 'Sold',
    final_price = p_final_price,
    sold_on     = current_date,
    updated_at  = now()
  where id = p_car_id
    and deleted_at is null
    and status in ('Available', 'Reserved')
  returning * into result;

  if result is null then
    raise exception 'car not found or not in a sellable status';
  end if;

  return result;
end;
$$;

-- cancel_ps_sale
create or replace function public.cancel_ps_sale(
  p_car_id uuid
)
returns public.ps_cars
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.ps_cars;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  update public.ps_cars
  set
    status      = 'Available',
    final_price = null,
    sold_on     = null,
    updated_at  = now()
  where id = p_car_id
    and deleted_at is null
    and status = 'Sold'
  returning * into result;

  if result is null then
    raise exception 'car not found or not currently sold';
  end if;

  return result;
end;
$$;

-- R7: record_confidential_profit — stop writing to public.ledger_entries
create or replace function public.record_confidential_profit(
  p_amount  numeric,
  p_date    date,
  p_car_id  uuid default null,
  p_note    text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  insert into private.confidential_profits (id, car_id, amount, date, note)
    values (v_id, p_car_id, p_amount, p_date, p_note);

  return v_id;
end;
$$;

-- R7: list_confidential_profits — rewrite as plpgsql for is_owner() check
create or replace function public.list_confidential_profits()
returns table (
  id         uuid,
  car_id     uuid,
  amount     numeric,
  date       date,
  note       text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select cp.id, cp.car_id, cp.amount, cp.date, cp.note, cp.created_at
    from private.confidential_profits cp
    where cp.deleted_at is null
    order by cp.date desc;
end;
$$;

-- R7: remove_confidential_profit — stop touching public.ledger_entries
create or replace function public.remove_confidential_profit(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  update private.confidential_profits
    set deleted_at = now(), updated_at = now()
    where id = p_id and deleted_at is null;

  if not found then
    raise exception 'confidential profit not found';
  end if;
end;
$$;

-- approve_statement
create or replace function public.approve_statement(p_statement_id uuid)
returns public.statements
language plpgsql
security definer
set search_path = public
as $$
declare
  result statements;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  update statements
  set status = 'approved', approved_at = now(), updated_at = now()
  where id = p_statement_id and status = 'draft' and deleted_at is null
  returning * into result;

  if result is null then
    raise exception 'statement not found or already approved';
  end if;

  return result;
end;
$$;

-- record_payout
create or replace function public.record_payout(
  p_party_id uuid,
  p_amount   numeric,
  p_date     date default current_date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_party  record;
  v_balance numeric(14,2);
  v_id     uuid := gen_random_uuid();
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  select * into strict v_party from parties where id = p_party_id and deleted_at is null;
  if v_party.kind <> 'investor' then
    raise exception 'payouts are for investors only';
  end if;

  select coalesce(sum(amount), 0) into v_balance
    from ledger_entries where party_id = p_party_id and deleted_at is null;

  if p_amount > v_balance then
    raise exception 'payout exceeds investor balance (balance: %)', v_balance;
  end if;

  insert into ledger_entries (id, party_id, type, amount, date, ref)
    values (v_id, p_party_id, 'payout', -p_amount, p_date, 'manual_payout');

  return v_id;
end;
$$;

-- car_capital_summary — rewrite as plpgsql for is_owner() check
create or replace function public.car_capital_summary(p_car_id uuid)
returns table (
  party_id      uuid,
  party_name    text,
  party_kind    text,
  contributions numeric,
  expenses      numeric,
  total_capital numeric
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
      p.kind as party_kind,
      coalesce(c.total, 0) as contributions,
      coalesce(e.total, 0) as expenses,
      coalesce(c.total, 0) + coalesce(e.total, 0) as total_capital
    from parties p
    left join (
      select cc.party_id, sum(cc.amount) as total
      from car_contributions cc
      where cc.car_id = p_car_id and cc.deleted_at is null
      group by cc.party_id
    ) c on c.party_id = p.id
    left join (
      select ce.paid_by_party_id, sum(ce.amount) as total
      from car_expenses ce
      where ce.car_id = p_car_id and ce.deleted_at is null
      group by ce.paid_by_party_id
    ) e on e.paid_by_party_id = p.id
    where p.deleted_at is null
      and (c.total is not null or e.total is not null)
    order by p.kind, p.name;
end;
$$;

-- investor_balances — rewrite as plpgsql for is_owner() check
create or replace function public.investor_balances()
returns table (party_id uuid, party_name text, balance numeric)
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
    select p.id, p.name, coalesce(sum(le.amount), 0) as balance
    from parties p
    left join ledger_entries le on le.party_id = p.id and le.deleted_at is null
    where p.kind = 'investor' and p.deleted_at is null
    group by p.id, p.name
    order by p.name;
end;
$$;

-- dashboard_summary — rewrite as plpgsql for is_owner() check
create or replace function public.dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'cars_available',  (select count(*) from cars where status = 'Available' and deleted_at is null),
      'cars_reserved',   (select count(*) from cars where status = 'Reserved' and deleted_at is null),
      'cars_sold',       (select count(*) from cars where status = 'Sold' and deleted_at is null),
      'ps_available',    (select count(*) from ps_cars where status = 'Available' and deleted_at is null),
      'ps_sold',         (select count(*) from ps_cars where status = 'Sold' and deleted_at is null),
      'ps_income',       (select coalesce(sum(final_price - owner_price), 0) from ps_cars where status = 'Sold' and deleted_at is null),
      'commissions_total', (select coalesce(sum(amount), 0) from commissions where deleted_at is null),
      'expenses_unpaid', (select coalesce(sum(amount), 0) from office_expenses where paid = false and deleted_at is null),
      'expenses_paid',   (select coalesce(sum(amount), 0) from office_expenses where paid = true and deleted_at is null),
      'receivables',     (select coalesce(sum(amount), 0) from receivables_payables where direction = 'receivable' and settled = false and deleted_at is null),
      'payables',        (select coalesce(sum(amount), 0) from receivables_payables where direction = 'payable' and settled = false and deleted_at is null)
    )
  );
end;
$$;

-- R7: company_earnings_private — owner-only function for confidential page totals
create or replace function public.company_earnings_private()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'total_confidential', coalesce(sum(amount), 0),
      'count', count(*)
    )
    from private.confidential_profits
    where deleted_at is null
  );
end;
$$;

-- ============================================================
-- Revoke execute from public and anon on ALL functions in public schema;
-- then grant back only to authenticated for the RPCs the UI uses.
-- ============================================================

-- Revoke from all existing functions
revoke execute on all functions in schema public from public, anon;

-- Set default privileges so new functions start closed
alter default privileges in schema public
  revoke execute on functions from public;

-- Grant execute to authenticated for UI RPCs only
grant execute on function public.is_owner() to authenticated;
grant execute on function public.record_car_sale(uuid, numeric, text, date) to authenticated;
grant execute on function public.recompute_car_sale(uuid) to authenticated;
grant execute on function public.record_ps_sale(uuid, numeric) to authenticated;
grant execute on function public.cancel_ps_sale(uuid) to authenticated;
grant execute on function public.record_confidential_profit(numeric, date, uuid, text) to authenticated;
grant execute on function public.list_confidential_profits() to authenticated;
grant execute on function public.remove_confidential_profit(uuid) to authenticated;
grant execute on function public.approve_statement(uuid) to authenticated;
grant execute on function public.record_payout(uuid, numeric, date) to authenticated;
grant execute on function public.car_capital_summary(uuid) to authenticated;
grant execute on function public.investor_balances() to authenticated;
grant execute on function public.dashboard_summary() to authenticated;
grant execute on function public.company_earnings_private() to authenticated;

-- No grant for _distribute_sale (internal helper)
-- No grant for audit_trigger_fn or audit_log_immutable (triggers only)
-- But triggers need execute to fire — grant to the roles that trigger them
grant execute on function public.audit_trigger_fn() to authenticated;
grant execute on function public.audit_log_immutable() to authenticated;

-- Grant is_owner() to anon so RLS policies using it return empty results
-- instead of permission errors (is_owner() always returns false for anon)
grant execute on function public.is_owner() to anon;
