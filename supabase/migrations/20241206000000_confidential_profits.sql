-- M6: Confidential profit — owner-only earnings in a private schema.
-- Golden rule #3: never in investor views, statements, or the general dashboard.

create schema if not exists private;

create table private.confidential_profits (
  id         uuid primary key default gen_random_uuid(),
  car_id     uuid           references public.cars(id),
  amount     numeric(14,2)  not null check (amount > 0),
  date       date           not null,
  note       text,
  created_at timestamptz    not null default now(),
  updated_at timestamptz    not null default now(),
  deleted_at timestamptz
);

alter table private.confidential_profits enable row level security;

create policy "owner_only" on private.confidential_profits
  for all
  using (public.is_owner());

create trigger audit_confidential_profits
  after insert or update or delete on private.confidential_profits
  for each row
  execute function public.audit_trigger_fn();

-- Record a confidential profit (money write via SQL function, golden rule #4).
-- Creates the record AND a 'confidential' ledger entry for the company.
create or replace function public.record_confidential_profit(
  p_amount  numeric,
  p_date    date,
  p_car_id  uuid default null,
  p_note    text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_id         uuid := gen_random_uuid();
  v_company_id uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  select id into strict v_company_id
    from public.parties where kind = 'company' and deleted_at is null;

  insert into private.confidential_profits (id, car_id, amount, date, note)
    values (v_id, p_car_id, p_amount, p_date, p_note);

  insert into public.ledger_entries (party_id, car_id, type, amount, date, ref)
    values (v_company_id, p_car_id, 'confidential', p_amount, p_date, v_id::text);

  return v_id;
end;
$$;

-- List confidential profits (encapsulates private schema access).
create or replace function public.list_confidential_profits()
returns table (
  id         uuid,
  car_id     uuid,
  amount     numeric,
  date       date,
  note       text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, private
as $$
  select id, car_id, amount, date, note, created_at
  from private.confidential_profits
  where deleted_at is null
  order by date desc;
$$;

-- Remove a confidential profit (soft-deletes both records).
create or replace function public.remove_confidential_profit(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  update private.confidential_profits
    set deleted_at = now(), updated_at = now()
    where id = p_id and deleted_at is null;

  if not found then
    raise exception 'confidential profit not found';
  end if;

  update public.ledger_entries
    set deleted_at = now(), updated_at = now()
    where type = 'confidential' and ref = p_id::text and deleted_at is null;
end;
$$;
