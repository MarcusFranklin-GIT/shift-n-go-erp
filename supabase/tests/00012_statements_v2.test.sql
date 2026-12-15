begin;
select plan(24);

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
-- Setup: auth user, owner, company party, investor, car, sale
-- ============================================================

insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-000000000012'::uuid, 'owner12@test.com', '{}');
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000012'::uuid);

-- reuse the company party if there is one (the database may hold real data)
insert into public.parties (id, kind, name)
  select 'c0000000-0000-0000-0000-000000000012'::uuid, 'company', 'Shift N Go'
  where not exists (select 1 from public.parties where kind = 'company' and deleted_at is null);
select set_config('t.co', (select id::text from public.parties where kind = 'company' and deleted_at is null), true);

-- company money needs capital (docs/plans/capital.md)
insert into public.capital_entries (entry_date, amount, category, reason, source_label, note) values ('2025-01-01', 10000000, 'deposit', 'owner_funds', 'test seed', 'test seed');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000012"}';

-- today in India: edits of an approved sale are dated today
select set_config('t.today', ((now() at time zone 'Asia/Kolkata')::date)::text, true);

create temp table _test_ids (key text primary key, val uuid) on commit drop;

do $$
declare
  co_id   uuid := current_setting('t.co')::uuid;
  ravi_id uuid;
  car_id  uuid;
begin
  ravi_id := (select create_investor('Ravi Stmt', null, null, 500000, '2025-01-01'));
  insert into _test_ids values ('ravi', ravi_id), ('co', co_id);

  car_id := (select create_car(
    jsonb_build_object(
      'reg_no', 'KA-01-STMT',
      'purchase_price', 400000,
      'purchased_on', '2025-01-05'
    ),
    jsonb_build_array(
      jsonb_build_object('party_id', co_id, 'amount', 200000),
      jsonb_build_object('party_id', ravi_id, 'amount', 200000)
    )
  ));
  insert into _test_ids values ('car', car_id);

  perform add_car_expense(car_id, co_id, 'repairs', 15000, '2025-01-10');
  perform add_car_expense(car_id, ravi_id, 'RTO', 5000, '2025-01-10');

  perform record_car_sale(
    car_id, 500000, '2025-01-20', 'Buyer Jan',
    jsonb_build_array(
      jsonb_build_object('party_id', ravi_id, 'amount', 40000),
      jsonb_build_object('party_id', co_id, 'amount', 40000)
    )
  );
end $$;
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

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
-- Edit sale later (today): Ravi 30K, company 50K
-- ============================================================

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
    car_id, 500000, '2025-01-20', 'Buyer Jan',
    jsonb_build_array(
      jsonb_build_object('party_id', ravi_id, 'amount', 30000),
      jsonb_build_object('party_id', co_id, 'amount', 50000)
    )
  );
end $$;
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

-- T12: Jan closing still 540000
select is(
  (select closing_total_capital from statements where id = (select val from _test_ids where key = 'stmt_jan')),
  540000.00::numeric,
  'Jan closing unchanged after later edit'
);

-- T13: Jan lines count still 2
select is(
  (select count(*)::int from statement_lines where statement_id = (select val from _test_ids where key = 'stmt_jan')),
  2,
  'Jan lines count unchanged after edit'
);

-- ============================================================
-- T14-18: Create and approve the next statement (1 February to today)
-- ============================================================

do $$
declare
  ravi_id uuid;
  stmt_id uuid;
begin
  select val into ravi_id from _test_ids where key = 'ravi';
  stmt_id := (select create_statement(ravi_id, '2025-02-01', current_setting('t.today')::date));
  insert into _test_ids values ('stmt_feb', stmt_id);
  perform approve_statement(stmt_id);
end $$;

-- T14: opening = the approved January closing
select is(
  (select opening_total_capital from statements where id = (select val from _test_ids where key = 'stmt_feb')),
  540000.00::numeric,
  'next opening = approved Jan closing 540000'
);

-- T15: the edit lands here: -40000 + 30000
select is(
  coalesce((select sum(amount) from statement_lines where statement_id = (select val from _test_ids where key = 'stmt_feb')), 0::numeric),
  -10000.00::numeric,
  'next statement lines sum = -10000'
);

-- T16: closing
select is(
  (select closing_total_capital from statements where id = (select val from _test_ids where key = 'stmt_feb')),
  530000.00::numeric,
  'next closing = 530000'
);

-- T17: exactly the reversal and the new share
select is(
  (select string_agg(amount::text, ', ' order by amount) from statement_lines
    where statement_id = (select val from _test_ids where key = 'stmt_feb')),
  '-40000.00, 30000.00',
  'next statement has the reversal and the new share'
);

-- T18: Net profit_share for Ravi = 30000 (40K - 40K + 30K)
select is(
  (select coalesce(sum(le.amount), 0) from public.ledger_entries le
   where le.party_id = (select val from _test_ids where key = 'ravi')
     and le.type = 'profit_share' and le.deleted_at is null),
  30000.00::numeric,
  'Net profit_share after edit = 30000'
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

-- T21: Jan report profit stays 40000 (the edit is dated today)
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
    '2025-01-01', current_setting('t.today')::date
  ))->>'closing_total_capital')::numeric,
  530000::numeric,
  'investor_report all-time closing = 530000'
);

-- T23: All-time in_cars = 0 (car sold)
select is(
  ((select investor_report(
    (select val from _test_ids where key = 'ravi'),
    '2025-01-01', current_setting('t.today')::date
  ))->>'in_cars')::numeric,
  0::numeric,
  'investor_report all-time in_cars = 0'
);

-- T24: Non-owner blocked
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-0000-0000-000000000099"}';

select throws_ok(
  $$select create_statement('00000000-0000-0000-0000-000000000000', '2025-01-01', '2025-01-31')$$,
  '42501',
  'not allowed',
  'create_statement blocked for non-owner'
);

select * from finish();
rollback;
