-- Fix: record_car_sale and edit_car_sale used share_rec.x but
-- jsonb_array_elements returns column named 'value', not the table alias.
-- Change 'select *' to 'select x' so the record field is named 'x'.

-- ============================================================
-- record_car_sale: fix jsonb iteration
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

  v_preview := public.preview_car_sale(p_car_id, p_sale_price, p_shares);
  v_errors := v_preview->'errors';
  if jsonb_array_length(v_errors) > 0 then
    raise exception '%', v_errors->>0;
  end if;

  v_cost := (v_preview->>'cost')::numeric;
  v_result := (v_preview->>'result')::numeric;
  v_abs_result := abs(v_result);

  perform id from parties
    where id in (select (x->>'party_id')::uuid from jsonb_array_elements(v_preview->'parties') x)
    order by id
    for update;

  perform set_config('app.in_sale_fn', 'true', true);

  insert into car_sales (id, car_id, sale_price, sold_on, buyer, version)
    values (v_sale_id, p_car_id, p_sale_price, p_sold_on, p_buyer, 1);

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

-- ============================================================
-- edit_car_sale: fix jsonb iteration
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
    updated_at = now()
  where id = v_sale.id;

  update cars set status = 'Sold', updated_at = now() where id = p_car_id;
end;
$$;

