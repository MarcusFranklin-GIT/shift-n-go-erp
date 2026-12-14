-- F5: Sale engine v2 — manual profit/loss split, preview, safe edits.
-- Replaces the old %-based _distribute_sale with dealer-typed shares.

-- ============================================================
-- New table: car_sale_shares — records typed share per party per version
-- ============================================================
create table public.car_sale_shares (
  id         uuid primary key default gen_random_uuid(),
  sale_id    uuid           not null references public.car_sales(id),
  party_id   uuid           not null references public.parties(id),
  amount     numeric(14,2)  not null check (amount >= 0),
  version    int            not null,
  created_at timestamptz    not null default now()
);

alter table public.car_sale_shares enable row level security;

create policy "owner_select_only" on public.car_sale_shares
  for select using (public.is_owner());

revoke insert, update, delete on public.car_sale_shares from anon, authenticated;

-- ============================================================
-- Fix investor_position for reversal-safe accounting.
-- Change: use sum of amounts directly instead of abs per entry.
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
  v_name          text;
  v_deposited     numeric(14,2);
  v_withdrawn_raw numeric(14,2);
  v_profit_raw    numeric(14,2);
  v_loss_raw      numeric(14,2);
  v_total_capital numeric(14,2);
  v_in_cars       numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select p.name into strict v_name
    from parties p where p.id = p_party_id and p.deleted_at is null and p.kind = 'investor';

  select
    coalesce(sum(case when le.type in ('deposit', 'capital_in') then le.amount else 0 end), 0),
    coalesce(sum(case when le.type in ('withdrawal', 'payout') then le.amount else 0 end), 0),
    coalesce(sum(case when le.type = 'profit_share' then le.amount else 0 end), 0),
    coalesce(sum(case when le.type in ('loss_share', 'loss_absorbed') then le.amount else 0 end), 0)
    into v_deposited, v_withdrawn_raw, v_profit_raw, v_loss_raw
    from ledger_entries le
    where le.party_id = p_party_id and le.deleted_at is null;

  v_total_capital := v_deposited + v_withdrawn_raw + v_profit_raw + v_loss_raw;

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
    abs(v_withdrawn_raw),
    greatest(v_profit_raw, 0::numeric),
    abs(least(v_loss_raw, 0::numeric)),
    v_total_capital,
    v_in_cars,
    v_total_capital - v_in_cars,
    v_total_capital;
end;
$$;

