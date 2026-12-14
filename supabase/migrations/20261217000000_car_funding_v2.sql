-- F4: Car funding v2 — create_car with funding, free-balance checks,
-- contribution/expense RPCs, sold-car triggers, select-only tables.

-- ============================================================
-- Drop profit/loss % columns (rule 3.2: no more % on the form)
-- ============================================================
alter table public.cars drop column if exists profit_pct_company;
alter table public.cars drop column if exists loss_pct_company;

-- ============================================================
-- Lock car_contributions and car_expenses to select-only
-- (money writes only via SQL functions, golden rule 4)
-- ============================================================
drop policy if exists "owner_only" on public.car_contributions;
create policy "owner_select_only" on public.car_contributions
  for select using (public.is_owner());
revoke insert, update, delete on public.car_contributions from anon, authenticated;

drop policy if exists "owner_only" on public.car_expenses;
create policy "owner_select_only" on public.car_expenses
  for select using (public.is_owner());
revoke insert, update, delete on public.car_expenses from anon, authenticated;

-- ============================================================
-- Trigger: block sold-car changes on contributions
-- ============================================================
create or replace function public._block_if_car_sold_contrib()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_car_id uuid;
  v_status text;
begin
  v_car_id := coalesce(NEW.car_id, OLD.car_id);
  select status into v_status from cars where id = v_car_id;
  if v_status = 'Sold' then
    raise exception 'cannot modify contributions on a sold car';
  end if;
  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$$;

create trigger block_sold_car_contrib
  before insert or update or delete on public.car_contributions
  for each row
  execute function public._block_if_car_sold_contrib();

-- ============================================================
-- Trigger: block sold-car changes on expenses
-- ============================================================
create or replace function public._block_if_car_sold_expense()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_car_id uuid;
  v_status text;
begin
  v_car_id := coalesce(NEW.car_id, OLD.car_id);
  select status into v_status from cars where id = v_car_id;
  if v_status = 'Sold' then
    raise exception 'cannot modify expenses on a sold car';
  end if;
  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$$;

create trigger block_sold_car_expense
  before insert or update or delete on public.car_expenses
  for each row
  execute function public._block_if_car_sold_expense();

-- ============================================================
-- Trigger: block changing purchase_price or Sold status on cars
-- Sale functions set app.in_sale_fn = 'true' to bypass.
-- ============================================================
create or replace function public._protect_car_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('app.in_sale_fn', true) = 'true' then
    return NEW;
  end if;

  if OLD.purchase_price is distinct from NEW.purchase_price then
    raise exception 'purchase_price cannot be changed after creation';
  end if;

  if (OLD.status = 'Sold' and NEW.status <> 'Sold')
     or (OLD.status <> 'Sold' and NEW.status = 'Sold') then
    raise exception 'sold status can only be changed by sale functions';
  end if;

  return NEW;
end;
$$;

create trigger protect_car_fields
  before update on public.cars
  for each row
  execute function public._protect_car_fields();

-- ============================================================
-- Helper: compute free balance for a single investor (internal)
-- ============================================================
create or replace function public._investor_free_balance(p_party_id uuid)
returns numeric(14,2)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total_capital numeric(14,2);
  v_in_cars       numeric(14,2);
begin
  select coalesce(sum(le.amount), 0) into v_total_capital
    from ledger_entries le
    where le.party_id = p_party_id and le.deleted_at is null;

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

  return v_total_capital - v_in_cars;
end;
$$;

