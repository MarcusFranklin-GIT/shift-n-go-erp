---
name: supabase-rls
description: How Shift N GO locks data to the single owner with Supabase row-level security and a private schema. Use when creating tables, views, functions or storage buckets.
---
# Owner-only RLS pattern

```sql
create table public.app_owner (user_id uuid primary key references auth.users);
alter table public.app_owner enable row level security;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_owner where user_id = auth.uid());
$$;

-- every table (money tables are stricter: select-only policy, revoke insert/update/delete, write through functions):
alter table public.<t> enable row level security;
create policy owner_all on public.<t> for all
  using (public.is_owner()) with check (public.is_owner());
```

Confidential profit:
- `create schema private;` not listed in `[api] schemas` in `supabase/config.jsonc`.
- Read/write only via `security definer` functions in `public` that first `if not public.is_owner() then raise exception 'forbidden'; end if;`.

Views: create with `with (security_invoker = true)` so RLS applies.
Storage: bucket `statements` private; policy on `storage.objects` using `is_owner()`.
Test: `supabase/tests/00001_rls_owner_only.test.sql` and `00008_security_lockdown.test.sql` logs in as a second user and expects 0 rows everywhere.
