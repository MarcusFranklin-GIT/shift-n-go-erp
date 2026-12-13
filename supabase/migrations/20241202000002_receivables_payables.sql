-- M2: Receivables and payables.
-- Manual tracking of money owed in or out, separate from account balances.

create table public.receivables_payables (
  id           uuid primary key default gen_random_uuid(),
  direction    text           not null check (direction in ('receivable', 'payable')),
  counterparty text           not null,
  description  text,
  amount       numeric(14,2)  not null check (amount > 0),
  due_on       date,
  settled      boolean        not null default false,
  settled_on   date,
  created_at   timestamptz    not null default now(),
  updated_at   timestamptz    not null default now(),
  deleted_at   timestamptz
);

alter table public.receivables_payables enable row level security;

create policy "owner_only" on public.receivables_payables
  for all
  using (public.is_owner());

create trigger audit_receivables_payables
  after insert or update or delete on public.receivables_payables
  for each row
  execute function public.audit_trigger_fn();
