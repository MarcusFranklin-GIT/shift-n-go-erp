-- F1: Security lockdown tests
-- Tests R1 (is_owner check on every function), R2 (app_owner no self-insert),
-- R7 (no confidential in public reads), R9 (money tables select-only).

begin;
select plan(39);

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

-- company money needs capital (docs/plans/capital.md)
insert into public.capital_entries (entry_date, amount, category, reason, source_label, note) values ('2025-01-01', 10000000, 'deposit', 'owner_funds', 'test seed', 'test seed');

-- ============================================================
-- Setup: create test data as the postgres superuser
-- ============================================================

-- Remove seeded company so we can insert with known test UUID
delete from public.car_contributions where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.ledger_entries where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.parties where kind = 'company' and deleted_at is null;

-- Company party with known test UUID
insert into public.parties (id, kind, name)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'company', 'Shift N GO');

-- Ensure an investor party exists
insert into public.parties (id, kind, name, phone)
  values ('aaaaaaaa-0000-0000-0000-000000000002', 'investor', 'Test Investor', '9999999999')
  on conflict do nothing;

-- Ensure a car exists
insert into public.cars (id, kind, reg_no, make, model, year, purchase_price, status, purchased_on)
  values ('bbbbbbbb-0000-0000-0000-000000000001', 'company_owned', 'KA-01-TEST', 'Test', 'Car', 2024, 400000, 'Available', '2024-01-01')
  on conflict do nothing;

