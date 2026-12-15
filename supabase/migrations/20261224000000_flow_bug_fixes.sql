-- Sale edit and payout bug fixes (worked examples W9, W11).
--   1. edit_car_sale dates reversing and new ledger rows the edit day (IST), and
--      reverses only the current version's rows. Keeps the car row lock from
--      20261222000000_company_capital.sql.
--   Based on the definitions in 20261223000001_capital_cash_bank_rpcs.sql.
--   2. preview_car_sale ignores the rows of the sale being edited.
--   3. Drop record_payout(): it bypassed the free-balance rule.
--      Use record_investor_withdrawal().
-- Signatures are unchanged, except edit_car_sale.p_shares now defaults to '[]'
-- (same as record_car_sale), for company-only cars. Grants are kept by replace.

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
  v_sale_id      uuid;
  v_company_return numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into strict v_car from cars where id = p_car_id and deleted_at is null;
  select id into strict v_company_id from parties where kind = 'company' and deleted_at is null;

  -- A car that already has a sale is being edited: ignore that sale's ledger rows.
  select s.id into v_sale_id from car_sales s where s.car_id = p_car_id and s.deleted_at is null;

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

  -- On an edit, a party left out of the shares takes 0 and is still checked,
  -- because removing the old share can push its capital below zero.
  if v_sale_id is not null then
    p_shares := coalesce(p_shares, '[]'::jsonb) || coalesce((
      select jsonb_agg(jsonb_build_object('party_id', m.key, 'amount', 0))
        from jsonb_each(v_cap_map) m
        where not exists (
          select 1 from jsonb_to_recordset(coalesce(p_shares, '[]'::jsonb)) as x(party_id uuid)
            where x.party_id = m.key::uuid
        )
    ), '[]'::jsonb);
  end if;

  -- Validate each share (an edit to break-even still has to be checked)
  if v_abs_result > 0 or v_sale_id is not null then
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
        -- Total capital from ledger, without the sale being edited
        select coalesce(sum(le.amount), 0) into v_cur_tc
          from ledger_entries le
          where le.party_id = share_rec.party_id and le.deleted_at is null
            and (v_sale_id is null or le.ref is distinct from v_sale_id::text);

        -- Money in other unsold cars (this car is free once it is sold)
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

        if v_new_tc < 0 and v_result >= 0 then
          v_errors := v_errors || to_jsonb(format(
            '%s''s total capital would go below zero (−₹%s). %s has already withdrawn money this change would take back.',
            v_party_name, abs(v_new_tc), v_party_name));
        elsif v_new_tc < 0 then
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

create or replace function public.edit_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_buyer      text,
  p_shares     jsonb default '[]'::jsonb,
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
  v_today      date := (now() at time zone 'Asia/Kolkata')::date;  -- the edit day (IST)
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

  perform id from parties
    where id in (
      select (x->>'party_id')::uuid from jsonb_array_elements(v_preview->'parties') x
      union
      select party_id from ledger_entries
        where car_id = p_car_id and ref = v_sale.id::text and deleted_at is null
    )
    order by id
    for update;

  -- Reverse only what is posted now (the current version): earlier versions already
  -- net to zero. Reversing and new rows are dated the edit day, so approved periods
  -- stay as they were and the adjustment shows in the next statement (W9).
  insert into ledger_entries (party_id, car_id, type, amount, date, ref)
    select le.party_id, p_car_id, le.type, -sum(le.amount), v_today, v_sale.id::text
      from ledger_entries le
      where le.car_id = p_car_id and le.ref = v_sale.id::text and le.deleted_at is null
      group by le.party_id, le.type
      having sum(le.amount) <> 0;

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
            v_today,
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
end;
$$;

drop function if exists public.record_payout(uuid, numeric, date);
