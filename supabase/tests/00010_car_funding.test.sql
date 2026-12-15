begin;
select plan(25);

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
-- Setup: create owner and authenticate
-- ============================================================
insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-000000000010'::uuid, 'owner10@test.com', '{}');
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000010'::uuid);

-- Remove seeded company as superuser (transaction will rollback)
delete from public.car_contributions where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.ledger_entries where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.parties where kind = 'company' and deleted_at is null;

-- Company party with known test UUID
insert into public.parties (id, kind, name)
  values ('c0000000-0000-0000-0000-000000000010'::uuid, 'company', 'Shift N Go');

-- Set role to authenticated owner
-- company money needs capital (docs/plans/capital.md)
insert into public.capital_entries (entry_date, amount, category, reason, source_label, note) values ('2025-01-01', 10000000, 'deposit', 'owner_funds', 'test seed', 'test seed');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000010"}';

-- ============================================================
-- Create investors with deposits (uses F3 functions)
-- W1 starting point: Ravi 5,00,000 and Meena 1,00,000
-- ============================================================
select ok(
  public.create_investor('Ravi', null, null, 500000, '2025-01-01') is not null,
  'Ravi created with 5,00,000 deposit'
);

-- Get Ravi's party_id
select ok(
  (select id from parties where name = 'Ravi') is not null,
  'Ravi party exists'
);

select ok(
  public.create_investor('Meena', null, null, 100000, '2025-01-01') is not null,
  'Meena created with 1,00,000 deposit'
);

-- ============================================================
-- Test 4: create_car with company + investor funding (W1)
-- Car KA-01 bought for 4,00,000. Company 2,00,000, Ravi 2,00,000.
-- ============================================================
select ok(
  public.create_car(
    '{"reg_no":"KA-01","make":"Honda","model":"City","year":2020,"purchase_price":400000,"purchased_on":"2025-01-15"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000010', 'amount', 200000),
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 200000)
    )
  ) is not null,
  'W1: car KA-01 created with company 2L + Ravi 2L funding'
);

-- Test 5: car is investor_funded
select is(
  (select kind from cars where reg_no = 'KA-01'),
  'investor_funded',
  'car kind is investor_funded when investor contributes'
);

-- Test 6: 2 contributions created
select is(
  (select count(*)::int from car_contributions where car_id = (select id from cars where reg_no = 'KA-01') and deleted_at is null),
  2,
  'two contributions created for KA-01'
);

-- Test 7: Ravi free balance is now 3,00,000
select is(
  (select free_balance from public.investor_position((select id from parties where name = 'Ravi')) limit 1),
  300000::numeric,
  'W1: Ravi free balance = 3,00,000 after funding car'
);

-- ============================================================
-- Test 8: W1 — block over free balance
-- Ravi tries 3,50,000 on new car → blocked
-- ============================================================
select throws_like(
  format(
    'select public.create_car(
       ''{"reg_no":"KA-02","purchase_price":350000,"purchased_on":"2025-01-20"}''::jsonb,
       jsonb_build_array(
         jsonb_build_object(''party_id'', %L, ''amount'', 350000)
       ))',
    (select id from parties where name = 'Ravi')
  ),
  'Ravi has only%',
  'W1: Ravi blocked at 3,50,000 (only 3,00,000 free)'
);

-- ============================================================
-- Test 9: funding must sum to purchase price
-- ============================================================
select throws_like(
  format(
    'select public.create_car(
       ''{"reg_no":"KA-03","purchase_price":300000,"purchased_on":"2025-01-20"}''::jsonb,
       jsonb_build_array(
         jsonb_build_object(''party_id'', ''c0000000-0000-0000-0000-000000000010'', ''amount'', 100000)
       ))'
  ),
  'funding%',
  'funding that does not sum to purchase price is blocked'
);

-- ============================================================
-- Test 10: company-only car is company_owned
-- ============================================================
select ok(
  public.create_car(
    '{"reg_no":"KA-04","purchase_price":100000,"purchased_on":"2025-02-01"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000010', 'amount', 100000)
    )
  ) is not null,
  'company-only car created'
);

select is(
  (select kind from cars where reg_no = 'KA-04'),
  'company_owned',
  'company-only car kind is company_owned'
);

-- ============================================================
-- Test 12: add_car_expense by investor reduces free balance
-- W2: Ravi pays 5,000 RTO on KA-01
-- ============================================================
select ok(
  public.add_car_expense(
    (select id from cars where reg_no = 'KA-01'),
    (select id from parties where name = 'Ravi'),
    'RTO',
    5000,
    '2025-01-20'
  ) is not null,
  'W2: Ravi pays 5,000 RTO on KA-01'
);

