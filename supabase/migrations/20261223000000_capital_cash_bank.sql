-- Company capital split into Cash and Bank (docs/plans/capital-cash-bank.md).
-- cash + bank = company_capital() always. No backfill.

-- ============================================================
-- Columns
-- ============================================================
alter table public.capital_entries
  add column bank_amount numeric(14,2) not null default 0,
  add column cash_amount numeric(14,2) generated always as (amount - bank_amount) stored;

alter table public.capital_entries
  drop constraint capital_entries_amount_check,
  drop constraint capital_entries_category_check;

alter table public.capital_entries
  add constraint capital_entries_category_check check (category in (
    'deposit', 'withdrawal', 'car_purchase', 'car_expense', 'car_sale_return',
    'commission', 'park_sell', 'receivable', 'payable', 'office_expense', 'reversal', 'transfer')),
  add constraint capital_split_check check (
    (amount = 0 and bank_amount <> 0 and category in ('transfer', 'reversal'))
    or (amount > 0 and bank_amount between 0 and amount)
    or (amount < 0 and bank_amount between amount and 0));

alter table public.capital_entries
  alter column direction set expression as
    (case when amount > 0 then 'in' when amount < 0 then 'out' else 'transfer' end);

alter table private.confidential_profits
  add column account text not null default 'cash' check (account in ('cash', 'bank'));

-- Split columns on the source rows: magnitudes, both null when the company is not involved.
alter table public.car_contributions
  add column cash_amount numeric(14,2), add column bank_amount numeric(14,2),
  add check (cash_amount >= 0 and bank_amount >= 0),
  add check ((cash_amount is null) = (bank_amount is null));
alter table public.car_expenses
  add column cash_amount numeric(14,2), add column bank_amount numeric(14,2),
  add check (cash_amount >= 0 and bank_amount >= 0),
  add check ((cash_amount is null) = (bank_amount is null));
alter table public.commissions
  add column cash_amount numeric(14,2), add column bank_amount numeric(14,2),
  add check (cash_amount >= 0 and bank_amount >= 0),
  add check ((cash_amount is null) = (bank_amount is null));
alter table public.office_expenses
  add column cash_amount numeric(14,2), add column bank_amount numeric(14,2),
  add check (cash_amount >= 0 and bank_amount >= 0),
  add check ((cash_amount is null) = (bank_amount is null));
alter table public.receivables_payables
  add column cash_amount numeric(14,2), add column bank_amount numeric(14,2),
  add check (cash_amount >= 0 and bank_amount >= 0),
  add check ((cash_amount is null) = (bank_amount is null));
alter table public.ps_cars
  add column cash_amount numeric(14,2), add column bank_amount numeric(14,2),
  add check (cash_amount >= 0 and bank_amount >= 0),
  add check ((cash_amount is null) = (bank_amount is null));
alter table public.car_sales
  add column return_cash numeric(14,2), add column return_bank numeric(14,2),
  add check (return_cash >= 0 and return_bank >= 0),
  add check ((return_cash is null) = (return_bank is null));

-- ============================================================
-- Helpers (no grants)
-- ============================================================
-- Validate a typed split of p_amount and return the bank part. Both null = all cash.
create or replace function public._capital_split(p_amount numeric, p_cash numeric, p_bank numeric)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
declare
  v_cash numeric(14,2) := coalesce(p_cash, 0);
  v_bank numeric(14,2) := coalesce(p_bank, 0);
begin
  if p_cash is null and p_bank is null then
    return 0;
  end if;
  if v_cash < 0 or v_bank < 0 then
    raise exception 'Cash and bank cannot be negative.';
  end if;
  if v_cash + v_bank <> p_amount then
    raise exception 'Cash % + bank % must equal %.',
      public._capital_inr(v_cash), public._capital_inr(v_bank), public._capital_inr(p_amount);
  end if;
  return v_bank;
end;
$$;

create or replace function public._capital_bank_total()
returns numeric(14,2)
language sql
security definer
set search_path = public, private
as $$
  select (
    coalesce((select sum(bank_amount) from public.capital_entries), 0)
    + coalesce((select sum(amount) from private.confidential_profits
                 where deleted_at is null and account = 'bank'), 0)
  )::numeric(14,2);
