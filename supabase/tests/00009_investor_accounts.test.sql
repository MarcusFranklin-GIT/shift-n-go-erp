-- F3: Investor accounts tests
-- Based on worked examples W1, W7, W8 from docs/fix-plan.md

begin;
select plan(19);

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

-- ============================================================
-- Setup: create test data as superuser, set owner
-- ============================================================
insert into auth.users (id, email, raw_user_meta_data)
  values ('11111111-1111-1111-1111-111111111111'::uuid, 'owner_f3@test.com', '{}')
  on conflict do nothing;
insert into public.app_owner (id, user_id)
  values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111')
  on conflict do nothing;

-- Become the owner for all tests
-- company money needs capital (docs/plans/capital.md)
insert into public.capital_entries (entry_date, amount, category, reason, source_label, note) values ('2025-01-01', 10000000, 'deposit', 'owner_funds', 'test seed', 'test seed');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111"}';

-- ============================================================
-- Test: create_investor with initial deposit
-- ============================================================
select lives_ok(
  $$select public.create_investor('Ravi', '9999900001', null, 500000, '2024-01-01')$$,
  'create_investor: Ravi with 5,00,000 deposit'
);

select lives_ok(
  $$select public.create_investor('Meena', '9999900002', null, 100000, '2024-01-01')$$,
  'create_investor: Meena with 1,00,000 deposit'
);

-- Get the party IDs
-- (We need to use dynamic SQL since create_investor returns uuid)
do $$
declare
  v_ravi_id uuid;
  v_meena_id uuid;
begin
  select id into v_ravi_id from public.parties where name = 'Ravi' and deleted_at is null;
  select id into v_meena_id from public.parties where name = 'Meena' and deleted_at is null;

  -- Store for later tests
  perform set_config('test.ravi_id', v_ravi_id::text, true);
  perform set_config('test.meena_id', v_meena_id::text, true);
end;
$$;

-- ============================================================
-- Test: investor_position after deposit (W1 starting point)
-- ============================================================
select is(
  (select total_capital from public.investor_position(current_setting('test.ravi_id')::uuid)),
  500000::numeric,
  'W1: Ravi total capital = 5,00,000 after deposit'
);

select is(
  (select free_balance from public.investor_position(current_setting('test.ravi_id')::uuid)),
  500000::numeric,
  'W1: Ravi free balance = 5,00,000 (no cars yet)'
);

select is(
  (select in_cars from public.investor_position(current_setting('test.ravi_id')::uuid)),
  0::numeric,
  'W1: Ravi in_cars = 0 (no cars yet)'
);

select is(
  (select deposited from public.investor_position(current_setting('test.ravi_id')::uuid)),
  500000::numeric,
  'Ravi deposited = 5,00,000'
);

-- ============================================================
-- Test: investor_positions returns all investors
-- ============================================================
select is(
  (select count(*)::int from public.investor_positions()),
  2,
  'investor_positions returns 2 investors'
);

-- ============================================================
-- Test: investors_with_free_balance lists both
-- ============================================================
select is(
  (select count(*)::int from public.investors_with_free_balance()),
  2,
  'investors_with_free_balance returns 2 investors'
);

-- ============================================================
-- W1: Put Ravi in a car, check in_cars and free_balance
-- ============================================================
-- Need to create a car and contribution as superuser (contributions still writable until F4)
reset role;

-- Remove seeded company and insert with known test UUID
delete from public.car_contributions where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.ledger_entries where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.parties where kind = 'company' and deleted_at is null;

insert into public.parties (id, kind, name)
  values ('aaaaaaaa-0000-0000-0000-aaaaaaaaaaaa', 'company', 'Shift N GO');

insert into public.cars (id, kind, reg_no, make, model, year, purchase_price, status, purchased_on)
  values ('bbbb0001-0000-0000-0000-000000000001', 'investor_funded', 'KA-01', 'Test', 'Car1', 2024, 400000, 'Available', '2024-01-15');

-- Company puts 2,00,000, Ravi puts 2,00,000
insert into public.car_contributions (car_id, party_id, amount, date)
  values ('bbbb0001-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-aaaaaaaaaaaa', 200000, '2024-01-15');

insert into public.car_contributions (car_id, party_id, amount, date)
  values ('bbbb0001-0000-0000-0000-000000000001', current_setting('test.ravi_id')::uuid, 200000, '2024-01-15');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111"}';

select is(
  (select in_cars from public.investor_position(current_setting('test.ravi_id')::uuid)),
  200000::numeric,
  'W1: Ravi in_cars = 2,00,000 after car funding'
);

select is(
  (select free_balance from public.investor_position(current_setting('test.ravi_id')::uuid)),
  300000::numeric,
  'W1: Ravi free balance = 3,00,000 after car funding'
);

-- W1: Dropdown shows Ravi with 3,00,000 free and Meena with 1,00,000 free
select is(
  (select free_balance from public.investors_with_free_balance() where party_name = 'Ravi'),
  300000::numeric,
  'W1: dropdown shows Ravi with 3,00,000 free'
);

select is(
  (select free_balance from public.investors_with_free_balance() where party_name = 'Meena'),
  100000::numeric,
  'W1: dropdown shows Meena with 1,00,000 free'
);

-- ============================================================
-- Test: record_investor_deposit
-- ============================================================
select lives_ok(
  $$select public.record_investor_deposit(current_setting('test.ravi_id')::uuid, 50000, '2024-02-01', 'extra deposit')$$,
  'record_investor_deposit: Ravi adds 50,000'
);

select is(
  (select total_capital from public.investor_position(current_setting('test.ravi_id')::uuid)),
  550000::numeric,
  'Ravi total capital = 5,50,000 after extra deposit'
);

-- ============================================================
-- W8: Withdrawal tests
-- ============================================================
-- Ravi free = 5,50,000 - 2,00,000 = 3,50,000
select lives_ok(
  $$select public.record_investor_withdrawal(current_setting('test.ravi_id')::uuid, 100000, '2024-03-01', 'withdrawal test')$$,
  'W8: Ravi withdraws 1,00,000 (within free balance)'
);

select is(
  (select total_capital from public.investor_position(current_setting('test.ravi_id')::uuid)),
  450000::numeric,
  'W8: Ravi total capital = 4,50,000 after withdrawal'
);

-- Try to withdraw more than free balance
-- Ravi free = 4,50,000 - 2,00,000 = 2,50,000
select throws_ok(
  $$select public.record_investor_withdrawal(current_setting('test.ravi_id')::uuid, 300000, '2024-03-01', 'too much')$$,
  'withdrawal exceeds free balance (free: 250000.00)',
  'W8: withdrawal exceeding free balance is blocked'
);

-- ============================================================
-- Test: non-owner cannot call these functions
-- ============================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-9999-9999-9999-999999999999"}';

select throws_ok(
  $$select public.create_investor('Nobody', null, null, 0, '2024-01-01')$$,
  'not allowed',
  'non-owner: create_investor raises'
);

select throws_ok(
  $$select * from public.investor_positions()$$,
  'not allowed',
  'non-owner: investor_positions raises'
);

select * from finish();
rollback;
