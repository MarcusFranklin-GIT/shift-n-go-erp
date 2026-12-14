begin;
select plan(14);

-- parties
select ok(
  (select relrowsecurity from pg_class where relname = 'parties'),
  'parties has RLS enabled'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'parties' and policyname = 'owner_only'),
  'parties has owner_only policy'
);
select ok(
  exists(select 1 from information_schema.triggers where event_object_table = 'parties' and trigger_name = 'audit_parties'),
  'parties has audit trigger'
);

-- cars
select ok(
  (select relrowsecurity from pg_class where relname = 'cars'),
  'cars has RLS enabled'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'cars' and policyname = 'owner_only'),
  'cars has owner_only policy'
);
select ok(
  exists(select 1 from information_schema.triggers where event_object_table = 'cars' and trigger_name = 'audit_cars'),
  'cars has audit trigger'
);

-- car_contributions
select ok(
  (select relrowsecurity from pg_class where relname = 'car_contributions'),
  'car_contributions has RLS enabled'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'car_contributions' and policyname in ('owner_only', 'owner_select_only')),
  'car_contributions has owner policy'
);
select ok(
  exists(select 1 from information_schema.triggers where event_object_table = 'car_contributions' and trigger_name = 'audit_car_contributions'),
  'car_contributions has audit trigger'
);

-- car_expenses
select ok(
  (select relrowsecurity from pg_class where relname = 'car_expenses'),
  'car_expenses has RLS enabled'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'car_expenses' and policyname in ('owner_only', 'owner_select_only')),
  'car_expenses has owner policy'
);
select ok(
  exists(select 1 from information_schema.triggers where event_object_table = 'car_expenses' and trigger_name = 'audit_car_expenses'),
  'car_expenses has audit trigger'
);

-- car_capital_summary function exists
select ok(
  exists(select 1 from pg_proc where proname = 'car_capital_summary'),
  'car_capital_summary function exists'
);

-- company party seeded
select ok(
  exists(select 1 from public.parties where kind = 'company' and deleted_at is null),
  'company party row is seeded'
);

select * from finish();
rollback;