$$;

drop function public._capital_check(numeric);
drop function public._capital_post(text, uuid, numeric, text, date, text, text, text);

-- Lock, then raise if the change would take the total, cash or bank below 0.
create function public._capital_check(p_delta numeric, p_bank_delta numeric default 0)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total      numeric(14,2);
  v_bank       numeric(14,2);
  v_cash_delta numeric(14,2) := p_delta - p_bank_delta;
begin
  perform pg_advisory_xact_lock(hashtext('company_capital'));
  v_total := public._capital_total();
  v_bank := public._capital_bank_total();

  if p_delta < 0 and v_total + p_delta < 0 then
    raise exception 'Not enough company capital: available %, this needs %.',
      public._capital_inr(v_total), public._capital_inr(-p_delta);
  end if;
  if v_cash_delta < 0 and v_total - v_bank + v_cash_delta < 0 then
    raise exception 'Not enough cash: available %, this needs %.',
      public._capital_inr(v_total - v_bank), public._capital_inr(-v_cash_delta);
  end if;
  if p_bank_delta < 0 and v_bank + p_bank_delta < 0 then
    raise exception 'Not enough in bank: available %, this needs %.',
      public._capital_inr(v_bank), public._capital_inr(-p_bank_delta);
  end if;
end;
$$;

