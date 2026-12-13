-- M7: Statements, payouts, dashboard summary, and investor balances.

-- Investor PDF statements
create table public.statements (
  id          uuid primary key default gen_random_uuid(),
  party_id    uuid           not null references public.parties(id),
  period_from date           not null,
  period_to   date           not null,
  status      text           not null default 'draft'
              check (status in ('draft', 'approved')),
  file_path   text,
  approved_at timestamptz,
  created_at  timestamptz    not null default now(),
  updated_at  timestamptz    not null default now(),
  deleted_at  timestamptz,

  constraint period_valid check (period_to >= period_from)
);

alter table public.statements enable row level security;

create policy "owner_only" on public.statements
  for all
  using (public.is_owner());

create trigger audit_statements
  after insert or update or delete on public.statements
  for each row
  execute function public.audit_trigger_fn();

-- Approve a statement (locks it).
create or replace function public.approve_statement(p_statement_id uuid)
returns public.statements
language plpgsql
security definer
set search_path = public
as $$
declare
  result statements;
begin
  update statements
  set status = 'approved', approved_at = now(), updated_at = now()
  where id = p_statement_id and status = 'draft' and deleted_at is null
  returning * into result;

  if result is null then
    raise exception 'statement not found or already approved';
  end if;

  return result;
end;
$$;

-- Record a payout to an investor (money write, golden rule #4).
-- Default is reinvest; payout is an explicit owner action.
create or replace function public.record_payout(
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
  v_party  record;
  v_balance numeric(14,2);
  v_id     uuid := gen_random_uuid();
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  select * into strict v_party from parties where id = p_party_id and deleted_at is null;
  if v_party.kind <> 'investor' then
    raise exception 'payouts are for investors only';
  end if;

  select coalesce(sum(amount), 0) into v_balance
    from ledger_entries where party_id = p_party_id and deleted_at is null;

  if p_amount > v_balance then
    raise exception 'payout exceeds investor balance (balance: %)', v_balance;
  end if;

  insert into ledger_entries (id, party_id, type, amount, date, ref)
    values (v_id, p_party_id, 'payout', -p_amount, p_date, 'manual_payout');

  return v_id;
end;
$$;

-- Investor balances (all money math in SQL, golden rule #1).
create or replace function public.investor_balances()
returns table (party_id uuid, party_name text, balance numeric)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, coalesce(sum(le.amount), 0) as balance
  from parties p
  left join ledger_entries le on le.party_id = p.id and le.deleted_at is null
  where p.kind = 'investor' and p.deleted_at is null
  group by p.id, p.name
  order by p.name;
$$;

-- Dashboard summary (all money sums in SQL, golden rule #1).
-- Does NOT include confidential profit (golden rule #3).
create or replace function public.dashboard_summary()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'cars_available',  (select count(*) from cars where status = 'Available' and deleted_at is null),
    'cars_reserved',   (select count(*) from cars where status = 'Reserved' and deleted_at is null),
    'cars_sold',       (select count(*) from cars where status = 'Sold' and deleted_at is null),
    'ps_available',    (select count(*) from ps_cars where status = 'Available' and deleted_at is null),
    'ps_sold',         (select count(*) from ps_cars where status = 'Sold' and deleted_at is null),
    'ps_income',       (select coalesce(sum(final_price - owner_price), 0) from ps_cars where status = 'Sold' and deleted_at is null),
    'commissions_total', (select coalesce(sum(amount), 0) from commissions where deleted_at is null),
    'expenses_unpaid', (select coalesce(sum(amount), 0) from office_expenses where paid = false and deleted_at is null),
    'expenses_paid',   (select coalesce(sum(amount), 0) from office_expenses where paid = true and deleted_at is null),
    'receivables',     (select coalesce(sum(amount), 0) from receivables_payables where direction = 'receivable' and settled = false and deleted_at is null),
    'payables',        (select coalesce(sum(amount), 0) from receivables_payables where direction = 'payable' and settled = false and deleted_at is null)
  );
$$;