-- ============================================================
-- Fix investor_positions (batch) for reversal-safe accounting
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
      abs(coalesce(ledger.withdrawn_raw, 0)) as withdrawn,
      greatest(coalesce(ledger.profit_raw, 0), 0::numeric) as profit,
      abs(least(coalesce(ledger.loss_raw, 0), 0::numeric)) as loss,
      coalesce(ledger.deposited, 0) + coalesce(ledger.withdrawn_raw, 0)
        + coalesce(ledger.profit_raw, 0) + coalesce(ledger.loss_raw, 0) as total_capital,
      coalesce(cars_amt.in_cars, 0) as in_cars,
      coalesce(ledger.deposited, 0) + coalesce(ledger.withdrawn_raw, 0)
        + coalesce(ledger.profit_raw, 0) + coalesce(ledger.loss_raw, 0)
        - coalesce(cars_amt.in_cars, 0) as free_balance,
      coalesce(ledger.deposited, 0) + coalesce(ledger.withdrawn_raw, 0)
        + coalesce(ledger.profit_raw, 0) + coalesce(ledger.loss_raw, 0) as net_value
    from parties p
    left join lateral (
      select
        sum(case when le.type in ('deposit', 'capital_in') then le.amount else 0 end) as deposited,
        sum(case when le.type in ('withdrawal', 'payout') then le.amount else 0 end) as withdrawn_raw,
        sum(case when le.type = 'profit_share' then le.amount else 0 end) as profit_raw,
        sum(case when le.type in ('loss_share', 'loss_absorbed') then le.amount else 0 end) as loss_raw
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
-- preview_car_sale: read-only preview of a sale with typed shares
-- Returns jsonb: { cost, result, parties[], errors[], warnings[] }
-- ============================================================
create or replace function public.preview_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_shares     jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_car          record;
  v_company_id   uuid;
  v_cost         numeric(14,2);
  v_result       numeric(14,2);
  v_abs_result   numeric(14,2);
  v_share_sum    numeric(14,2) := 0;
  v_parties      jsonb := '[]'::jsonb;
  v_errors       jsonb := '[]'::jsonb;
  v_warnings     jsonb := '[]'::jsonb;
  v_cap_map      jsonb := '{}'::jsonb;
  rec            record;
  share_rec      record;
  v_party_name   text;
  v_party_kind   text;
  v_share_amount numeric(14,2);
  v_cur_tc       numeric(14,2);
  v_cur_in_cars  numeric(14,2);
  v_new_tc       numeric(14,2);
  v_new_free     numeric(14,2);
  v_cap_in_car   numeric(14,2);
  v_found_party  boolean;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into strict v_car from cars where id = p_car_id and deleted_at is null;
  select id into strict v_company_id from parties where kind = 'company' and deleted_at is null;

  -- Build capital map: party_id → capital in this car
  for rec in
    select cs.party_id, cs.party_name, cs.party_kind, cs.total_capital as cap_in_car
    from public.car_capital_summary(p_car_id) cs
  loop
    v_cap_map := v_cap_map || jsonb_build_object(rec.party_id::text,
      jsonb_build_object('name', rec.party_name, 'kind', rec.party_kind, 'cap', rec.cap_in_car));
  end loop;

  v_cost := (select coalesce(sum((val->>'cap')::numeric), 0) from jsonb_each(v_cap_map) as x(key, val));
  v_result := p_sale_price - v_cost;
  v_abs_result := abs(v_result);

  -- For company-only car with no shares provided, auto-assign
  if v_car.kind = 'company_owned'
     and (p_shares is null or jsonb_array_length(p_shares) = 0)
  then
    if v_abs_result > 0 then
      p_shares := jsonb_build_array(
        jsonb_build_object('party_id', v_company_id, 'amount', v_abs_result)
      );
    else
      p_shares := '[]'::jsonb;
    end if;
  end if;

  -- Validate each share
  if v_abs_result > 0 then
    for share_rec in select * from jsonb_to_recordset(p_shares) as x(party_id uuid, amount numeric(14,2))
    loop
      v_share_amount := coalesce(share_rec.amount, 0);

      -- Check party has capital in car
      if not v_cap_map ? share_rec.party_id::text then
        v_errors := v_errors || to_jsonb(format('%s has no capital in this car',
          coalesce((select name from parties where id = share_rec.party_id), share_rec.party_id::text)));
        continue;
      end if;

      if v_share_amount < 0 then
        v_errors := v_errors || to_jsonb('share amounts cannot be negative');
      end if;

      if v_share_amount > v_abs_result then
        v_errors := v_errors || to_jsonb(format('cannot be more than the total %s ₹%s',
          case when v_result >= 0 then 'profit' else 'loss' end, v_abs_result));
      end if;

      v_share_sum := v_share_sum + v_share_amount;

      -- Compute projected position for investors
      v_party_name := (v_cap_map->share_rec.party_id::text->>'name');
      v_party_kind := (v_cap_map->share_rec.party_id::text->>'kind');
      v_cap_in_car := (v_cap_map->share_rec.party_id::text->>'cap')::numeric;

      if v_party_kind = 'investor' then
        -- Current total capital from ledger
        select coalesce(sum(le.amount), 0) into v_cur_tc
          from ledger_entries le
          where le.party_id = share_rec.party_id and le.deleted_at is null;

        -- Current in_cars
        select coalesce(sum(sub.amt), 0) into v_cur_in_cars from (
          select cc.amount as amt from car_contributions cc join cars c on c.id = cc.car_id
            where cc.party_id = share_rec.party_id and cc.deleted_at is null
              and c.status <> 'Sold' and c.deleted_at is null
          union all
          select ce.amount as amt from car_expenses ce join cars c on c.id = ce.car_id
            where ce.paid_by_party_id = share_rec.party_id and ce.deleted_at is null
              and c.status <> 'Sold' and c.deleted_at is null
        ) sub;

        if v_result >= 0 then
          v_new_tc := v_cur_tc + v_share_amount;
        else
          v_new_tc := v_cur_tc - v_share_amount;
        end if;
        v_new_free := v_new_tc - (v_cur_in_cars - v_cap_in_car);

        if v_new_tc < 0 then
          v_errors := v_errors || to_jsonb(format(
            '%s''s total capital would go below zero (−₹%s). The most %s can take is ₹%s. Give the rest to the company.',
            v_party_name, abs(v_new_tc), v_party_name, v_cur_tc));
        end if;

        if v_new_tc >= 0 and v_new_free < 0 then
          v_warnings := v_warnings || to_jsonb(format(
            '%s''s free balance will be −₹%s. %s can''t invest or withdraw until it is back above zero.',
            v_party_name, abs(v_new_free), v_party_name));
        end if;
      else
        v_new_tc := null;
        v_new_free := null;
      end if;

      v_parties := v_parties || jsonb_build_array(jsonb_build_object(
        'party_id', share_rec.party_id,
        'party_name', v_party_name,
        'party_kind', v_party_kind,
        'capital_in_car', v_cap_in_car,
        'share', v_share_amount,
        'new_total_capital', v_new_tc,
        'new_free_balance', v_new_free
      ));
    end loop;

    -- Check sum
    if v_share_sum <> v_abs_result then
      v_errors := v_errors || to_jsonb(format('shares sum to ₹%s but %s is ₹%s',
        v_share_sum,
        case when v_result >= 0 then 'profit' else 'loss' end,
        v_abs_result));
    end if;
  end if;

  return jsonb_build_object(
    'cost', v_cost,
    'result', v_result,
    'parties', v_parties,
    'errors', v_errors,
    'warnings', v_warnings
  );
end;
$$;

-- ============================================================
-- Drop old functions
-- ============================================================
drop function if exists public._distribute_sale(uuid, text, numeric, date);
drop function if exists public.recompute_car_sale(uuid);
drop function if exists public.record_car_sale(uuid, numeric, text, date);

-- ============================================================
-- record_car_sale v2: manual shares, no % columns
-- ============================================================
create or replace function public.record_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_buyer      text,
  p_shares     jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_car        record;
  v_sale_id    uuid := gen_random_uuid();
  v_company_id uuid;
  v_preview    jsonb;
  v_cost       numeric(14,2);
  v_result     numeric(14,2);
  v_abs_result numeric(14,2);
  v_errors     jsonb;
  share_rec    record;
  v_entry_type text;
  v_amount_sign numeric(14,2);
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

  select id into strict v_company_id from parties where kind = 'company' and deleted_at is null;

  -- Run preview for validation
  v_preview := public.preview_car_sale(p_car_id, p_sale_price, p_shares);
  v_errors := v_preview->'errors';
  if jsonb_array_length(v_errors) > 0 then
    raise exception '%', v_errors->>0;
  end if;

  v_cost := (v_preview->>'cost')::numeric;
  v_result := (v_preview->>'result')::numeric;
  v_abs_result := abs(v_result);

  -- Lock involved party rows
  perform id from parties
    where id in (select (x->>'party_id')::uuid from jsonb_array_elements(v_preview->'parties') x)
    order by id
    for update;

  -- Set sale function flag for trigger bypass
  perform set_config('app.in_sale_fn', 'true', true);

  -- Create the sale record
  insert into car_sales (id, car_id, sale_price, sold_on, buyer, version)
    values (v_sale_id, p_car_id, p_sale_price, p_sold_on, p_buyer, 1);

  -- Mark car as Sold
  update cars set status = 'Sold', updated_at = now() where id = p_car_id;

  -- Post ledger entries and save shares
  if v_abs_result > 0 then
    v_entry_type := case when v_result >= 0 then 'profit_share' else 'loss_share' end;

    for share_rec in select * from jsonb_array_elements(v_preview->'parties') as x
    loop
      if (share_rec.x->>'share')::numeric > 0 then
        if v_result >= 0 then
          v_amount_sign := (share_rec.x->>'share')::numeric;
        else
          v_amount_sign := -((share_rec.x->>'share')::numeric);
        end if;

        insert into ledger_entries (party_id, car_id, type, amount, date, ref)
          values (
            (share_rec.x->>'party_id')::uuid,
            p_car_id,
            v_entry_type,
            v_amount_sign,
            p_sold_on,
            v_sale_id::text
          );
      end if;

      -- Save share record
      insert into car_sale_shares (sale_id, party_id, amount, version)
        values (v_sale_id, (share_rec.x->>'party_id')::uuid, (share_rec.x->>'share')::numeric, 1);
    end loop;
  end if;

  return v_sale_id;
end;
$$;

-- ============================================================
-- edit_car_sale: reverse old entries, post new, bump version
-- ============================================================
create or replace function public.edit_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_buyer      text,
  p_shares     jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale       record;
  v_company_id uuid;
  v_preview    jsonb;
  v_errors     jsonb;
  v_result     numeric(14,2);
  v_abs_result numeric(14,2);
  v_entry_type text;
  v_amount_sign numeric(14,2);
  v_new_version int;
  rec          record;
  share_rec    record;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_sale_price is null or p_sale_price <= 0 then
    raise exception 'sale_price must be positive';
  end if;

  select * into strict v_sale
    from car_sales where car_id = p_car_id and deleted_at is null;

  select id into strict v_company_id from parties where kind = 'company' and deleted_at is null;

  -- Temporarily un-sell the car so preview can compute correctly
  perform set_config('app.in_sale_fn', 'true', true);
  update cars set status = 'Available', updated_at = now() where id = p_car_id;

  -- Run preview for validation with the new price/shares
  v_preview := public.preview_car_sale(p_car_id, p_sale_price, p_shares);
  v_errors := v_preview->'errors';
  if jsonb_array_length(v_errors) > 0 then
    -- Re-sell the car before raising
    update cars set status = 'Sold', updated_at = now() where id = p_car_id;
    raise exception '%', v_errors->>0;
  end if;

  v_result := (v_preview->>'result')::numeric;
  v_abs_result := abs(v_result);
  v_new_version := v_sale.version + 1;

  -- Lock involved party rows
  perform id from parties
    where id in (
      select (x->>'party_id')::uuid from jsonb_array_elements(v_preview->'parties') x
      union
      select party_id from ledger_entries
        where car_id = p_car_id and ref = v_sale.id::text and deleted_at is null
    )
    order by id
    for update;

  -- Post reversing entries for all current ledger rows (dated today)
  for rec in
    select * from ledger_entries
    where car_id = p_car_id and ref = v_sale.id::text and deleted_at is null
  loop
    insert into ledger_entries (party_id, car_id, type, amount, date, ref)
      values (rec.party_id, p_car_id, rec.type, -rec.amount, current_date, v_sale.id::text);
  end loop;

  -- Post new ledger entries
  if v_abs_result > 0 then
    v_entry_type := case when v_result >= 0 then 'profit_share' else 'loss_share' end;

    for share_rec in select * from jsonb_array_elements(v_preview->'parties') as x
    loop
      if (share_rec.x->>'share')::numeric > 0 then
        if v_result >= 0 then
          v_amount_sign := (share_rec.x->>'share')::numeric;
        else
          v_amount_sign := -((share_rec.x->>'share')::numeric);
        end if;

        insert into ledger_entries (party_id, car_id, type, amount, date, ref)
          values (
            (share_rec.x->>'party_id')::uuid,
            p_car_id,
            v_entry_type,
            v_amount_sign,
            p_sold_on,
            v_sale.id::text
          );
      end if;

      insert into car_sale_shares (sale_id, party_id, amount, version)
        values (v_sale.id, (share_rec.x->>'party_id')::uuid, (share_rec.x->>'share')::numeric, v_new_version);
    end loop;
  end if;

  -- Update sale record
  update car_sales set
    sale_price = p_sale_price,
    sold_on    = p_sold_on,
    buyer      = p_buyer,
    version    = v_new_version,
    updated_at = now()
  where id = v_sale.id;

  -- Re-mark as sold
  update cars set status = 'Sold', updated_at = now() where id = p_car_id;
end;
$$;

-- ============================================================
-- Grants
-- ============================================================
grant execute on function public.preview_car_sale(uuid, numeric, jsonb) to authenticated;
grant execute on function public.record_car_sale(uuid, numeric, date, text, jsonb) to authenticated;
grant execute on function public.edit_car_sale(uuid, numeric, date, text, jsonb) to authenticated;