-- Ensure a contribution exists
insert into public.car_contributions (id, car_id, party_id, amount, date)
  values ('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 400000, '2024-01-01')
  on conflict do nothing;

-- Ensure a ps_car exists
insert into public.ps_cars (id, owner_name, owner_price, listed_price, status)
  values ('dddddddd-0000-0000-0000-000000000001', 'Test Owner', 300000, 350000, 'Available')
  on conflict do nothing;

-- Ensure a statement exists
insert into public.statements (id, party_id, period_from, period_to, status)
  values ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', '2024-01-01', '2024-01-31', 'draft')
  on conflict do nothing;

-- Create auth user first (FK on app_owner requires it)
insert into auth.users (id, email, raw_user_meta_data)
  values ('11111111-1111-1111-1111-111111111111'::uuid, 'owner_f1@test.com', '{}')
  on conflict do nothing;

-- Set the owner for tests
insert into public.app_owner (id, user_id)
  values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111')
  on conflict do nothing;

-- ============================================================
-- Test as ANON: every RPC must raise
-- ============================================================
set local role anon;
set local request.jwt.claims = '{}';

select throws_ok(
  $$select public.record_car_sale('bbbbbbbb-0000-0000-0000-000000000001'::uuid, 500000::numeric, '2024-06-01'::date, 'buyer'::text, '[]'::jsonb)$$,
  '42501', null,
  'anon: record_car_sale raises'
);

select throws_ok(
  $$select public.edit_car_sale('bbbbbbbb-0000-0000-0000-000000000001'::uuid, 500000::numeric, '2024-06-01'::date, 'buyer'::text, '[]'::jsonb)$$,
  '42501', null,
  'anon: edit_car_sale raises'
);

select throws_ok(
  $$select public.record_ps_sale('dddddddd-0000-0000-0000-000000000001'::uuid, 350000::numeric)$$,
  '42501', null,
  'anon: record_ps_sale raises'
);

select throws_ok(
  $$select public.cancel_ps_sale('dddddddd-0000-0000-0000-000000000001'::uuid)$$,
  '42501', null,
  'anon: cancel_ps_sale raises'
);

select throws_ok(
  $$select public.record_confidential_profit(10000::numeric, '2024-01-01'::date, null::uuid, null::text)$$,
  '42501', null,
  'anon: record_confidential_profit raises'
);

select throws_ok(
  $$select * from public.list_confidential_profits()$$,
  '42501', null,
  'anon: list_confidential_profits raises'
);

select throws_ok(
  $$select public.remove_confidential_profit('00000000-0000-0000-0000-000000000000'::uuid)$$,
  '42501', null,
  'anon: remove_confidential_profit raises'
);

select throws_ok(
  $$select public.approve_statement('eeeeeeee-0000-0000-0000-000000000001'::uuid)$$,
  '42501', null,
  'anon: approve_statement raises'
);

select throws_ok(
  $$select public.record_investor_withdrawal('aaaaaaaa-0000-0000-0000-000000000002'::uuid, 1000::numeric, '2024-01-01'::date, null::text)$$,
  '42501', null,
  'anon: record_investor_withdrawal raises'
);

select throws_ok(
  $$select * from public.car_capital_summary('bbbbbbbb-0000-0000-0000-000000000001'::uuid)$$,
  '42501', null,
  'anon: car_capital_summary raises'
);

select throws_ok(
  $$select * from public.investor_balances()$$,
  '42501', null,
  'anon: investor_balances raises'
);

select throws_ok(
  $$select public.dashboard_summary()$$,
  '42501', null,
  'anon: dashboard_summary raises'
);

select throws_ok(
  $$select public.company_earnings_private()$$,
  '42501', null,
  'anon: company_earnings_private raises'
);

-- ============================================================
-- Test as NON-OWNER authenticated: every RPC must raise
-- ============================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999"}';

select throws_ok(
  $$select public.record_car_sale('bbbbbbbb-0000-0000-0000-000000000001'::uuid, 500000::numeric, '2024-06-01'::date, 'buyer'::text, '[]'::jsonb)$$,
  'not allowed',
  'non-owner: record_car_sale raises'
);

select throws_ok(
  $$select public.edit_car_sale('bbbbbbbb-0000-0000-0000-000000000001'::uuid, 500000::numeric, '2024-06-01'::date, 'buyer'::text, '[]'::jsonb)$$,
  'not allowed',
  'non-owner: edit_car_sale raises'
);

select throws_ok(
  $$select public.record_ps_sale('dddddddd-0000-0000-0000-000000000001'::uuid, 350000::numeric)$$,
  'not allowed',
  'non-owner: record_ps_sale raises'
);

select throws_ok(
  $$select public.cancel_ps_sale('dddddddd-0000-0000-0000-000000000001'::uuid)$$,
  'not allowed',
  'non-owner: cancel_ps_sale raises'
);

select throws_ok(
  $$select public.record_confidential_profit(10000::numeric, '2024-01-01'::date, null::uuid, null::text)$$,
  'not allowed',
  'non-owner: record_confidential_profit raises'
);

select throws_ok(
  $$select * from public.list_confidential_profits()$$,
  'not allowed',
  'non-owner: list_confidential_profits raises'
);

select throws_ok(
  $$select public.remove_confidential_profit('00000000-0000-0000-0000-000000000000'::uuid)$$,
  'not allowed',
  'non-owner: remove_confidential_profit raises'
);

select throws_ok(
  $$select public.approve_statement('eeeeeeee-0000-0000-0000-000000000001'::uuid)$$,
  'not allowed',
  'non-owner: approve_statement raises'
);

select throws_ok(
  $$select public.record_investor_withdrawal('aaaaaaaa-0000-0000-0000-000000000002'::uuid, 1000::numeric, '2024-01-01'::date, null::text)$$,
  'not allowed',
  'non-owner: record_investor_withdrawal raises'
);

select throws_ok(
  $$select * from public.car_capital_summary('bbbbbbbb-0000-0000-0000-000000000001'::uuid)$$,
  'not allowed',
  'non-owner: car_capital_summary raises'
);

select throws_ok(
  $$select * from public.investor_balances()$$,
  'not allowed',
  'non-owner: investor_balances raises'
);

select throws_ok(
  $$select public.dashboard_summary()$$,
  'not allowed',
  'non-owner: dashboard_summary raises'
);

select throws_ok(
  $$select public.company_earnings_private()$$,
  'not allowed',
  'non-owner: company_earnings_private raises'
);

-- R2: non-owner cannot insert into app_owner
select throws_ok(
  $$insert into public.app_owner (user_id) values ('99999999-9999-9999-9999-999999999999')$$,
  '42501', null,
  'non-owner: insert into app_owner blocked'
);

-- R9: non-owner cannot insert into ledger_entries
select throws_ok(
  $$insert into public.ledger_entries (party_id, type, amount, date)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'capital_in', 1000, '2024-01-01')$$,
  '42501', null,
  'non-owner: insert into ledger_entries blocked'
);

