-- F6: Frozen statements and investor reports.
-- R6: approved statements never change; monthly/yearly/all-time reports.

-- statement_lines: frozen copy of ledger entries at approve time
create table public.statement_lines (
  id            uuid primary key default gen_random_uuid(),
  statement_id  uuid           not null references public.statements(id),
  date          date           not null,
  type          text           not null,
  car_id        uuid,
  description   text,
  amount        numeric(14,2)  not null,
  created_at    timestamptz    not null default now()
);

alter table public.statement_lines enable row level security;

create policy "owner_select_only" on public.statement_lines
  for select
  using (public.is_owner());

revoke insert, update, delete on public.statement_lines from anon, authenticated;

-- Add opening/closing totals to statements
alter table public.statements
  add column if not exists opening_total_capital numeric(14,2),
  add column if not exists closing_total_capital numeric(14,2);

-- create_statement: needed because insert is revoked from authenticated
create or replace function public.create_statement(
  p_party_id    uuid,
  p_period_from date,
  p_period_to   date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_period_to < p_period_from then
    raise exception 'period_to must be >= period_from';
  end if;

  -- Verify investor exists
  perform 1 from parties where id = p_party_id and kind = 'investor' and deleted_at is null;
  if not found then
    raise exception 'investor not found';
  end if;

  insert into statements (party_id, period_from, period_to)
    values (p_party_id, p_period_from, p_period_to)
    returning id into v_id;

  return v_id;
end;
$$;

-- approve_statement: now freezes lines and totals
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

-- investor_report: returns a summary for a party over a date range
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

  -- Opening: sum of all entries before period_from
  select coalesce(sum(le.amount), 0) into v_opening
    from ledger_entries le
    where le.party_id = p_party_id and le.deleted_at is null
      and le.date < p_period_from;

  -- Period entries breakdown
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

  -- In cars at end of period: contributions + expenses on cars not sold by period_to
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
        where ce.party_id = p_party_id
          and ce.deleted_at is null and c.deleted_at is null
          and not exists (
            select 1 from car_sales cs
              where cs.car_id = c.id and cs.deleted_at is null
                and cs.sold_on <= p_period_to
          )
    ) sub;

  v_free := v_closing - v_in_cars;

  -- Per-car results in period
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

grant execute on function public.create_statement(uuid, date, date) to authenticated;
grant execute on function public.approve_statement(uuid) to authenticated;
grant execute on function public.investor_report(uuid, date, date) to authenticated;