-- ============================================================
-- create_car(p_car jsonb, p_funding jsonb)
-- p_car: {reg_no, make, model, year, purchase_price, listed_price, purchased_on}
-- p_funding: [{party_id, amount}]
-- Funding must sum to purchase_price.
-- Each investor amount <= free balance (party rows locked).
-- Kind derived: company only = company_owned, else investor_funded.
-- ============================================================
create or replace function public.create_car(
  p_car     jsonb,
  p_funding jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_car_id        uuid := gen_random_uuid();
  v_purchase_price numeric(14,2);
  v_funding_total  numeric(14,2) := 0;
  v_company_id     uuid;
  v_has_investor   boolean := false;
  v_kind           text;
  rec              record;
  v_party          record;
  v_free           numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  v_purchase_price := (p_car->>'purchase_price')::numeric(14,2);
  if v_purchase_price is null or v_purchase_price <= 0 then
    raise exception 'purchase_price must be positive';
  end if;

  select id into strict v_company_id
    from parties where kind = 'company' and deleted_at is null;

  -- Validate and lock each funded party
  for rec in select * from jsonb_to_recordset(p_funding)
    as x(party_id uuid, amount numeric(14,2))
  loop
    if rec.amount is null or rec.amount <= 0 then
      raise exception 'each funding amount must be positive';
    end if;

    select * into strict v_party
      from parties where id = rec.party_id and deleted_at is null
      for update;

    if v_party.kind = 'investor' then
      v_has_investor := true;
      v_free := public._investor_free_balance(rec.party_id);
      if rec.amount > v_free then
        raise exception '% has only ₹% free', v_party.name, v_free;
      end if;
    end if;

    v_funding_total := v_funding_total + rec.amount;
  end loop;

  if v_funding_total <> v_purchase_price then
    raise exception 'funding (₹%) must equal purchase price (₹%)',
      v_funding_total, v_purchase_price;
  end if;

  v_kind := case when v_has_investor then 'investor_funded' else 'company_owned' end;

  insert into cars (id, kind, reg_no, make, model, year, purchase_price, listed_price, purchased_on)
    values (
      v_car_id,
      v_kind,
      p_car->>'reg_no',
      p_car->>'make',
      p_car->>'model',
      (p_car->>'year')::int,
      v_purchase_price,
      (p_car->>'listed_price')::numeric(14,2),
      coalesce((p_car->>'purchased_on')::date, current_date)
    );

  for rec in select * from jsonb_to_recordset(p_funding)
    as x(party_id uuid, amount numeric(14,2))
  loop
    insert into car_contributions (car_id, party_id, amount, date)
      values (v_car_id, rec.party_id, rec.amount,
              coalesce((p_car->>'purchased_on')::date, current_date));
  end loop;

  return v_car_id;
end;
$$;

-- ============================================================
-- add_car_contribution
-- ============================================================
create or replace function public.add_car_contribution(
  p_car_id   uuid,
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
  v_id    uuid := gen_random_uuid();
  v_car   record;
  v_party record;
  v_free  numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  select * into strict v_car
    from cars where id = p_car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'cannot add contribution to a sold car';
  end if;

  select * into strict v_party
    from parties where id = p_party_id and deleted_at is null
    for update;

  if v_party.kind = 'investor' then
    v_free := public._investor_free_balance(p_party_id);
    if p_amount > v_free then
      raise exception '% has only ₹% free', v_party.name, v_free;
    end if;
  end if;

  insert into car_contributions (id, car_id, party_id, amount, date)
    values (v_id, p_car_id, p_party_id, p_amount, p_date);

  -- Update kind if an investor was added to a company-only car
  if v_party.kind = 'investor' and v_car.kind = 'company_owned' then
    update cars set kind = 'investor_funded', updated_at = now()
      where id = p_car_id;
  end if;

  return v_id;
end;
$$;

-- ============================================================
-- update_car_contribution
-- ============================================================
create or replace function public.update_car_contribution(
  p_contribution_id uuid,
  p_amount          numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contrib record;
  v_car     record;
  v_party   record;
  v_diff    numeric(14,2);
  v_free    numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  select * into strict v_contrib
    from car_contributions where id = p_contribution_id and deleted_at is null;

  select * into strict v_car
    from cars where id = v_contrib.car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'cannot modify contribution on a sold car';
  end if;

  select * into strict v_party
    from parties where id = v_contrib.party_id and deleted_at is null
    for update;

  if v_party.kind = 'investor' then
    v_diff := p_amount - v_contrib.amount;
    if v_diff > 0 then
      v_free := public._investor_free_balance(v_contrib.party_id);
      if v_diff > v_free then
        raise exception '% has only ₹% free', v_party.name, v_free;
      end if;
    end if;
  end if;

  update car_contributions
    set amount = p_amount, updated_at = now()
    where id = p_contribution_id;
end;
$$;

-- ============================================================
-- remove_car_contribution
-- ============================================================
create or replace function public.remove_car_contribution(p_contribution_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contrib record;
  v_car     record;
  v_has_investor boolean;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into strict v_contrib
    from car_contributions where id = p_contribution_id and deleted_at is null;

  select * into strict v_car
    from cars where id = v_contrib.car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'cannot remove contribution from a sold car';
  end if;

  update car_contributions
    set deleted_at = now(), updated_at = now()
    where id = p_contribution_id;

  -- Recheck kind: if no more investor contributions, switch to company_owned
  select exists(
    select 1 from car_contributions cc
      join parties p on p.id = cc.party_id
      where cc.car_id = v_contrib.car_id
        and cc.deleted_at is null
        and cc.id <> p_contribution_id
        and p.kind = 'investor'
  ) into v_has_investor;

  -- Also check expenses paid by investors
  if not v_has_investor then
    select exists(
      select 1 from car_expenses ce
        join parties p on p.id = ce.paid_by_party_id
        where ce.car_id = v_contrib.car_id
          and ce.deleted_at is null
          and p.kind = 'investor'
    ) into v_has_investor;
  end if;

  if not v_has_investor and v_car.kind = 'investor_funded' then
    update cars set kind = 'company_owned', updated_at = now()
      where id = v_contrib.car_id;
  end if;
end;
$$;

-- ============================================================
-- add_car_expense
-- ============================================================
create or replace function public.add_car_expense(
  p_car_id         uuid,
  p_paid_by_party_id uuid,
  p_category       text,
  p_amount         numeric,
  p_date           date default current_date,
  p_note           text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id    uuid := gen_random_uuid();
  v_car   record;
  v_party record;
  v_free  numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  if p_category is null or trim(p_category) = '' then
    raise exception 'category is required';
  end if;

  select * into strict v_car
    from cars where id = p_car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'cannot add expense to a sold car';
  end if;

  select * into strict v_party
    from parties where id = p_paid_by_party_id and deleted_at is null
    for update;

  if v_party.kind = 'investor' then
    v_free := public._investor_free_balance(p_paid_by_party_id);
    if p_amount > v_free then
      raise exception '% has only ₹% free', v_party.name, v_free;
    end if;
  end if;

  insert into car_expenses (id, car_id, paid_by_party_id, category, amount, date, note)
    values (v_id, p_car_id, p_paid_by_party_id, trim(p_category), p_amount, p_date, p_note);

  -- Update kind if investor expense added to company-only car
  if v_party.kind = 'investor' and v_car.kind = 'company_owned' then
    update cars set kind = 'investor_funded', updated_at = now()
      where id = p_car_id;
  end if;

  return v_id;
end;
$$;

-- ============================================================
-- update_car_expense
-- ============================================================
create or replace function public.update_car_expense(
  p_expense_id uuid,
  p_amount     numeric,
  p_category   text default null,
  p_note       text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense record;
  v_car     record;
  v_party   record;
  v_diff    numeric(14,2);
  v_free    numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  select * into strict v_expense
    from car_expenses where id = p_expense_id and deleted_at is null;

  select * into strict v_car
    from cars where id = v_expense.car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'cannot modify expense on a sold car';
  end if;

  select * into strict v_party
    from parties where id = v_expense.paid_by_party_id and deleted_at is null
    for update;

  if v_party.kind = 'investor' then
    v_diff := p_amount - v_expense.amount;
    if v_diff > 0 then
      v_free := public._investor_free_balance(v_expense.paid_by_party_id);
      if v_diff > v_free then
        raise exception '% has only ₹% free', v_party.name, v_free;
      end if;
    end if;
  end if;

  update car_expenses set
    amount   = p_amount,
    category = coalesce(p_category, v_expense.category),
    note     = p_note,
    updated_at = now()
  where id = p_expense_id;
end;
$$;

-- ============================================================
-- remove_car_expense
-- ============================================================
create or replace function public.remove_car_expense(p_expense_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense record;
  v_car     record;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into strict v_expense
    from car_expenses where id = p_expense_id and deleted_at is null;

  select * into strict v_car
    from cars where id = v_expense.car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'cannot remove expense from a sold car';
  end if;

  update car_expenses
    set deleted_at = now(), updated_at = now()
    where id = p_expense_id;
end;
$$;

-- ============================================================
-- Grants
-- ============================================================
grant execute on function public.create_car(jsonb, jsonb) to authenticated;
grant execute on function public.add_car_contribution(uuid, uuid, numeric, date) to authenticated;
grant execute on function public.update_car_contribution(uuid, numeric) to authenticated;
grant execute on function public.remove_car_contribution(uuid) to authenticated;
grant execute on function public.add_car_expense(uuid, uuid, text, numeric, date, text) to authenticated;
grant execute on function public.update_car_expense(uuid, numeric, text, text) to authenticated;
grant execute on function public.remove_car_expense(uuid) to authenticated;