-- R9: non-owner cannot insert into car_sales
select throws_ok(
  $$insert into public.car_sales (car_id, sale_price, sold_on)
    values ('bbbbbbbb-0000-0000-0000-000000000001', 500000, '2024-06-01')$$,
  '42501', null,
  'non-owner: insert into car_sales blocked'
);

-- R9: non-owner cannot insert into statements
select throws_ok(
  $$insert into public.statements (party_id, period_from, period_to)
    values ('aaaaaaaa-0000-0000-0000-000000000002', '2024-02-01', '2024-02-28')$$,
  '42501', null,
  'non-owner: insert into statements blocked'
);

-- ============================================================
-- Test as OWNER: RPCs work
-- ============================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111"}';

select lives_ok(
  $$select * from public.car_capital_summary('bbbbbbbb-0000-0000-0000-000000000001'::uuid)$$,
  'owner: car_capital_summary works'
);

select lives_ok(
  $$select * from public.investor_balances()$$,
  'owner: investor_balances works'
);

select lives_ok(
  $$select public.dashboard_summary()$$,
  'owner: dashboard_summary works'
);

select lives_ok(
  $$select * from public.list_confidential_profits()$$,
  'owner: list_confidential_profits works'
);

select lives_ok(
  $$select public.company_earnings_private()$$,
  'owner: company_earnings_private works'
);

-- ============================================================
-- R7: No confidential amounts in public reads
-- ============================================================

-- First, record a confidential profit as superuser directly into private table
reset role;
insert into private.confidential_profits (car_id, amount, date, note)
  values ('bbbbbbbb-0000-0000-0000-000000000001', 25000, '2024-03-01', 'test confidential');

-- Now check that ledger_entries for that car has no confidential rows
select is(
  (select count(*)::int from public.ledger_entries
   where car_id = 'bbbbbbbb-0000-0000-0000-000000000001'
     and type = 'confidential'
     and deleted_at is null),
  0,
  'R7: no confidential rows in public.ledger_entries'
);

-- Check that car_capital_summary does not include confidential amounts
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111"}';

select is(
  (select count(*)::int from public.car_capital_summary('bbbbbbbb-0000-0000-0000-000000000001'::uuid)
   where party_name = 'confidential'),
  0,
  'R7: car_capital_summary has no confidential party'
);

-- ============================================================
-- Catalog test: every security definer function in public
-- (except _ helpers and triggers) has is_owner() in its body
-- and anon has no execute on it
-- ============================================================
reset role;

select is(
  (select count(*)::int
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef = true
     and p.proname not like '\_%'
     and p.proname not in ('audit_trigger_fn', 'audit_log_immutable', 'is_owner')
     and p.prosrc not like '%is\_owner()%'),
  0,
  'catalog: all public security definer functions (except _ helpers and triggers) call is_owner()'
);

select is(
  (select count(*)::int
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef = true
     and p.proname not like '\_%'
     and p.proname not in ('audit_trigger_fn', 'audit_log_immutable', 'is_owner')
     and has_function_privilege('anon', p.oid, 'execute')),
  0,
  'catalog: anon has no execute on any public security definer function'
);

select * from finish();
rollback;
