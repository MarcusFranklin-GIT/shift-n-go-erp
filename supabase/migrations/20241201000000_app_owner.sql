-- M1: app_owner table and is_owner() function
-- Only the single owner can see any data.

create table public.app_owner (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.app_owner enable row level security;

create policy "owner_only" on public.app_owner
  for all
  using (user_id = auth.uid());

-- The core security gate: returns true only for the registered owner.
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_owner where user_id = auth.uid()
  );
$$;
