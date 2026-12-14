begin;
select plan(24);

-- ============================================================
-- Schema checks
-- ============================================================

-- T1: statement_lines has RLS
select ok(
  (select relrowsecurity from pg_class where relname = 'statement_lines'),
  'statement_lines has RLS enabled'
);

-- T2: statement_lines select-only policy
select ok(
  exists(select 1 from pg_policies where tablename = 'statement_lines' and policyname = 'owner_select_only'),
  'statement_lines has owner_select_only policy'
);

-- T3: create_statement exists
select ok(
  exists(select 1 from pg_proc where proname = 'create_statement'),
  'create_statement function exists'
);

-- T4: investor_report exists
select ok(
  exists(select 1 from pg_proc where proname = 'investor_report'),
  'investor_report function exists'
);

-- T5-6: statements has opening/closing columns
select ok(
  exists(select 1 from information_schema.columns
    where table_name = 'statements' and column_name = 'opening_total_capital'),
  'statements has opening_total_capital column'
);
select ok(
  exists(select 1 from information_schema.columns
    where table_name = 'statements' and column_name = 'closing_total_capital'),
  'statements has closing_total_capital column'
);

-- ============================================================
-- Setup: Ravi deposits 5,00,000 on Jan 1.
-- Car KA-01: cost 4,20,000, sold Jan 20 for 5,00,000 → profit 80,000.
-- Ravi profit share = 40,000, company = 40,000.
-- ============================================================

-- We need savepoint-friendly variables via temp table
create temp table _test_ids (key text primary key, val uuid) on commit drop;

do $$
declare
  co_id   uuid;
  ravi_id uuid;
  car_id  uuid;
begin
  select id into co_id from parties where kind = 'company' and deleted_at is null limit 1;

  ravi_id := (select create_investor('Ravi Stmt', null, 500000, '2025-01-01'));
  insert into _test_ids values ('ravi', ravi_id), ('co', co_id);

  car_id := (select create_car(
    p_reg_no := 'KA-01-STMT',
    p_purchase_price := 400000,
    p_purchased_on := '2025-01-05',
    p_contributions := jsonb_build_array(
      jsonb_build_object('party_id', co_id, 'amount', 210000),
      jsonb_build_object('party_id', ravi_id, 'amount', 210000)
    )
  ));
  insert into _test_ids values ('car', car_id);

  perform add_car_expense(car_id, co_id, 15000, '2025-01-10', 'repairs', null);
  perform add_car_expense(car_id, ravi_id, 5000, '2025-01-10', 'RTO', null);

  -- Sell: profit 80K, Ravi 40K, company 40K
  perform record_car_sale(
    p_car_id := car_id,
    p_sale_price := 500000,
    p_sold_on := '2025-01-20',
    p_buyer := 'Buyer Jan',
    p_shares := jsonb_build_array(
      jsonb_build_object('party_id', ravi_id, 'amount', 40000),
      jsonb_build_object('party_id', co_id, 'amount', 40000)
    )
  );
end $$;

-- ============================================================
-- Create and approve January statement
-- ============================================================

do $$
declare
  ravi_id uuid;
  stmt_id uuid;
begin
  select val into ravi_id from _test_ids where key = 'ravi';
  stmt_id := (select create_statement(ravi_id, '2025-01-01', '2025-01-31'));
  insert into _test_ids values ('stmt_jan', stmt_id);
  perform approve_statement(stmt_id);
end $$;

-- T7: Jan statement is approved
select is(
  (select status from statements where id = (select val from _test_ids where key = 'stmt_jan')),
  'approved',
  'January statement is approved'
);

-- T8: opening_total_capital = 0
select is(
  (select opening_total_capital from statements where id = (select val from _test_ids where key = 'stmt_jan')),
  0::numeric,
  'Jan opening total capital = 0'
);

-- T9: closing_total_capital = 540000 (deposit 500K + profit_share 40K)
select is(
  (select closing_total_capital from statements where id = (select val from _test_ids where key = 'stmt_jan')),
  540000.00::numeric,
  'Jan closing total capital = 540000'
);

-- T10: statement_lines count = 2 (deposit + profit_share)
select is(
  (select count(*)::int from statement_lines where statement_id = (select val from _test_ids where key = 'stmt_jan')),
  2,
  'Jan statement has 2 frozen lines'
);

-- T11: statement_lines sum = 540000
select is(
  (select sum(amount) from statement_lines where statement_id = (select val from _test_ids where key = 'stmt_jan')),
  540000.00::numeric,
  'Jan frozen lines sum = 540000'
);

-- ============================================================
-- Edit sale in February: Ravi 30K, company 50K
-- edit_car_sale posts reversals dated today and new entries dated today
-- ============================================================

