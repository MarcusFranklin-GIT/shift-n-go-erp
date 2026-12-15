-- Owner decisions on top of 20261225000000_fix_edit_car_sale.sql:
-- a break-even edit keeps its shares for the next edit; only an ended period can be approved.

create or replace function public.edit_car_sale(
  p_car_id     uuid,
  p_sale_price numeric,
  p_sold_on    date,
  p_buyer      text,
  p_shares     jsonb default '[]'::jsonb,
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
    end loop;
  end if;

  -- also on break-even (all zero), so the next edit opens with these shares
  insert into car_sale_shares (sale_id, party_id, amount, version)
    select v_sale.id, (x->>'party_id')::uuid, (x->>'share')::numeric, v_new_version
      from jsonb_array_elements(v_preview->'parties') as x;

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

-- approve_statement: as in 20261219000000_statements_v2.sql, plus the period-ended check
create or replace function public.approve_statement(p_statement_id uuid)
returns public.statements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stmt     statements;
  v_opening  numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into v_stmt
    from statements
    where id = p_statement_id and status = 'draft' and deleted_at is null
    for update;

  if v_stmt is null then
    raise exception 'statement not found or already approved';
  end if;

  -- an approved period is frozen, so it must not include days still to come
  if v_stmt.period_to > public.today_ist() then
    raise exception 'This statement period ends on %. Approve it on or after that date.',
      to_char(v_stmt.period_to, 'DD Mon YYYY');
  end if;

  -- Opening total capital: sum of all ledger entries before period_from
  select coalesce(sum(le.amount), 0) into v_opening
    from ledger_entries le
    where le.party_id = v_stmt.party_id
      and le.deleted_at is null
      and le.date < v_stmt.period_from;

  -- Copy ledger entries for the period into statement_lines
  insert into statement_lines (statement_id, date, type, car_id, description, amount)
    select p_statement_id, le.date, le.type, le.car_id,
           coalesce(c.reg_no, le.ref),
           le.amount
      from ledger_entries le
      left join cars c on c.id = le.car_id
      where le.party_id = v_stmt.party_id
        and le.deleted_at is null
        and le.date >= v_stmt.period_from
        and le.date <= v_stmt.period_to
      order by le.date, le.created_at;

  -- Compute closing = opening + sum of period entries
  update statements
    set status = 'approved',
        approved_at = now(),
        updated_at = now(),
        opening_total_capital = v_opening,
        closing_total_capital = v_opening + coalesce(
          (select sum(sl.amount) from statement_lines sl where sl.statement_id = p_statement_id),
          0
        )
    where id = p_statement_id
    returning * into v_stmt;

  return v_stmt;
end;
$$;
