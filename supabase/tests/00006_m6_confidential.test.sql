begin;
select plan(9);

-- 1. private schema exists
select ok(
  exists(select 1 from information_schema.schemata where schema_name = 'private'),
  'private schema exists'
);

-- 2. confidential_profits is in private schema (NOT public)
select ok(
  exists(
    select 1 from information_schema.tables
    where table_schema = 'private' and table_name = 'confidential_profits'
  ),
  'confidential_profits table is in private schema'
);

select ok(
  not exists(
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'confidential_profits'
  ),
  'confidential_profits table is NOT in public schema'
);

-- 3. RLS enabled
select ok(
  (select relrowsecurity from pg_class
   join pg_namespace on pg_namespace.oid = pg_class.relnamespace
   where relname = 'confidential_profits' and nspname = 'private'),
  'confidential_profits has RLS enabled'
);

-- 4. Policy exists
select ok(
  exists(
    select 1 from pg_policies
    where tablename = 'confidential_profits' and policyname = 'owner_only'
  ),
  'confidential_profits has owner_only policy'
);

-- 5. Audit trigger
select ok(
  exists(
    select 1 from information_schema.triggers
    where event_object_table = 'confidential_profits'
      and trigger_name = 'audit_confidential_profits'
  ),
  'confidential_profits has audit trigger'
);

-- 6. SQL functions exist
select ok(
  exists(select 1 from pg_proc where proname = 'record_confidential_profit'),
  'record_confidential_profit function exists'
);

select ok(
  exists(select 1 from pg_proc where proname = 'remove_confidential_profit'),
  'remove_confidential_profit function exists'
);

-- 7. Recording creates a ledger entry with type 'confidential'
-- Need owner context since security lockdown (F1) added is_owner() checks
insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-00000000cc06'::uuid, 'owner_m6@test.com', '{}')
  on conflict do nothing;
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-00000000cc06'::uuid)
  on conflict do nothing;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-00000000cc06"}';

do $$
declare
  v_id uuid;
begin
  v_id := public.record_confidential_profit(50000, '2024-06-01', null, 'test profit');
end $$;

select ok(
  exists(
    select 1 from public.ledger_entries
    where type = 'confidential' and deleted_at is null
  ),
  'record_confidential_profit creates a confidential ledger entry'
);

select * from finish();
rollback;