-- Set the transaction date to February for the edit
do $$
declare
  car_id  uuid;
  ravi_id uuid;
  co_id   uuid;
begin
  select val into car_id from _test_ids where key = 'car';
  select val into ravi_id from _test_ids where key = 'ravi';
  select val into co_id from _test_ids where key = 'co';

  perform edit_car_sale(
    p_car_id := car_id,
    p_sale_price := 500000,
    p_sold_on := '2025-01-20',
    p_buyer := 'Buyer Jan',
    p_shares := jsonb_build_array(
      jsonb_build_object('party_id', ravi_id, 'amount', 30000),
      jsonb_build_object('party_id', co_id, 'amount', 50000)
    )
  );
end $$;

-- ============================================================
-- T12-13: Approved January statement is UNCHANGED after edit
-- ============================================================

-- T12: Jan closing still 540000
select is(
  (select closing_total_capital from statements where id = (select val from _test_ids where key = 'stmt_jan')),
  540000.00::numeric,
  'Jan closing unchanged after Feb edit'
);

-- T13: Jan lines count still 2
select is(
  (select count(*)::int from statement_lines where statement_id = (select val from _test_ids where key = 'stmt_jan')),
  2,
  'Jan lines count unchanged after edit'
);

-- ============================================================
-- T14-18: Create and approve February statement (shows adjustment)
-- ============================================================

do $$
declare
  ravi_id uuid;
  stmt_id uuid;
begin
  select val into ravi_id from _test_ids where key = 'ravi';
  stmt_id := (select create_statement(ravi_id, '2025-02-01', '2025-02-28'));
  insert into _test_ids values ('stmt_feb', stmt_id);
  perform approve_statement(stmt_id);
end $$;

-- T14: Feb opening = Jan closing = 540000
select is(
  (select opening_total_capital from statements where id = (select val from _test_ids where key = 'stmt_feb')),
  540000.00::numeric,
  'Feb opening = 540000 (= Jan closing)'
);

-- T15: Feb lines sum = -10000 (reversal -40000 + new +30000)
select is(
  (select sum(amount) from statement_lines where statement_id = (select val from _test_ids where key = 'stmt_feb')),
  (-10000.00)::numeric,
  'Feb lines sum = -10000 (adjustment)'
);

-- T16: Feb closing = 530000
select is(
  (select closing_total_capital from statements where id = (select val from _test_ids where key = 'stmt_feb')),
  530000.00::numeric,
  'Feb closing = 530000'
);

-- T17: Feb has 2 lines (reversal + new profit_share for Ravi)
select is(
  (select count(*)::int from statement_lines where statement_id = (select val from _test_ids where key = 'stmt_feb')),
  2,
  'Feb statement has 2 lines (reversal + new)'
);

-- T18: One line is negative (reversal) and one is positive (new share)
select ok(
  exists(select 1 from statement_lines
    where statement_id = (select val from _test_ids where key = 'stmt_feb')
      and amount < 0),
  'Feb has a reversal line (negative amount)'
);

-- ============================================================
-- T19-22: investor_report function
-- ============================================================

-- T19: Jan report opening = 0
select is(
  ((select investor_report(
    (select val from _test_ids where key = 'ravi'),
    '2025-01-01', '2025-01-31'
  ))->>'opening_total_capital')::numeric,
  0::numeric,
  'investor_report Jan opening = 0'
);

-- T20: Jan report deposited = 500000
select is(
  ((select investor_report(
    (select val from _test_ids where key = 'ravi'),
    '2025-01-01', '2025-01-31'
  ))->>'deposited')::numeric,
  500000::numeric,
  'investor_report Jan deposited = 500000'
);

-- T21: Jan report profit = 40000 (original sale in Jan)
select is(
  ((select investor_report(
    (select val from _test_ids where key = 'ravi'),
    '2025-01-01', '2025-01-31'
  ))->>'profit')::numeric,
  40000::numeric,
  'investor_report Jan profit = 40000'
);

-- T22: All-time closing = 530000
select is(
  ((select investor_report(
    (select val from _test_ids where key = 'ravi'),
    '2025-01-01', '2025-12-31'
  ))->>'closing_total_capital')::numeric,
  530000::numeric,
  'investor_report all-time closing = 530000'
);

-- T23: All-time in_cars = 0 (car sold)
select is(
  ((select investor_report(
    (select val from _test_ids where key = 'ravi'),
    '2025-01-01', '2025-12-31'
  ))->>'in_cars')::numeric,
  0::numeric,
  'investor_report all-time in_cars = 0'
);

-- T24: Non-owner blocked
select throws_ok(
  $$select create_statement('00000000-0000-0000-0000-000000000000', '2025-01-01', '2025-01-31')$$,
  '42501',
  'not allowed',
  'create_statement blocked for non-owner'
);

select * from finish();
rollback;