select is(
  (select free_balance from public.investor_position((select id from parties where name = 'Ravi')) limit 1),
  295000::numeric,
  'W2: Ravi free balance = 2,95,000 after RTO expense'
);

-- Test 14: add_car_expense by company
select ok(
  public.add_car_expense(
    (select id from cars where reg_no = 'KA-01'),
    'c0000000-0000-0000-0000-000000000010'::uuid,
    'Repairs',
    15000,
    '2025-01-18'
  ) is not null,
  'W2: company pays 15,000 repairs on KA-01'
);

-- ============================================================
-- Test 15: add_car_contribution with free-balance check
-- ============================================================
select throws_like(
  format(
    'select public.add_car_contribution(
       (select id from cars where reg_no = ''KA-04''),
       %L,
       400000)',
    (select id from parties where name = 'Ravi')
  ),
  'Ravi has only%',
  'add_car_contribution blocks investor over free balance'
);

-- ============================================================
-- Test 16: investors_with_free_balance shows correct values for dropdown
-- ============================================================
select ok(
  (select count(*)::int from public.investors_with_free_balance()) >= 2,
  'dropdown shows Ravi and Meena with free balance'
);

-- ============================================================
-- Test 17: update_car_contribution
-- ============================================================
select lives_ok(
  format(
    'select public.update_car_contribution(%L, 210000)',
    (select id from car_contributions
       where car_id = (select id from cars where reg_no = 'KA-01')
         and party_id = (select id from parties where name = 'Ravi')
         and deleted_at is null
       limit 1)
  ),
  'update_car_contribution succeeds within free balance'
);

-- Test 18: Ravi free drops by 10K
select is(
  (select free_balance from public.investor_position((select id from parties where name = 'Ravi')) limit 1),
  285000::numeric,
  'Ravi free = 2,85,000 after contribution increased by 10K'
);

-- ============================================================
-- Test 19: remove_car_contribution
-- Remove company contribution from KA-04
-- ============================================================
select lives_ok(
  format(
    'select public.remove_car_contribution(%L)',
    (select id from car_contributions
       where car_id = (select id from cars where reg_no = 'KA-04')
         and deleted_at is null
       limit 1)
  ),
  'remove_car_contribution succeeds on unsold car'
);

-- ============================================================
-- Tests 20-22: edits blocked on a sold car
-- Mark KA-04 as Sold via sale function path
-- ============================================================
-- Use app.in_sale_fn to simulate sale function updating car status
set local "app.in_sale_fn" = 'true';
update cars set status = 'Sold', updated_at = now()
  where reg_no = 'KA-04';
reset "app.in_sale_fn";

select throws_like(
  format(
    'select public.add_car_contribution(
       (select id from cars where reg_no = ''KA-04''),
       ''c0000000-0000-0000-0000-000000000010'',
       50000)'
  ),
  '%sold%',
  'add_car_contribution blocked on sold car'
);

select throws_like(
  format(
    'select public.add_car_expense(
       (select id from cars where reg_no = ''KA-04''),
       ''c0000000-0000-0000-0000-000000000010'',
       ''Polish'',
       5000)'
  ),
  '%sold%',
  'add_car_expense blocked on sold car'
);

-- Test 22: protect_car_fields trigger blocks changing purchase_price
select throws_like(
  'update cars set purchase_price = 999999 where reg_no = ''KA-01''',
  'purchase_price cannot be changed%',
  'trigger blocks changing purchase_price'
);

-- ============================================================
-- Test 23: protect_car_fields trigger blocks setting Sold from client
-- ============================================================
select throws_ok(
  'update cars set status = ''Sold'' where reg_no = ''KA-01''',
  null,
  'sold status can only be changed by sale functions',
  'trigger blocks setting Sold status directly'
);

-- ============================================================
-- Test 24: non-owner cannot call create_car
-- ============================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-0000-0000-000000000099"}';

select throws_ok(
  'select public.create_car(
     ''{"reg_no":"XX","purchase_price":100,"purchased_on":"2025-01-01"}''::jsonb,
     ''[{"party_id":"c0000000-0000-0000-0000-000000000010","amount":100}]''::jsonb
   )',
  '42501',
  'not allowed',
  'non-owner cannot call create_car'
);

-- Test 25: non-owner cannot call add_car_expense
select throws_ok(
  format(
    'select public.add_car_expense(
       (select id from cars where reg_no = ''KA-01''),
       ''c0000000-0000-0000-0000-000000000010'',
       ''Test'',
       100)'
  ),
  '42501',
  'not allowed',
  'non-owner cannot call add_car_expense'
);

select * from finish();
rollback;
