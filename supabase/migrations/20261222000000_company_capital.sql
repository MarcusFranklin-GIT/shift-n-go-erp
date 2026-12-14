-- Company capital: append-only log of company money (docs/plans/capital.md).
-- Total = sum of capital_entries + active private.confidential_profits.

-- ============================================================
-- Table
-- ============================================================
create table public.capital_entries (
  id                uuid primary key default gen_random_uuid(),
  seq               bigint generated always as identity unique,
  entry_date        date          not null,
  amount            numeric(14,2) not null check (amount <> 0),
  direction         text generated always as (case when amount > 0 then 'in' else 'out' end) stored,
  category          text          not null check (category in (
                      'deposit', 'withdrawal', 'car_purchase', 'car_expense', 'car_sale_return',
                      'commission', 'park_sell', 'receivable', 'payable', 'office_expense', 'reversal')),
  reason            text,
  counterparty      text,
  source_table      text check (source_table in (
                      'car_contributions', 'car_expenses', 'car_sales', 'commissions',
                      'ps_cars', 'receivables_payables', 'office_expenses')),
  source_id         uuid,
  source_label      text          not null,
  link_path         text,
  corrects_entry_id uuid references public.capital_entries(id),
  note              text,
  created_at        timestamptz   not null default now(),
  created_by        uuid          default auth.uid(),
  constraint capital_reason_by_category check (
    case category
      when 'deposit'    then reason is not null and reason in ('owner_funds', 'bank_loan', 'other')
      when 'withdrawal' then reason is not null and reason in ('salary', 'other')
      else reason is null
    end
  )
);

create index capital_entries_source_idx on public.capital_entries (source_table, source_id);
create index capital_entries_category_idx on public.capital_entries (category);
create index capital_entries_date_idx on public.capital_entries (entry_date);

alter table public.capital_entries enable row level security;

create policy "owner_select_only" on public.capital_entries
  for select using (public.is_owner());

revoke insert, update, delete, truncate on public.capital_entries from anon, authenticated;

create or replace function public._capital_entries_immutable()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'capital_entries rows are immutable';
end;
$$;

create trigger capital_entries_immutable
  before update or delete on public.capital_entries
  for each row execute function public._capital_entries_immutable();

create trigger audit_capital_entries
  after insert on public.capital_entries
  for each row execute function public.audit_trigger_fn();

-- ============================================================
-- Helpers (no grants)
-- ============================================================
create or replace function public._capital_total()
returns numeric(14,2)
language sql
security definer
set search_path = public, private
as $$
  select (
    coalesce((select sum(amount) from public.capital_entries), 0)
    + coalesce((select sum(amount) from private.confidential_profits where deleted_at is null), 0)
  )::numeric(14,2);
$$;

-- Indian grouping: ₹10,00,000 (paise only when not zero)
create or replace function public._capital_inr(p_amount numeric)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_abs   numeric(14,2) := abs(p_amount);
  v_int   text := trunc(v_abs)::text;
  v_paise text := split_part(v_abs::text, '.', 2);
begin
  if length(v_int) > 3 then
    v_int := regexp_replace(left(v_int, -3), '(\d)(?=(\d\d)+$)', '\1,', 'g') || ',' || right(v_int, 3);
  end if;
  return case when p_amount < 0 then '-' else '' end || '₹' || v_int
    || case when v_paise in ('', '00') then '' else '.' || v_paise end;
end;
$$;

