-- Editing a car sale (docs/plans/bug-edit-car-sale.md): entry date, no future dates,
-- only changed shares post, edit checks leave out the sale being edited.

create function public.today_ist(p_at timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$
  select (p_at at time zone 'Asia/Kolkata')::date
$$;

-- date of the latest edit's ledger and capital rows; null = sold_on
alter table public.car_sales add column entry_date date;

-- parties whose new signed share differs from the net of their rows for the active sale
create function public._sale_changed_parties(p_car_id uuid, p_sale_price numeric, p_shares jsonb)
returns table (party_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  with result as (
    select (p_sale_price - coalesce(sum(total_capital), 0))::numeric(14,2) as r
    from public.car_capital_summary(p_car_id)
  ),
  new_shares as (
    select x.party_id, sum(coalesce(x.amount, 0)::numeric(14,2)) * sign(result.r) as amount
    from jsonb_to_recordset(coalesce(p_shares, '[]'::jsonb)) as x(party_id uuid, amount numeric)
    cross join result
    group by x.party_id, result.r
  ),
  -- a company-only car needs no typed shares
  auto_share as (
    select p.id as party_id, result.r as amount
    from parties p cross join result join cars c on c.id = p_car_id
    where p.kind = 'company' and p.deleted_at is null and c.kind = 'company_owned'
      and jsonb_array_length(coalesce(p_shares, '[]'::jsonb)) = 0
  ),
  old_shares as (
    select le.party_id, sum(le.amount) as amount
    from ledger_entries le
    join car_sales s on s.car_id = le.car_id and le.ref = s.id::text and s.deleted_at is null
    where le.car_id = p_car_id and le.deleted_at is null
    group by le.party_id
  )
  select coalesce(n.party_id, o.party_id)
  from (select * from new_shares union all select * from auto_share) n
  full join old_shares o on o.party_id = n.party_id
  where coalesce(n.amount, 0) <> coalesce(o.amount, 0)
$$;

-- the entry date the edit dialog prefills
create function public.edit_sale_entry_date(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_shares     jsonb
)
returns date
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_sold_on > public.today_ist() or exists (
    select 1
    from public._sale_changed_parties(p_car_id, p_sale_price, p_shares) c
    join parties p on p.id = c.party_id and p.kind = 'investor'
    join statements s on s.party_id = c.party_id
    where s.status = 'approved' and s.deleted_at is null and s.period_to >= p_sold_on
  ) then
    return public.today_ist();
  end if;
  return p_sold_on;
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
  v_sale_ref     text;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into strict v_car from cars where id = p_car_id and deleted_at is null;
  select id into strict v_company_id from parties where kind = 'company' and deleted_at is null;

  -- on a sold car, the sale being edited does not count
  select id::text into v_sale_ref from car_sales where car_id = p_car_id and deleted_at is null;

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
          where le.party_id = share_rec.party_id and le.deleted_at is null
            and (v_sale_ref is null or le.ref is distinct from v_sale_ref);

        -- Current in_cars
        select coalesce(sum(sub.amt), 0) into v_cur_in_cars from (
          select cc.amount as amt from car_contributions cc join cars c on c.id = cc.car_id
            where cc.party_id = share_rec.party_id and cc.deleted_at is null
              and c.status <> 'Sold' and c.deleted_at is null and c.id <> p_car_id
          union all
          select ce.amount as amt from car_expenses ce join cars c on c.id = ce.car_id
            where ce.paid_by_party_id = share_rec.party_id and ce.deleted_at is null
              and c.status <> 'Sold' and c.deleted_at is null and c.id <> p_car_id
        ) sub;

        if v_result >= 0 then
          v_new_tc := v_cur_tc + v_share_amount;
        else
          v_new_tc := v_cur_tc - v_share_amount;
        end if;
        v_new_free := v_new_tc - v_cur_in_cars;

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

  if p_sold_on > public.today_ist() then
    raise exception 'Sale date cannot be in the future.';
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

drop function public.edit_car_sale(uuid, numeric, date, text, jsonb, numeric, numeric);
create or replace function public.edit_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_buyer      text,
  p_shares     jsonb,
  p_return_cash numeric default null,
  p_return_bank numeric default null,
  p_entry_date date default null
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
  v_entry      date;
  v_changed    uuid[];
  v_block      record;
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

  if p_sold_on > public.today_ist() then
    raise exception 'Sale date cannot be in the future.';
  end if;

  v_entry := coalesce(p_entry_date, public.edit_sale_entry_date(p_car_id, p_sale_price, p_sold_on, p_shares));
  if v_entry > public.today_ist() then
    raise exception 'Entry date cannot be in the future.';
  end if;

  perform set_config('app.in_sale_fn', 'true', true);
  v_preview := public.preview_car_sale(p_car_id, p_sale_price, p_shares);
  v_errors := v_preview->'errors';
  if jsonb_array_length(v_errors) > 0 then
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

  select coalesce(array_agg(c.party_id), '{}') into v_changed
    from public._sale_changed_parties(p_car_id, p_sale_price, p_shares) c;

  perform id from parties where id = any(v_changed) order by id for update;

  -- an affected investor's entries must be dated after their latest approved statement
  select p.name, s.period_from, s.period_to into v_block
    from statements s
    join parties p on p.id = s.party_id and p.kind = 'investor'
    where s.party_id = any(v_changed) and s.status = 'approved' and s.deleted_at is null
      and s.period_to >= v_entry
    order by (v_entry between s.period_from and s.period_to) desc, s.period_to desc, p.name
    limit 1;
  if found then
    raise exception '%', format(
      case when v_entry >= v_block.period_from
        then 'Entry date %s is inside %s''s approved statement (%s to %s). Pick another date.'
        else 'Entry date %s is before %s''s approved statement (%s to %s). Pick a later date.'
      end,
      to_char(v_entry, 'DD Mon YYYY'), v_block.name,
      to_char(v_block.period_from, 'DD Mon YYYY'), to_char(v_block.period_to, 'DD Mon YYYY'));
  end if;

  -- reverse the current net of each changed party
  for rec in
    select party_id, type, sum(amount) as amount from ledger_entries
    where car_id = p_car_id and ref = v_sale.id::text and deleted_at is null
      and party_id = any(v_changed)
    group by party_id, type
    having sum(amount) <> 0
  loop
    insert into ledger_entries (party_id, car_id, type, amount, date, ref)
      values (rec.party_id, p_car_id, rec.type, -rec.amount, v_entry, v_sale.id::text);
  end loop;

  if v_abs_result > 0 then
    v_entry_type := case when v_result >= 0 then 'profit_share' else 'loss_share' end;

    for share_rec in select x from jsonb_array_elements(v_preview->'parties') as x
    loop
      if (share_rec.x->>'share')::numeric > 0
         and (share_rec.x->>'party_id')::uuid = any(v_changed)
      then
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
            v_entry,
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
    entry_date = v_entry,
    return_cash = v_return - v_return_bank,
    return_bank = v_return_bank,
    updated_at = now()
  where id = v_sale.id;
end;
$$;

create or replace function public._capital_sync_car_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale    public.car_sales;
  v_desired numeric(14,2) := 0;
  v_bank    numeric(14,2) := 0;
  v_car     text;
begin
  select * into v_sale from car_sales where id = new.id;
  if not found then
    return null;
  end if;

  if v_sale.deleted_at is null then
    select
      coalesce((select sum(cc.amount) from car_contributions cc
                  join parties p on p.id = cc.party_id and p.kind = 'company'
                  where cc.car_id = v_sale.car_id and cc.deleted_at is null), 0)
      + coalesce((select sum(ce.amount) from car_expenses ce
                  join parties p on p.id = ce.paid_by_party_id and p.kind = 'company'
                  where ce.car_id = v_sale.car_id and ce.deleted_at is null), 0)
      + coalesce((select sum(le.amount) from ledger_entries le
                  join parties p on p.id = le.party_id and p.kind = 'company'
                  where le.ref = v_sale.id::text and le.deleted_at is null), 0)
      into v_desired;

    if coalesce(v_sale.return_bank, 0) > abs(v_desired) then
      raise exception 'Sale return changed: edit the sale and set cash and bank again.';
    end if;
    v_bank := sign(v_desired) * coalesce(v_sale.return_bank, 0);
  end if;

  select concat_ws(' ', reg_no, make, model) into v_car from cars where id = v_sale.car_id;
  perform public._capital_post('car_sales', v_sale.id, v_desired, 'car_sale_return', coalesce(v_sale.entry_date, v_sale.sold_on),
    coalesce(v_car, 'Car') || ' sold'
      || coalesce(' to ' || nullif(trim(v_sale.buyer), ''), '')
      || ' (sale v' || v_sale.version || ')',
    '/cars/' || v_sale.car_id, v_sale.buyer, v_bank);
  return null;
end;
$$;

revoke execute on function public._sale_changed_parties(uuid, numeric, jsonb) from public, anon, authenticated;
revoke execute on function
  public.today_ist(timestamptz),
  public.edit_sale_entry_date(uuid, numeric, date, jsonb),
  public.edit_car_sale(uuid, numeric, date, text, jsonb, numeric, numeric, date)
  from public, anon;
grant execute on function
  public.today_ist(timestamptz),
  public.edit_sale_entry_date(uuid, numeric, date, jsonb),
  public.edit_car_sale(uuid, numeric, date, text, jsonb, numeric, numeric, date)
  to authenticated;
