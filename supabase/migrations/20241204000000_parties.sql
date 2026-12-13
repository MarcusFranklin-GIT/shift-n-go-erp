-- M4: Parties table (the company + investors)
-- The company is always one row; investors are added by the owner.

create table public.parties (
  id         uuid primary key default gen_random_uuid(),
  kind       text           not null check (kind in ('company', 'investor')),
  name       text           not null,
  phone      text,
  notes      text,
  created_at timestamptz    not null default now(),
  updated_at timestamptz    not null default now(),
  deleted_at timestamptz
);

-- Only one active company row allowed
create unique index one_company
  on public.parties (kind) where kind = 'company' and deleted_at is null;

alter table public.parties enable row level security;

create policy "owner_only" on public.parties
  for all
  using (public.is_owner());

create trigger audit_parties
  after insert or update or delete on public.parties
  for each row
  execute function public.audit_trigger_fn();

-- Seed the company row
insert into public.parties (kind, name) values ('company', 'Shift N GO');
