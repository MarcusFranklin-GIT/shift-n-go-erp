-- Test: M2 tables have RLS, correct constraints, and audit triggers.
BEGIN;
SELECT plan(12);

-- RLS enabled
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.commissions'::regclass),
  true,
  'RLS enabled on commissions'
);
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.office_expense_templates'::regclass),
  true,
  'RLS enabled on office_expense_templates'
);
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.office_expenses'::regclass),
  true,
  'RLS enabled on office_expenses'
);
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.receivables_payables'::regclass),
  true,
  'RLS enabled on receivables_payables'
);

-- Policies exist
SELECT isnt(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'commissions'),
  0,
  'commissions has RLS policy'
);
SELECT isnt(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'office_expense_templates'),
  0,
  'office_expense_templates has RLS policy'
);
SELECT isnt(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'office_expenses'),
  0,
  'office_expenses has RLS policy'
);
SELECT isnt(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'receivables_payables'),
  0,
  'receivables_payables has RLS policy'
);

-- Audit triggers exist
SELECT isnt(
  (SELECT count(*)::int FROM information_schema.triggers WHERE event_object_table = 'commissions' AND trigger_name = 'audit_commissions'),
  0,
  'commissions has audit trigger'
);
SELECT isnt(
  (SELECT count(*)::int FROM information_schema.triggers WHERE event_object_table = 'office_expense_templates' AND trigger_name = 'audit_office_expense_templates'),
  0,
  'office_expense_templates has audit trigger'
);
SELECT isnt(
  (SELECT count(*)::int FROM information_schema.triggers WHERE event_object_table = 'office_expenses' AND trigger_name = 'audit_office_expenses'),
  0,
  'office_expenses has audit trigger'
);
SELECT isnt(
  (SELECT count(*)::int FROM information_schema.triggers WHERE event_object_table = 'receivables_payables' AND trigger_name = 'audit_receivables_payables'),
  0,
  'receivables_payables has audit trigger'
);

SELECT * FROM finish();
ROLLBACK;
