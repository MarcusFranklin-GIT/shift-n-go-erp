-- M5: Car sales, ledger entries, and profit engine.
-- record_car_sale() distributes capital + profit/loss in one transaction.
-- recompute_car_sale() reverses and re-posts when % changes.

create table public.car_sales (
  id         uuid primary key default gen_random_uuid(),
  car_id     uuid           not null references public.cars(id),
  sale_price numeric(14,2)  not null check (sale_price > 0),
  sold_on    date           not null,
  buyer      text,
  version    int            not null default 1,
  created_at timestamptz    not null default now(),
  updated_at timestamptz    not null default now(),
  deleted_at timestamptz
);

alter table public.car_sales enable row level security;

create policy "owner_only" on public.car_sales
  for all
  using (public.is_owner());

create trigger audit_car_sales
  after insert or update or delete on public.car_sales
  for each row
  execute function public.audit_trigger_fn();

-- Ledger: single source of truth for all money movements.
create table public.ledger_entries (
  id         uuid primary key default gen_random_uuid(),
  party_id   uuid           not null references public.parties(id),
  car_id     uuid           references public.cars(id),
  type       text           not null
             check (type in (
               'capital_in', 'capital_return', 'profit_share',
               'loss_share', 'loss_absorbed', 'payout', 'reinvest', 'confidential'
             )),
  amount     numeric(14,2)  not null,
  date       date           not null,
  ref        text,
  created_at timestamptz    not null default now(),
  updated_at timestamptz    not null default now(),
  deleted_at timestamptz
);

alter table public.ledger_entries enable row level security;

create policy "owner_only" on public.ledger_entries
  for all
  using (public.is_owner());

create trigger audit_ledger_entries
  after insert or update or delete on public.ledger_entries
  for each row
  execute function public.audit_trigger_fn();

-- ----------------------------------------------------------------
-- Internal: compute and post ledger entries for a sale.
-- Called by both record_car_sale and recompute_car_sale.
-- ----------------------------------------------------------------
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
  select id into strict v_company_id
    from parties where kind = 'company' and deleted_at is null;

  select profit_pct_company, loss_pct_company
    into v_profit_pct, v_loss_pct
    from cars where id = p_car_id;

  -- Capital per party (contributions + expenses paid)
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
    ----------------------------------------------------------------
    -- PROFIT
    ----------------------------------------------------------------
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

    -- Company gets whatever is left (absorbs rounding remainder)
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
    ----------------------------------------------------------------
    -- LOSS
    ----------------------------------------------------------------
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

        -- Cap investor loss at their capital (balance never negative)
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

      -- Company absorbs remainder + any capped excess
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

-- ----------------------------------------------------------------
-- Record a car sale (money write via SQL function, golden rule #4).
-- ----------------------------------------------------------------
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

-- ----------------------------------------------------------------
-- Recompute after profit/loss % edit (reverses + re-posts entries).
-- ----------------------------------------------------------------
create or replace function public.recompute_car_sale(p_car_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale record;
begin
  select * into strict v_sale
    from car_sales where car_id = p_car_id and deleted_at is null;

  -- Soft-delete existing entries (audit log captures this)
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
