begin;
select plan(5);

-- 1. RLS enabled on ps_cars
select ok(
  (select relrowsecurity from pg_class where relname = 'ps_cars'),
  'ps_cars has RLS enabled'
);

-- 2. Policy exists on ps_cars
select ok(
  exists(select 1 from pg_policies where tablename = 'ps_cars' and policyname = 'owner_only'),
  'ps_cars has owner_only policy'
);

-- 3. Audit trigger exists on ps_cars
select ok(
  exists(
    select 1 from information_schema.triggers
    where event_object_table = 'ps_cars'
      and trigger_name = 'audit_ps_cars'
  ),
  'ps_cars has audit trigger'
);

-- 4. record_ps_sale function exists
select ok(
  exists(
    select 1 from pg_proc
    where proname = 'record_ps_sale'
  ),
  'record_ps_sale function exists'
);

-- 5. cancel_ps_sale function exists
select ok(
  exists(
    select 1 from pg_proc
    where proname = 'cancel_ps_sale'
  ),
  'cancel_ps_sale function exists'
);

select * from finish();
rollback;
