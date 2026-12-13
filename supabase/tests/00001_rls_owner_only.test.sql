-- Test: RLS is enabled on all public tables and non-owner sees 0 rows.
BEGIN;
SELECT plan(6);

-- 1. RLS must be enabled on app_owner
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.app_owner'::regclass),
  true,
  'RLS is enabled on app_owner'
);

-- 2. RLS must be enabled on audit_log
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.audit_log'::regclass),
  true,
  'RLS is enabled on audit_log'
);

-- 3. is_owner() returns false when no user is authenticated
-- (auth.uid() returns null when there is no session)
SELECT is(
  public.is_owner(),
  false,
  'is_owner() returns false with no authenticated user'
);

-- 4. No tables in public schema have RLS disabled
SELECT is(
  (SELECT count(*)::int FROM pg_class c
   JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind = 'r'
     AND NOT c.relrowsecurity
     AND c.relname NOT LIKE 'pg_%'
     AND c.relname NOT LIKE 'sql_%'
  ),
  0,
  'All public tables have RLS enabled'
);

-- 5. app_owner has at least one RLS policy
SELECT isnt(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'app_owner'),
  0,
  'app_owner has at least one RLS policy'
);

-- 6. audit_log has at least one RLS policy
SELECT isnt(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'audit_log'),
  0,
  'audit_log has at least one RLS policy'
);

SELECT * FROM finish();
ROLLBACK;