-- Bring the logged net (total and bank) of one source row to the desired one: reversal + new row.
create function public._capital_post(
  p_source_table text,
  p_source_id    uuid,
  p_desired      numeric,
  p_category     text,
  p_date         date,
  p_label        text,
  p_link         text,
  p_counterparty text,
  p_desired_bank numeric default 0
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_desired      numeric(14,2) := coalesce(p_desired, 0);
  v_desired_bank numeric(14,2) := coalesce(p_desired_bank, 0);
  v_current      numeric(14,2);
  v_current_bank numeric(14,2);
  v_orig         public.capital_entries;
begin
  perform pg_advisory_xact_lock(hashtext('company_capital'));

  select coalesce(sum(amount), 0), coalesce(sum(bank_amount), 0)
    into v_current, v_current_bank
    from capital_entries where source_table = p_source_table and source_id = p_source_id;

  if v_desired = v_current and v_desired_bank = v_current_bank then
    return;
  end if;

  perform public._capital_check(v_desired - v_current, v_desired_bank - v_current_bank);

  if v_current <> 0 or v_current_bank <> 0 then
    select * into v_orig
      from capital_entries
      where source_table = p_source_table and source_id = p_source_id and category <> 'reversal'
      order by seq desc limit 1;

    insert into capital_entries (entry_date, amount, bank_amount, category, counterparty, source_table,
                                 source_id, source_label, link_path, corrects_entry_id)
      values (coalesce(p_date, current_date), -v_current, -v_current_bank, 'reversal', v_orig.counterparty,
              p_source_table, p_source_id, v_orig.source_label, v_orig.link_path, v_orig.id);
  end if;

  if v_desired <> 0 then
    insert into capital_entries (entry_date, amount, bank_amount, category, counterparty, source_table,
                                 source_id, source_label, link_path, corrects_entry_id)
      values (coalesce(p_date, current_date), v_desired, v_desired_bank, p_category, p_counterparty,
              p_source_table, p_source_id, p_label, p_link, v_orig.id);
  end if;
end;
$$;

-- ============================================================
-- Fill / validate the split on the source rows.
-- No split given = all cash. An all-cash split follows a changed amount.
-- ============================================================
create or replace function public._capital_fill_split()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount     numeric(14,2); -- company amount of the new row, null = not counted
  v_old_amount numeric(14,2);
  v_bank       numeric(14,2);
begin
  -- one IF branch per table: a branch may only name its own table's columns
  if tg_table_name = 'car_contributions' then
    if exists (select 1 from parties where id = new.party_id and kind = 'company') then
      v_amount := new.amount;
    end if;
    if tg_op = 'UPDATE' then v_old_amount := old.amount; end if;
  elsif tg_table_name = 'car_expenses' then
    if exists (select 1 from parties where id = new.paid_by_party_id and kind = 'company') then
      v_amount := new.amount;
    end if;
    if tg_op = 'UPDATE' then v_old_amount := old.amount; end if;
  elsif tg_table_name = 'commissions' then
    v_amount := new.amount;
    if tg_op = 'UPDATE' then v_old_amount := old.amount; end if;
  elsif tg_table_name = 'office_expenses' then
    if new.paid then v_amount := new.amount; end if;
    if tg_op = 'UPDATE' then
      if old.paid then v_old_amount := old.amount; end if;
    end if;
  elsif tg_table_name = 'receivables_payables' then
    if new.settled then v_amount := new.amount; end if;
    if tg_op = 'UPDATE' then
      if old.settled then v_old_amount := old.amount; end if;
    end if;
  elsif tg_table_name = 'ps_cars' then
    if new.status = 'Sold' then v_amount := abs(new.final_price - new.owner_price); end if;
    if tg_op = 'UPDATE' then
      if old.status = 'Sold' then v_old_amount := abs(old.final_price - old.owner_price); end if;
    end if;
  end if;

  if v_amount is null then
    new.cash_amount := null;
    new.bank_amount := null;
    return new;
  end if;

  if new.cash_amount is null and new.bank_amount is null then
    new.cash_amount := v_amount;
    new.bank_amount := 0;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if v_amount is distinct from v_old_amount
       and new.cash_amount is not distinct from old.cash_amount
       and new.bank_amount is not distinct from old.bank_amount
       and coalesce(old.bank_amount, 0) = 0
    then
      new.cash_amount := v_amount;
      new.bank_amount := 0;
      return new;
    end if;
  end if;

  v_bank := public._capital_split(v_amount, new.cash_amount, new.bank_amount);
  new.cash_amount := v_amount - v_bank;
  new.bank_amount := v_bank;
  return new;
end;
$$;

create trigger capital_split before insert or update on public.car_contributions
  for each row execute function public._capital_fill_split();
create trigger capital_split before insert or update on public.car_expenses
  for each row execute function public._capital_fill_split();
create trigger capital_split before insert or update on public.commissions
  for each row execute function public._capital_fill_split();
create trigger capital_split before insert or update on public.office_expenses
  for each row execute function public._capital_fill_split();
create trigger capital_split before insert or update on public.receivables_payables
  for each row execute function public._capital_fill_split();
create trigger capital_split before insert or update on public.ps_cars
  for each row execute function public._capital_fill_split();

-- ============================================================
-- Sync triggers: now also carry the signed bank part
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
  v_old_bank numeric(14,2) := 0;
  v_new_bank numeric(14,2) := 0;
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
  if tg_op <> 'INSERT' then
    v_old_bank := sign(v_old) * coalesce(old.bank_amount, 0);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bank := sign(v_new) * coalesce(new.bank_amount, 0);
  end if;
  if tg_op = 'UPDATE' and v_old = v_new and v_old_bank = v_new_bank then
    return null;
  end if;

  select concat_ws(' ', reg_no, make, model) into v_car from cars where id = r.car_id;
  perform public._capital_post('car_contributions', r.id, v_new, 'car_purchase', r.date,
    coalesce(v_car, 'Car') || ': company funding', '/cars/' || r.car_id, null, v_new_bank);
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
  v_old_bank numeric(14,2) := 0;
  v_new_bank numeric(14,2) := 0;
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
  if tg_op <> 'INSERT' then
    v_old_bank := sign(v_old) * coalesce(old.bank_amount, 0);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bank := sign(v_new) * coalesce(new.bank_amount, 0);
  end if;
  if tg_op = 'UPDATE' and v_old = v_new and v_old_bank = v_new_bank then
    return null;
  end if;

  select concat_ws(' ', reg_no, make, model) into v_car from cars where id = r.car_id;
  perform public._capital_post('car_expenses', r.id, v_new, 'car_expense', r.date,
    coalesce(v_car, 'Car') || ': ' || r.category, '/cars/' || r.car_id, null, v_new_bank);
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
  perform public._capital_post('car_sales', v_sale.id, v_desired, 'car_sale_return', v_sale.sold_on,
    coalesce(v_car, 'Car') || ' sold'
      || coalesce(' to ' || nullif(trim(v_sale.buyer), ''), '')
      || ' (sale v' || v_sale.version || ')',
    '/cars/' || v_sale.car_id, v_sale.buyer, v_bank);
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
  v_old_bank numeric(14,2) := 0;
  v_new_bank numeric(14,2) := 0;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null then v_old := old.amount; end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null then v_new := new.amount; end if;
  end if;
  if tg_op <> 'INSERT' then
    v_old_bank := sign(v_old) * coalesce(old.bank_amount, 0);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bank := sign(v_new) * coalesce(new.bank_amount, 0);
  end if;
  if tg_op = 'UPDATE' and v_old = v_new and v_old_bank = v_new_bank then
    return null;
  end if;

  perform public._capital_post('commissions', r.id, v_new, 'commission', r.received_on,
    case r.kind when 'loan' then 'Loan commission' when 'car_deal_buyer' then 'Buyer commission'
                else 'Seller commission' end
      || coalesce(': ' || nullif(trim(r.description), ''), ''),
    '/commissions', null, v_new_bank);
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
  v_old_bank numeric(14,2) := 0;
  v_new_bank numeric(14,2) := 0;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null and old.status = 'Sold' then v_old := old.final_price - old.owner_price; end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null and new.status = 'Sold' then v_new := new.final_price - new.owner_price; end if;
  end if;
  if tg_op <> 'INSERT' then
    v_old_bank := sign(v_old) * coalesce(old.bank_amount, 0);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bank := sign(v_new) * coalesce(new.bank_amount, 0);
  end if;
  if tg_op = 'UPDATE' and v_old = v_new and v_old_bank = v_new_bank then
    return null;
  end if;

  perform public._capital_post('ps_cars', r.id, v_new, 'park_sell', r.sold_on,
    'Park & Sell: ' || r.owner_name || '''s car', '/park-sell', r.owner_name, v_new_bank);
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
  v_old_bank numeric(14,2) := 0;
  v_new_bank numeric(14,2) := 0;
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
  if tg_op <> 'INSERT' then
    v_old_bank := sign(v_old) * coalesce(old.bank_amount, 0);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bank := sign(v_new) * coalesce(new.bank_amount, 0);
  end if;
  if tg_op = 'UPDATE' and v_old = v_new and v_old_bank = v_new_bank then
    return null;
  end if;

  perform public._capital_post('receivables_payables', r.id, v_new, r.direction, r.settled_on,
    case r.direction when 'receivable' then 'Received from ' else 'Paid to ' end || r.counterparty
      || coalesce(': ' || nullif(trim(r.description), ''), ''),
    '/receivables-payables', r.counterparty, v_new_bank);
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
  v_old_bank numeric(14,2) := 0;
  v_new_bank numeric(14,2) := 0;
begin
  if tg_op <> 'INSERT' then
    r := old;
    if old.deleted_at is null and old.paid then v_old := -old.amount; end if;
  end if;
  if tg_op <> 'DELETE' then
    r := new;
    if new.deleted_at is null and new.paid then v_new := -new.amount; end if;
  end if;
  if tg_op <> 'INSERT' then
    v_old_bank := sign(v_old) * coalesce(old.bank_amount, 0);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bank := sign(v_new) * coalesce(new.bank_amount, 0);
  end if;
  if tg_op = 'UPDATE' and v_old = v_new and v_old_bank = v_new_bank then
    return null;
  end if;

  perform public._capital_post('office_expenses', r.id, v_new, 'office_expense', r.paid_on,
    r.name || ' (due ' || to_char(r.due_on, 'YYYY-MM-DD') || ')', '/expenses', null, v_new_bank);
  return null;
end;
$$;

-- ============================================================
-- Owner RPCs
-- ============================================================
drop function public.record_capital_deposit(numeric, date, text, text, text);
create function public.record_capital_deposit(
  p_amount        numeric,
  p_date          date,
  p_source        text,
  p_note          text,
  p_received_from text default null,
  p_cash          numeric default null,
  p_bank          numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric(14,2) := p_amount;
  v_bank   numeric(14,2);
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

  v_bank := public._capital_split(v_amount, p_cash, p_bank);
  perform public._capital_check(v_amount, v_bank);

  insert into capital_entries (entry_date, amount, bank_amount, category, reason, counterparty, source_label, link_path, note)
    values (p_date, v_amount, v_bank, 'deposit', p_source, nullif(trim(p_received_from), ''),
            'Deposit: ' || replace(p_source, '_', ' '), '/capital', nullif(trim(p_note), ''))
    returning id into v_id;
  return v_id;
end;
$$;

drop function public.record_capital_withdrawal(numeric, date, text, text, text);
create function public.record_capital_withdrawal(
  p_amount  numeric,
  p_date    date,
  p_reason  text,
  p_paid_to text,
  p_note    text,
  p_cash    numeric default null,
  p_bank    numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric(14,2) := p_amount;
  v_bank   numeric(14,2);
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

  v_bank := public._capital_split(v_amount, p_cash, p_bank);
  perform public._capital_check(-v_amount, -v_bank);

  insert into capital_entries (entry_date, amount, bank_amount, category, reason, counterparty, source_label, link_path, note)
    values (p_date, -v_amount, -v_bank, 'withdrawal', p_reason, nullif(trim(p_paid_to), ''),
            'Withdrawal: ' || p_reason, '/capital', nullif(trim(p_note), ''))
    returning id into v_id;
  return v_id;
end;
$$;

create function public.record_capital_transfer(
  p_amount numeric,
  p_date   date,
  p_from   text,
  p_note   text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric(14,2) := p_amount;
  v_bank   numeric(14,2);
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
  if p_from is null or p_from not in ('cash', 'bank') then
    raise exception 'account must be cash or bank';
  end if;

  v_bank := case p_from when 'cash' then v_amount else -v_amount end;
  perform public._capital_check(0, v_bank);

  insert into capital_entries (entry_date, amount, bank_amount, category, source_label, link_path, note)
    values (p_date, 0, v_bank, 'transfer',
            case p_from when 'cash' then 'Transfer: cash to bank' else 'Transfer: bank to cash' end,
            '/capital', nullif(trim(p_note), ''))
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
  if v_orig.category not in ('deposit', 'withdrawal', 'transfer') then
    raise exception 'only manual deposits, withdrawals and transfers can be reversed';
  end if;
  if exists (select 1 from capital_entries where corrects_entry_id = p_entry_id and category = 'reversal') then
    raise exception 'entry already reversed';
  end if;

  perform public._capital_check(-v_orig.amount, -v_orig.bank_amount);

  insert into capital_entries (entry_date, amount, bank_amount, category, counterparty, source_label,
                               link_path, corrects_entry_id, note)
    values (current_date, -v_orig.amount, -v_orig.bank_amount, 'reversal', v_orig.counterparty,
            v_orig.source_label, '/capital', v_orig.id, nullif(trim(p_note), ''))
    returning id into v_id;
  return v_id;
end;
$$;

create function public.company_capital_accounts()
returns table (cash numeric, bank numeric, total numeric)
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
    select (public._capital_total() - public._capital_bank_total())::numeric,
           public._capital_bank_total()::numeric,
           public._capital_total()::numeric;
end;
$$;

drop function public.capital_log(text[], date, date, int, int);
create function public.capital_log(
  p_categories text[] default null,
  p_from       date default null,
  p_to         date default null,
  p_limit      int default 25,
  p_offset     int default 0,
  p_account    text default null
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
  total_count       bigint,
  cash_amount       numeric,
  bank_amount       numeric,
  cash_after        numeric,
  bank_after        numeric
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
  if p_account is not null and p_account not in ('cash', 'bank') then
    raise exception 'account must be cash or bank';
  end if;

  return query
    with whole as (
      select e.*,
             sum(e.cash_amount) over (order by e.seq) as running_cash,
             sum(e.bank_amount) over (order by e.seq) as running_bank
        from public.capital_entries e
    )
    select w.id, w.seq, w.entry_date, w.created_at, w.direction, w.category, w.reason, w.amount,
           w.source_label, w.counterparty, w.link_path, w.note, w.corrects_entry_id,
           o.source_label,
           exists (select 1 from public.capital_entries r
                    where r.corrects_entry_id = w.id and r.category = 'reversal'),
           w.running_cash + w.running_bank + c.cash + c.bank,
           count(*) over (),
           w.cash_amount, w.bank_amount,
           w.running_cash + c.cash,
           w.running_bank + c.bank
      from whole w
      left join public.capital_entries o on o.id = w.corrects_entry_id
     cross join lateral (
       select coalesce(sum(cp.amount) filter (where cp.account = 'cash'), 0) as cash,
              coalesce(sum(cp.amount) filter (where cp.account = 'bank'), 0) as bank
         from private.confidential_profits cp
        where cp.created_at <= w.created_at
          and (cp.deleted_at is null or cp.deleted_at > w.created_at)
     ) c
     where (p_categories is null or w.category = any (p_categories))
       and (p_from is null or w.entry_date >= p_from)
       and (p_to is null or w.entry_date <= p_to)
       and (p_account is null
            or (p_account = 'cash' and w.cash_amount <> 0)
            or (p_account = 'bank' and w.bank_amount <> 0))
     order by w.seq desc
     limit p_limit offset p_offset;
end;
$$;

-- ============================================================
-- Confidential profit: one account per entry
-- ============================================================
drop function public.record_confidential_profit(numeric, date, uuid, text);
create function public.record_confidential_profit(
  p_amount  numeric,
  p_date    date,
  p_car_id  uuid default null,
  p_note    text default null,
  p_account text default 'cash'
)
returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_account is null or p_account not in ('cash', 'bank') then
    raise exception 'account must be cash or bank';
  end if;

  insert into private.confidential_profits (id, car_id, amount, date, note, account)
    values (v_id, p_car_id, p_amount, p_date, p_note, p_account);

  return v_id;
end;
$$;

drop function public.list_confidential_profits();
create function public.list_confidential_profits()
returns table (
  id         uuid,
  car_id     uuid,
  amount     numeric,
  date       date,
  note       text,
  created_at timestamptz,
  account    text
)
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select cp.id, cp.car_id, cp.amount, cp.date, cp.note, cp.created_at, cp.account
    from private.confidential_profits cp
    where cp.deleted_at is null
    order by cp.date desc;
end;
$$;

create or replace function public.remove_confidential_profit(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_amount  numeric(14,2);
  v_account text;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('company_capital'));

  select amount, account into v_amount, v_account
    from private.confidential_profits
    where id = p_id and deleted_at is null
    for update;

  if not found then
    raise exception 'confidential profit not found';
  end if;

  perform public._capital_check(-v_amount, case when v_account = 'bank' then -v_amount else 0 end);

  update private.confidential_profits
    set deleted_at = now(), updated_at = now()
    where id = p_id;
end;
$$;

-- ============================================================
-- Grants
-- ============================================================
revoke execute on function
  public._capital_split(numeric, numeric, numeric),
  public._capital_bank_total(),
  public._capital_check(numeric, numeric),
  public._capital_post(text, uuid, numeric, text, date, text, text, text, numeric),
  public._capital_fill_split()
from public, anon, authenticated;

revoke execute on function
  public.record_capital_deposit(numeric, date, text, text, text, numeric, numeric),
  public.record_capital_withdrawal(numeric, date, text, text, text, numeric, numeric),
  public.record_capital_transfer(numeric, date, text, text),
  public.reverse_capital_entry(uuid, text),
  public.company_capital_accounts(),
  public.capital_log(text[], date, date, int, int, text),
  public.record_confidential_profit(numeric, date, uuid, text, text),
  public.list_confidential_profits(),
  public.remove_confidential_profit(uuid)
from public, anon;

grant execute on function
  public.record_capital_deposit(numeric, date, text, text, text, numeric, numeric),
  public.record_capital_withdrawal(numeric, date, text, text, text, numeric, numeric),
  public.record_capital_transfer(numeric, date, text, text),
  public.reverse_capital_entry(uuid, text),
  public.company_capital_accounts(),
  public.capital_log(text[], date, date, int, int, text),
  public.record_confidential_profit(numeric, date, uuid, text, text),
  public.list_confidential_profits(),
  public.remove_confidential_profit(uuid)
to authenticated;