-- Lock, then raise if a change of p_delta would take the total below 0.
create or replace function public._capital_check(p_delta numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total numeric(14,2);
begin
  perform pg_advisory_xact_lock(hashtext('company_capital'));
  if p_delta < 0 then
    v_total := public._capital_total();
    if v_total + p_delta < 0 then
      raise exception 'Not enough company capital: available %, this needs %.',
        public._capital_inr(v_total), public._capital_inr(-p_delta);
    end if;
  end if;
end;
$$;

-- Bring the logged net of one source row to p_desired: reversal + new row.
create or replace function public._capital_post(
  p_source_table text,
  p_source_id    uuid,
  p_desired      numeric,
  p_category     text,
  p_date         date,
  p_label        text,
  p_link         text,
  p_counterparty text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_desired numeric(14,2) := coalesce(p_desired, 0);
  v_current numeric(14,2);
  v_orig    public.capital_entries;
begin
  perform pg_advisory_xact_lock(hashtext('company_capital'));

  select coalesce(sum(amount), 0) into v_current
    from capital_entries where source_table = p_source_table and source_id = p_source_id;

  if v_desired = v_current then
    return;
  end if;

  perform public._capital_check(v_desired - v_current);

  if v_current <> 0 then
    select * into v_orig
      from capital_entries
      where source_table = p_source_table and source_id = p_source_id and category <> 'reversal'
      order by seq desc limit 1;

    insert into capital_entries (entry_date, amount, category, counterparty, source_table,
                                 source_id, source_label, link_path, corrects_entry_id)
      values (coalesce(p_date, current_date), -v_current, 'reversal', v_orig.counterparty,
              p_source_table, p_source_id, v_orig.source_label, v_orig.link_path, v_orig.id);
  end if;

  if v_desired <> 0 then
    insert into capital_entries (entry_date, amount, category, counterparty, source_table,
                                 source_id, source_label, link_path, corrects_entry_id)
      values (coalesce(p_date, current_date), v_desired, p_category, p_counterparty,
              p_source_table, p_source_id, p_label, p_link, v_orig.id);
  end if;
end;
$$;

-- ============================================================
-- Sync triggers. An update that leaves a row's company money unchanged
-- posts nothing, so rows older than this migration are not backfilled.
-- ============================================================
create or replace function public._capital_sync_contribution()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.car_contributions;
  v_old numeric(14,2) := 0;
  v_new numeric(14,2) := 0;
  v_car text;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null and exists (select 1 from parties where id = old.party_id and kind = 'company') then
      v_old := -old.amount;
    end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null and exists (select 1 from parties where id = new.party_id and kind = 'company') then
      v_new := -new.amount;
    end if;
  end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  select concat_ws(' ', reg_no, make, model) into v_car from cars where id = r.car_id;
  perform public._capital_post('car_contributions', r.id, v_new, 'car_purchase', r.date,
    coalesce(v_car, 'Car') || ': company funding', '/cars/' || r.car_id, null);
  return null;
end;
$$;

create or replace function public._capital_sync_car_expense()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.car_expenses;
  v_old numeric(14,2) := 0;
  v_new numeric(14,2) := 0;
  v_car text;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null and exists (select 1 from parties where id = old.paid_by_party_id and kind = 'company') then
      v_old := -old.amount;
    end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null and exists (select 1 from parties where id = new.paid_by_party_id and kind = 'company') then
      v_new := -new.amount;
    end if;
  end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  select concat_ws(' ', reg_no, make, model) into v_car from cars where id = r.car_id;
  perform public._capital_post('car_expenses', r.id, v_new, 'car_expense', r.date,
    coalesce(v_car, 'Car') || ': ' || r.category, '/cars/' || r.car_id, null);
  return null;
end;
$$;

-- Deferred: the sale's ledger rows are written after the car_sales row.
create or replace function public._capital_sync_car_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale    public.car_sales;
  v_desired numeric(14,2) := 0;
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
  end if;

  select concat_ws(' ', reg_no, make, model) into v_car from cars where id = v_sale.car_id;
  perform public._capital_post('car_sales', v_sale.id, v_desired, 'car_sale_return', v_sale.sold_on,
    coalesce(v_car, 'Car') || ' sold'
      || coalesce(' to ' || nullif(trim(v_sale.buyer), ''), '')
      || ' (sale v' || v_sale.version || ')',
    '/cars/' || v_sale.car_id, v_sale.buyer);
  return null;
end;
$$;

create or replace function public._capital_sync_commission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.commissions;
  v_old numeric(14,2) := 0;
  v_new numeric(14,2) := 0;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null then v_old := old.amount; end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null then v_new := new.amount; end if;
  end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  perform public._capital_post('commissions', r.id, v_new, 'commission', r.received_on,
    case r.kind when 'loan' then 'Loan commission' when 'car_deal_buyer' then 'Buyer commission'
                else 'Seller commission' end
      || coalesce(': ' || nullif(trim(r.description), ''), ''),
    '/commissions', null);
  return null;
end;
$$;

create or replace function public._capital_sync_ps_car()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.ps_cars;
  v_old numeric(14,2) := 0;
  v_new numeric(14,2) := 0;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null and old.status = 'Sold' then v_old := old.final_price - old.owner_price; end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null and new.status = 'Sold' then v_new := new.final_price - new.owner_price; end if;
  end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  perform public._capital_post('ps_cars', r.id, v_new, 'park_sell', r.sold_on,
    'Park & Sell: ' || r.owner_name || '''s car', '/park-sell', r.owner_name);
  return null;
end;
$$;

create or replace function public._capital_sync_rp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.receivables_payables;
  v_old numeric(14,2) := 0;
  v_new numeric(14,2) := 0;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null and old.settled then
      v_old := case old.direction when 'receivable' then old.amount else -old.amount end;
    end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null and new.settled then
      v_new := case new.direction when 'receivable' then new.amount else -new.amount end;
    end if;
  end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  perform public._capital_post('receivables_payables', r.id, v_new, r.direction, r.settled_on,
    case r.direction when 'receivable' then 'Received from ' else 'Paid to ' end || r.counterparty
      || coalesce(': ' || nullif(trim(r.description), ''), ''),
    '/receivables-payables', r.counterparty);
  return null;
end;
$$;

create or replace function public._capital_sync_office_expense()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r     public.office_expenses;
  v_old numeric(14,2) := 0;
  v_new numeric(14,2) := 0;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null and old.paid then v_old := -old.amount; end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null and new.paid then v_new := -new.amount; end if;
  end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  perform public._capital_post('office_expenses', r.id, v_new, 'office_expense', r.paid_on,
    r.name || ' (due ' || to_char(r.due_on, 'YYYY-MM-DD') || ')', '/expenses', null);
  return null;
end;
$$;

create trigger capital_sync
  after insert or update or delete on public.car_contributions
  for each row execute function public._capital_sync_contribution();

create trigger capital_sync
  after insert or update or delete on public.car_expenses
  for each row execute function public._capital_sync_car_expense();

create constraint trigger capital_sync
  after insert or update on public.car_sales
  deferrable initially deferred
  for each row execute function public._capital_sync_car_sale();

create trigger capital_sync
  after insert or update or delete on public.commissions
  for each row execute function public._capital_sync_commission();

create trigger capital_sync
  after insert or update or delete on public.ps_cars
  for each row execute function public._capital_sync_ps_car();

create trigger capital_sync
  after insert or update or delete on public.receivables_payables
  for each row execute function public._capital_sync_rp();

create trigger capital_sync
  after insert or update or delete on public.office_expenses
  for each row execute function public._capital_sync_office_expense();

-- ============================================================
-- Owner RPCs
-- ============================================================
create or replace function public.record_capital_deposit(
  p_amount        numeric,
  p_date          date,
  p_source        text,
  p_note          text,
  p_received_from text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric(14,2) := p_amount;
  v_id     uuid;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_date is null then
    raise exception 'date is required';
  end if;
  if p_source is null or p_source not in ('owner_funds', 'bank_loan', 'other') then
    raise exception 'source is required';
  end if;
  if p_source = 'other' and coalesce(trim(p_note), '') = '' then
    raise exception 'note is required';
  end if;

  perform public._capital_check(v_amount);

  insert into capital_entries (entry_date, amount, category, reason, counterparty, source_label, link_path, note)
    values (p_date, v_amount, 'deposit', p_source, nullif(trim(p_received_from), ''),
            'Deposit: ' || replace(p_source, '_', ' '), '/capital', nullif(trim(p_note), ''))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.record_capital_withdrawal(
  p_amount  numeric,
  p_date    date,
  p_reason  text,
  p_paid_to text,
  p_note    text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric(14,2) := p_amount;
  v_id     uuid;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_date is null then
    raise exception 'date is required';
  end if;
  if p_reason is null or p_reason not in ('salary', 'other') then
    raise exception 'reason is required';
  end if;
  if p_reason = 'salary' and coalesce(trim(p_paid_to), '') = '' then
    raise exception 'paid to is required for salary';
  end if;
  if p_reason = 'other' and coalesce(trim(p_note), '') = '' then
    raise exception 'note is required';
  end if;

  perform public._capital_check(-v_amount);

  insert into capital_entries (entry_date, amount, category, reason, counterparty, source_label, link_path, note)
    values (p_date, -v_amount, 'withdrawal', p_reason, nullif(trim(p_paid_to), ''),
            'Withdrawal: ' || p_reason, '/capital', nullif(trim(p_note), ''))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.reverse_capital_entry(p_entry_id uuid, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orig public.capital_entries;
  v_id   uuid;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('company_capital'));

  select * into v_orig from capital_entries where id = p_entry_id;
  if not found then
    raise exception 'capital entry not found';
  end if;
  if v_orig.category not in ('deposit', 'withdrawal') then
    raise exception 'only manual deposits and withdrawals can be reversed';
  end if;
  if exists (select 1 from capital_entries where corrects_entry_id = p_entry_id and category = 'reversal') then
    raise exception 'entry already reversed';
  end if;

  perform public._capital_check(-v_orig.amount);

  insert into capital_entries (entry_date, amount, category, counterparty, source_label, link_path,
                               corrects_entry_id, note)
    values (current_date, -v_orig.amount, 'reversal', v_orig.counterparty, v_orig.source_label,
            '/capital', v_orig.id, nullif(trim(p_note), ''))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.company_capital()
returns numeric(14,2)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return public._capital_total();
end;
$$;

create or replace function public.capital_log(
  p_categories text[] default null,
  p_from       date default null,
  p_to         date default null,
  p_limit      int default 25,
  p_offset     int default 0
)
returns table (
  id                uuid,
  seq               bigint,
  entry_date        date,
  created_at        timestamptz,
  direction         text,
  category          text,
  reason            text,
  amount            numeric,
  source_label      text,
  counterparty      text,
  link_path         text,
  note              text,
  corrects_entry_id uuid,
  corrects_label    text,
  is_reversed       boolean,
  balance_after     numeric,
  total_count       bigint
)
language plpgsql
stable
security definer
set search_path = public, private
as $$
#variable_conflict use_column
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    with whole as (
      select e.*, sum(e.amount) over (order by e.seq) as running
        from public.capital_entries e
    )
    select w.id, w.seq, w.entry_date, w.created_at, w.direction, w.category, w.reason, w.amount,
           w.source_label, w.counterparty, w.link_path, w.note, w.corrects_entry_id,
           o.source_label,
           exists (select 1 from public.capital_entries r
                    where r.corrects_entry_id = w.id and r.category = 'reversal'),
           w.running + coalesce((
             select sum(cp.amount) from private.confidential_profits cp
              where cp.created_at <= w.created_at
                and (cp.deleted_at is null or cp.deleted_at > w.created_at)), 0),
           count(*) over ()
      from whole w
      left join public.capital_entries o on o.id = w.corrects_entry_id
     where (p_categories is null or w.category = any (p_categories))
       and (p_from is null or w.entry_date >= p_from)
       and (p_to is null or w.entry_date <= p_to)
     order by w.seq desc
     limit p_limit offset p_offset;
end;
$$;

-- Removing a confidential profit may not take the total below 0.
create or replace function public.remove_confidential_profit(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_amount numeric(14,2);
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('company_capital'));

  select amount into v_amount
    from private.confidential_profits
    where id = p_id and deleted_at is null
    for update;

  if not found then
    raise exception 'confidential profit not found';
  end if;

  perform public._capital_check(-v_amount);

  update private.confidential_profits
    set deleted_at = now(), updated_at = now()
    where id = p_id;
end;
$$;

-- ============================================================
-- Race fix: funding, expense and sale writes lock the car row first, so the
-- sold check and the cost read cannot go stale. Lock order everywhere:
-- car row, then party rows, then the company_capital advisory lock.
-- Bodies are the previous ones plus the one lock line.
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

  update car_contributions
    set amount = p_amount, updated_at = now()
    where id = p_contribution_id;
end;
$$;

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

  perform 1 from cars where id = (select car_id from car_contributions where id = p_contribution_id) for update;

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

  update car_expenses set
    amount   = p_amount,
    category = coalesce(p_category, v_expense.category),
    note     = p_note,
    updated_at = now()
  where id = p_expense_id;
end;
$$;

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

  perform 1 from cars where id = (select car_id from car_expenses where id = p_expense_id) for update;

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
-- A source row's id is its link to capital_entries: it cannot change.
-- ============================================================
create or replace function public._capital_block_id_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'id cannot be changed';
  end if;
  return new;
end;
$$;

revoke execute on function public._capital_block_id_change() from public, anon, authenticated;

create trigger capital_block_id_change
  before update on public.commissions
  for each row execute function public._capital_block_id_change();

create trigger capital_block_id_change
  before update on public.ps_cars
  for each row execute function public._capital_block_id_change();

create trigger capital_block_id_change
  before update on public.receivables_payables
  for each row execute function public._capital_block_id_change();

create trigger capital_block_id_change
  before update on public.office_expenses
  for each row execute function public._capital_block_id_change();

-- ============================================================
-- Grants
-- ============================================================
revoke execute on function
  public._capital_entries_immutable(),
  public._capital_total(),
  public._capital_inr(numeric),
  public._capital_check(numeric),
  public._capital_post(text, uuid, numeric, text, date, text, text, text),
  public._capital_sync_contribution(),
  public._capital_sync_car_expense(),
  public._capital_sync_car_sale(),
  public._capital_sync_commission(),
  public._capital_sync_ps_car(),
  public._capital_sync_rp(),
  public._capital_sync_office_expense()
from public, anon, authenticated;

revoke execute on function
  public.record_capital_deposit(numeric, date, text, text, text),
  public.record_capital_withdrawal(numeric, date, text, text, text),
  public.reverse_capital_entry(uuid, text),
  public.company_capital(),
  public.capital_log(text[], date, date, int, int)
from public, anon;

grant execute on function
  public.record_capital_deposit(numeric, date, text, text, text),
  public.record_capital_withdrawal(numeric, date, text, text, text),
  public.reverse_capital_entry(uuid, text),
  public.company_capital(),
  public.capital_log(text[], date, date, int, int)
to authenticated;