-- ============================================================
-- Fix: investor_report — ce.party_id → ce.paid_by_party_id
-- ============================================================
create or replace function public.investor_report(
  p_party_id    uuid,
  p_period_from date,
  p_period_to   date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_name          text;
  v_opening       numeric(14,2);
  v_deposited     numeric(14,2);
  v_withdrawn     numeric(14,2);
  v_profit        numeric(14,2);
  v_loss          numeric(14,2);
  v_closing       numeric(14,2);
  v_in_cars       numeric(14,2);
  v_free          numeric(14,2);
  v_car_results   jsonb;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select p.name into strict v_name
    from parties p where p.id = p_party_id and p.deleted_at is null and p.kind = 'investor';

  select coalesce(sum(le.amount), 0) into v_opening
    from ledger_entries le
    where le.party_id = p_party_id and le.deleted_at is null
      and le.date < p_period_from;

  select
    coalesce(sum(case when le.type in ('deposit', 'capital_in') then le.amount else 0 end), 0),
    coalesce(sum(case when le.type in ('withdrawal', 'payout') then le.amount else 0 end), 0),
    coalesce(sum(case when le.type = 'profit_share' then le.amount else 0 end), 0),
    coalesce(sum(case when le.type in ('loss_share', 'loss_absorbed') then le.amount else 0 end), 0)
    into v_deposited, v_withdrawn, v_profit, v_loss
    from ledger_entries le
    where le.party_id = p_party_id and le.deleted_at is null
      and le.date >= p_period_from and le.date <= p_period_to;

  v_closing := v_opening + v_deposited + v_withdrawn + v_profit + v_loss;

  select coalesce(sum(sub.amt), 0) into v_in_cars
    from (
      select cc.amount as amt
        from car_contributions cc
        join cars c on c.id = cc.car_id
        where cc.party_id = p_party_id
          and cc.deleted_at is null and c.deleted_at is null
          and not exists (
            select 1 from car_sales cs
              where cs.car_id = c.id and cs.deleted_at is null
                and cs.sold_on <= p_period_to
          )
      union all
      select ce.amount as amt
        from car_expenses ce
        join cars c on c.id = ce.car_id
        where ce.paid_by_party_id = p_party_id
          and ce.deleted_at is null and c.deleted_at is null
          and not exists (
            select 1 from car_sales cs
              where cs.car_id = c.id and cs.deleted_at is null
                and cs.sold_on <= p_period_to
          )
    ) sub;

  v_free := v_closing - v_in_cars;

  select coalesce(jsonb_agg(row_to_json(cr)), '[]'::jsonb)
    into v_car_results
    from (
      select c.reg_no, c.make, c.model,
             le.type, sum(le.amount) as amount
        from ledger_entries le
        join cars c on c.id = le.car_id
        where le.party_id = p_party_id and le.deleted_at is null
          and le.date >= p_period_from and le.date <= p_period_to
          and le.type in ('profit_share', 'loss_share', 'loss_absorbed')
        group by c.reg_no, c.make, c.model, le.type
        order by c.reg_no
    ) cr;

  return jsonb_build_object(
    'party_name', v_name,
    'period_from', p_period_from,
    'period_to', p_period_to,
    'opening_total_capital', v_opening,
    'deposited', v_deposited,
    'withdrawn', abs(v_withdrawn),
    'profit', v_profit,
    'loss', abs(v_loss),
    'closing_total_capital', v_closing,
    'in_cars', v_in_cars,
    'free_balance', v_free,
    'car_results', v_car_results
  );
end;
$$;

-- ============================================================
-- Fix: dashboard_summary and company_items_summary need is_owner()
-- ============================================================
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

  return jsonb_build_object(
    'cars_available',  (select count(*) from cars where status = 'Available' and deleted_at is null),
    'cars_reserved',   (select count(*) from cars where status = 'Reserved' and deleted_at is null),
    'cars_sold',       (select count(*) from cars where status = 'Sold' and deleted_at is null),
    'money_in_stock',  (select coalesce(sum(cc.amount), 0)
                        from car_contributions cc
                        join cars c on c.id = cc.car_id
                        where c.status in ('Available', 'Reserved') and c.deleted_at is null and cc.deleted_at is null)
                       +
                       (select coalesce(sum(ce.amount), 0)
                        from car_expenses ce
                        join cars c on c.id = ce.car_id
                        where c.status in ('Available', 'Reserved') and c.deleted_at is null and ce.deleted_at is null),
    'sold_this_month', (select count(*)
                        from car_sales cs
                        where cs.deleted_at is null
                          and cs.sold_on >= date_trunc('month', current_date)::date),
    'ps_available',    (select count(*) from ps_cars where status = 'Available' and deleted_at is null),
    'ps_sold',         (select count(*) from ps_cars where status = 'Sold' and deleted_at is null),
    'ps_income',       (select coalesce(sum(final_price - owner_price), 0) from ps_cars where status = 'Sold' and deleted_at is null),
    'commissions_total', (select coalesce(sum(amount), 0) from commissions where deleted_at is null),
    'expenses_unpaid', (select coalesce(sum(amount), 0) from office_expenses where paid = false and deleted_at is null),
    'expenses_paid',   (select coalesce(sum(amount), 0) from office_expenses where paid = true and deleted_at is null),
    'receivables',     (select coalesce(sum(amount), 0) from receivables_payables where direction = 'receivable' and settled = false and deleted_at is null),
    'payables',        (select coalesce(sum(amount), 0) from receivables_payables where direction = 'payable' and settled = false and deleted_at is null),
    'due_expenses',    (select coalesce(jsonb_agg(jsonb_build_object(
                          'id', oe.id,
                          'name', oe.name,
                          'amount', oe.amount,
                          'due_on', oe.due_on
                        )), '[]'::jsonb)
                        from office_expenses oe
                        where oe.paid = false and oe.deleted_at is null
                          and oe.due_on <= current_date + interval '7 days'
                        )
  );
end;
$$;

create or replace function public.company_items_summary()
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

  return jsonb_build_object(
    'commissions_total',
      (select coalesce(sum(amount), 0) from commissions where deleted_at is null),
    'ps_income',
      (select coalesce(sum(final_price - owner_price), 0)
       from ps_cars where status = 'Sold' and deleted_at is null),
    'receivables_open',
      (select coalesce(sum(amount), 0)
       from receivables_payables where direction = 'receivable' and settled = false and deleted_at is null),
    'payables_open',
      (select coalesce(sum(amount), 0)
       from receivables_payables where direction = 'payable' and settled = false and deleted_at is null),
    'expenses_unpaid',
      (select coalesce(sum(amount), 0)
       from office_expenses where paid = false and deleted_at is null),
    'expenses_paid',
      (select coalesce(sum(amount), 0)
       from office_expenses where paid = true and deleted_at is null)
  );
end;
$$;

-- ============================================================
-- Re-apply anon lockdown: functions created after F1 may still
-- have default PUBLIC execute.  Blanket revoke then re-grant.
-- ============================================================
revoke execute on all functions in schema public from public, anon;

-- is_owner needs both authenticated and anon (RLS policies call it)
grant execute on function public.is_owner() to authenticated, anon;

-- Trigger helpers need authenticated to fire
grant execute on function public.audit_trigger_fn() to authenticated;
grant execute on function public.audit_log_immutable() to authenticated;

-- All UI-facing RPCs: authenticated only
grant execute on function public.create_investor(text, text, text, numeric, date) to authenticated;
grant execute on function public.record_investor_deposit(uuid, numeric, date, text) to authenticated;
grant execute on function public.record_investor_withdrawal(uuid, numeric, date, text) to authenticated;
grant execute on function public.investor_position(uuid) to authenticated;
grant execute on function public.investor_positions() to authenticated;
grant execute on function public.investors_with_free_balance() to authenticated;
grant execute on function public.create_car(jsonb, jsonb) to authenticated;
grant execute on function public.add_car_expense(uuid, uuid, text, numeric, date, text) to authenticated;
grant execute on function public.add_car_contribution(uuid, uuid, numeric, date) to authenticated;
grant execute on function public.remove_car_contribution(uuid) to authenticated;
grant execute on function public.update_car_contribution(uuid, numeric) to authenticated;
grant execute on function public.remove_car_expense(uuid) to authenticated;
grant execute on function public.update_car_expense(uuid, numeric, text, text) to authenticated;
grant execute on function public.car_capital_summary(uuid) to authenticated;
grant execute on function public.preview_car_sale(uuid, numeric, jsonb) to authenticated;
grant execute on function public.record_car_sale(uuid, numeric, date, text, jsonb) to authenticated;
grant execute on function public.edit_car_sale(uuid, numeric, date, text, jsonb) to authenticated;
grant execute on function public.record_ps_sale(uuid, numeric) to authenticated;
grant execute on function public.cancel_ps_sale(uuid) to authenticated;
grant execute on function public.record_confidential_profit(numeric, date, uuid, text) to authenticated;
grant execute on function public.list_confidential_profits() to authenticated;
grant execute on function public.remove_confidential_profit(uuid) to authenticated;
grant execute on function public.create_statement(uuid, date, date) to authenticated;
grant execute on function public.approve_statement(uuid) to authenticated;
grant execute on function public.investor_report(uuid, date, date) to authenticated;
grant execute on function public.record_payout(uuid, numeric, date) to authenticated;
grant execute on function public.investor_balances() to authenticated;
grant execute on function public.dashboard_summary() to authenticated;
grant execute on function public.company_items_summary() to authenticated;
grant execute on function public.company_earnings_private() to authenticated;
grant execute on function public.generate_due_office_expenses() to authenticated;
