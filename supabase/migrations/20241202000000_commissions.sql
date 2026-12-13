-- M2: Commissions table
-- Company-only income from car deals (buyer/seller side) and loans.

create table public.commissions (
  id          uuid primary key default gen_random_uuid(),
  kind        text           not null check (kind in ('car_deal_buyer', 'car_deal_seller', 'loan')),
  car_id      uuid,
  description text,
  amount      numeric(14,2)  not null check (amount > 0),
  received_on date           not null,
  created_at  timestamptz    not null default now(),
  updated_at  timestamptz    not null default now(),
  deleted_at  timestamptz
);

alter table public.commissions enable row level security;

create policy "owner_only" on public.commissions
  for all
  using (public.is_owner());

create trigger audit_commissions
  after insert or update or delete on public.commissions
  for each row
  execute function public.audit_trigger_fn();
