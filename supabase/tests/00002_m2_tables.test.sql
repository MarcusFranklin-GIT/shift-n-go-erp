-- Test: M2 tables have RLS, correct constraints, and audit triggers.
BEGIN;
SELECT plan(12);

-- clean slate: same state as after `supabase db reset`; undone by the rollback below
set local app.clean_slate = 'on';
do $$
begin
  if current_setting('app.clean_slate', true) is distinct from 'on' then
    raise exception 'clean slate must run inside begin ... rollback';
  end if;
  truncate public.car_sale_shares, public.car_sales, public.statement_lines, public.statements,
           public.ledger_entries, public.car_contributions, public.car_expenses, public.cars,
           public.parties, public.ps_cars, public.commissions, public.office_expenses,
           public.office_expense_templates, public.receivables_payables, public.capital_entries,
           private.confidential_profits;
  insert into public.parties (kind, name) values ('company', 'Shift N GO');
end $$;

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
