-- Car and Park & Sell RPCs take a Cash + Bank split (docs/plans/capital-cash-bank.md).
-- Bodies are the newest previous ones plus the split.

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
    as x(party_id uuid, amount numeric(14,2), cash numeric(14,2), bank numeric(14,2))
  loop
    -- the capital_split trigger clears the split for investors
    insert into car_contributions (car_id, party_id, amount, date, cash_amount, bank_amount)
      values (v_car_id, rec.party_id, rec.amount,
              coalesce((p_car->>'purchased_on')::date, current_date), rec.cash, rec.bank);
  end loop;

  return v_car_id;
end;
$$;

drop function public.add_car_contribution(uuid, uuid, numeric, date);
create or replace function public.add_car_contribution(
  p_car_id   uuid,
  p_party_id uuid,
  p_amount   numeric,
  p_date     date default current_date,
  p_cash     numeric default null,
  p_bank     numeric default null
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

  perform 1 from cars where id = p_car_id for update;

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

  insert into car_contributions (id, car_id, party_id, amount, date, cash_amount, bank_amount)
    values (v_id, p_car_id, p_party_id, p_amount, p_date, p_cash, p_bank);

  -- Update kind if an investor was added to a company-only car
  if v_party.kind = 'investor' and v_car.kind = 'company_owned' then
    update cars set kind = 'investor_funded', updated_at = now()
      where id = p_car_id;
  end if;

  return v_id;
end;
$$;

drop function public.update_car_contribution(uuid, numeric);
create or replace function public.update_car_contribution(
  p_contribution_id uuid,
  p_amount          numeric,
  p_cash            numeric default null,
  p_bank            numeric default null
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

  perform 1 from cars where id = (select car_id from car_contributions where id = p_contribution_id) for update;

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

  -- a typed split is always checked; none keeps the stored one
  if v_party.kind = 'company' and (p_cash is not null or p_bank is not null) then
    perform public._capital_split(p_amount, p_cash, p_bank);
  end if;

  update car_contributions
    set amount = p_amount,
        cash_amount = case when p_cash is null and p_bank is null then cash_amount else p_cash end,
        bank_amount = case when p_cash is null and p_bank is null then bank_amount else p_bank end,
        updated_at = now()
    where id = p_contribution_id;
end;
$$;

drop function public.add_car_expense(uuid, uuid, text, numeric, date, text);
create or replace function public.add_car_expense(
  p_car_id         uuid,
  p_paid_by_party_id uuid,
  p_category       text,
  p_amount         numeric,
  p_date           date default current_date,
  p_note           text default null,
  p_cash           numeric default null,
  p_bank           numeric default null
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

  perform 1 from cars where id = p_car_id for update;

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

  insert into car_expenses (id, car_id, paid_by_party_id, category, amount, date, note, cash_amount, bank_amount)
    values (v_id, p_car_id, p_paid_by_party_id, trim(p_category), p_amount, p_date, p_note, p_cash, p_bank);

  -- Update kind if investor expense added to company-only car
  if v_party.kind = 'investor' and v_car.kind = 'company_owned' then
    update cars set kind = 'investor_funded', updated_at = now()
      where id = p_car_id;
  end if;

  return v_id;
end;
$$;

drop function public.update_car_expense(uuid, numeric, text, text);
create or replace function public.update_car_expense(
  p_expense_id uuid,
  p_amount     numeric,
  p_category   text default null,
  p_note       text default null,
  p_cash       numeric default null,
  p_bank       numeric default null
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

  perform 1 from cars where id = (select car_id from car_expenses where id = p_expense_id) for update;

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

  -- a typed split is always checked; none keeps the stored one
  if v_party.kind = 'company' and (p_cash is not null or p_bank is not null) then
    perform public._capital_split(p_amount, p_cash, p_bank);
  end if;

  update car_expenses set
    amount   = p_amount,
    cash_amount = case when p_cash is null and p_bank is null then cash_amount else p_cash end,
    bank_amount = case when p_cash is null and p_bank is null then bank_amount else p_bank end,
    category = coalesce(p_category, v_expense.category),
    note     = p_note,
    updated_at = now()
  where id = p_expense_id;
end;
$$;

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
  v_company_return numeric(14,2);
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

  -- what the company gets back (or pays, if negative): same formula as _capital_sync_car_sale
  select
    coalesce((select sum(cc.amount) from car_contributions cc
                where cc.car_id = p_car_id and cc.party_id = v_company_id and cc.deleted_at is null), 0)
    + coalesce((select sum(ce.amount) from car_expenses ce
                where ce.car_id = p_car_id and ce.paid_by_party_id = v_company_id and ce.deleted_at is null), 0)
    + coalesce((select sum((x->>'share')::numeric) from jsonb_array_elements(v_parties) x
                where (x->>'party_id')::uuid = v_company_id), 0)
      * case when v_result >= 0 then 1 else -1 end
    into v_company_return;

  return jsonb_build_object(
    'company_return', v_company_return,
    'cost', v_cost,
    'result', v_result,
    'parties', v_parties,
    'errors', v_errors,
    'warnings', v_warnings
  );
end;
$$;

drop function public.record_car_sale(uuid, numeric, date, text, jsonb);
create or replace function public.record_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_buyer      text,
  p_shares     jsonb default '[]'::jsonb,
  p_return_cash numeric default null,
  p_return_bank numeric default null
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
  v_return     numeric(14,2);
  v_return_bank numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform 1 from cars where id = p_car_id for update;

  if p_sale_price is null or p_sale_price <= 0 then
    raise exception 'sale_price must be positive';
  end if;

  select * into strict v_car from cars where id = p_car_id and deleted_at is null;
  if v_car.status = 'Sold' then
    raise exception 'car already sold';
  end if;

  select id into strict v_company_id from parties where kind = 'company' and deleted_at is null;

  v_preview := public.preview_car_sale(p_car_id, p_sale_price, p_shares);
  v_errors := v_preview->'errors';
  if jsonb_array_length(v_errors) > 0 then
    raise exception '%', v_errors->>0;
  end if;

  v_cost := (v_preview->>'cost')::numeric;
  v_result := (v_preview->>'result')::numeric;
  v_abs_result := abs(v_result);
  v_return := abs((v_preview->>'company_return')::numeric);
  v_return_bank := public._capital_split(v_return, p_return_cash, p_return_bank);

  perform id from parties
    where id in (select (x->>'party_id')::uuid from jsonb_array_elements(v_preview->'parties') x)
    order by id
    for update;

  perform set_config('app.in_sale_fn', 'true', true);

  insert into car_sales (id, car_id, sale_price, sold_on, buyer, version, return_cash, return_bank)
    values (v_sale_id, p_car_id, p_sale_price, p_sold_on, p_buyer, 1, v_return - v_return_bank, v_return_bank);

  update cars set status = 'Sold', updated_at = now() where id = p_car_id;

  if v_abs_result > 0 then
    v_entry_type := case when v_result >= 0 then 'profit_share' else 'loss_share' end;

    for share_rec in select x from jsonb_array_elements(v_preview->'parties') as x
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

      insert into car_sale_shares (sale_id, party_id, amount, version)
        values (v_sale_id, (share_rec.x->>'party_id')::uuid, (share_rec.x->>'share')::numeric, 1);
    end loop;
  end if;

  return v_sale_id;
end;
$$;

drop function public.edit_car_sale(uuid, numeric, date, text, jsonb);
create or replace function public.edit_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_buyer      text,
  p_shares     jsonb,
  p_return_cash numeric default null,
  p_return_bank numeric default null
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
  v_return     numeric(14,2);
  v_return_bank numeric(14,2);
  rec          record;
  share_rec    record;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform 1 from cars where id = p_car_id for update;

  if p_sale_price is null or p_sale_price <= 0 then
    raise exception 'sale_price must be positive';
  end if;

  select * into strict v_sale
    from car_sales where car_id = p_car_id and deleted_at is null;

  select id into strict v_company_id from parties where kind = 'company' and deleted_at is null;

  perform set_config('app.in_sale_fn', 'true', true);
  update cars set status = 'Available', updated_at = now() where id = p_car_id;

  v_preview := public.preview_car_sale(p_car_id, p_sale_price, p_shares);
  v_errors := v_preview->'errors';
  if jsonb_array_length(v_errors) > 0 then
    update cars set status = 'Sold', updated_at = now() where id = p_car_id;
    raise exception '%', v_errors->>0;
  end if;

  v_result := (v_preview->>'result')::numeric;
  v_abs_result := abs(v_result);
  v_new_version := v_sale.version + 1;

  -- no split given: keep the old one if the return is unchanged, else all cash if it was all cash
  v_return := abs((v_preview->>'company_return')::numeric);
  if p_return_cash is not null or p_return_bank is not null then
    v_return_bank := public._capital_split(v_return, p_return_cash, p_return_bank);
  elsif v_sale.return_cash + v_sale.return_bank = v_return then
    v_return_bank := v_sale.return_bank;
  elsif coalesce(v_sale.return_bank, 0) = 0 then
    v_return_bank := 0;
  else
    raise exception 'Sale return changed: edit the sale and set cash and bank again.';
  end if;

  perform id from parties
    where id in (
      select (x->>'party_id')::uuid from jsonb_array_elements(v_preview->'parties') x
      union
      select party_id from ledger_entries
        where car_id = p_car_id and ref = v_sale.id::text and deleted_at is null
    )
    order by id
    for update;

  for rec in
    select * from ledger_entries
    where car_id = p_car_id and ref = v_sale.id::text and deleted_at is null
  loop
    insert into ledger_entries (party_id, car_id, type, amount, date, ref)
      values (rec.party_id, p_car_id, rec.type, -rec.amount, rec.date, v_sale.id::text);
  end loop;

  if v_abs_result > 0 then
    v_entry_type := case when v_result >= 0 then 'profit_share' else 'loss_share' end;

    for share_rec in select x from jsonb_array_elements(v_preview->'parties') as x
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

  update car_sales set
    sale_price = p_sale_price,
    sold_on    = p_sold_on,
    buyer      = p_buyer,
    version    = v_new_version,
    return_cash = v_return - v_return_bank,
    return_bank = v_return_bank,
    updated_at = now()
  where id = v_sale.id;

  update cars set status = 'Sold', updated_at = now() where id = p_car_id;
end;
$$;

drop function public.record_ps_sale(uuid, numeric);
create or replace function public.record_ps_sale(
  p_car_id     uuid,
  p_final_price numeric,
  p_cash        numeric default null,
  p_bank        numeric default null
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
    cash_amount = p_cash,
    bank_amount = p_bank,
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

-- ============================================================
-- Grants
-- ============================================================
revoke execute on function
  public.add_car_contribution(uuid, uuid, numeric, date, numeric, numeric),
  public.update_car_contribution(uuid, numeric, numeric, numeric),
  public.add_car_expense(uuid, uuid, text, numeric, date, text, numeric, numeric),
  public.update_car_expense(uuid, numeric, text, text, numeric, numeric),
  public.record_car_sale(uuid, numeric, date, text, jsonb, numeric, numeric),
  public.edit_car_sale(uuid, numeric, date, text, jsonb, numeric, numeric),
  public.record_ps_sale(uuid, numeric, numeric, numeric)
from public, anon;

grant execute on function
  public.add_car_contribution(uuid, uuid, numeric, date, numeric, numeric),
  public.update_car_contribution(uuid, numeric, numeric, numeric),
  public.add_car_expense(uuid, uuid, text, numeric, date, text, numeric, numeric),
  public.update_car_expense(uuid, numeric, text, text, numeric, numeric),
  public.record_car_sale(uuid, numeric, date, text, jsonb, numeric, numeric),
  public.edit_car_sale(uuid, numeric, date, text, jsonb, numeric, numeric),
  public.record_ps_sale(uuid, numeric, numeric, numeric)
to authenticated;
