begin;
select plan(27);

-- =========================================================
-- Schema checks
-- =========================================================
select ok(
  (select relrowsecurity from pg_class where relname = 'car_sales'),
  'car_sales has RLS enabled'
);
select ok(
  (select relrowsecurity from pg_class where relname = 'ledger_entries'),
  'ledger_entries has RLS enabled'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'car_sales' and policyname = 'owner_only'),
  'car_sales has owner_only policy'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'ledger_entries' and policyname = 'owner_only'),
  'ledger_entries has owner_only policy'
);
select ok(
  exists(select 1 from pg_proc where proname = 'record_car_sale'),
  'record_car_sale function exists'
);
select ok(
  exists(select 1 from pg_proc where proname = 'recompute_car_sale'),
  'recompute_car_sale function exists'
);

-- =========================================================
-- Test data setup
-- =========================================================
do $$
declare
  co uuid;
begin
  select id into co from parties where kind = 'company' and deleted_at is null;

  insert into parties (id, kind, name) values
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'investor', 'Investor A'),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'investor', 'Investor B');

  -- E1: Investor-funded, profit (50/50)
  insert into cars (id, kind, purchase_price, profit_pct_company, loss_pct_company, purchased_on)
    values ('e1000000-0000-0000-0000-000000000001', 'investor_funded', 1, 50, 50, '2024-01-01');
  insert into car_contributions (car_id, party_id, amount, date) values
    ('e1000000-0000-0000-0000-000000000001', co, 200000, '2024-01-01'),
    ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 300000, '2024-01-01');
  insert into car_expenses (car_id, paid_by_party_id, category, amount, date) values
    ('e1000000-0000-0000-0000-000000000001', co, 'repairs', 20000, '2024-02-01'),
    ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'transport', 10000, '2024-02-01');
  perform record_car_sale('e1000000-0000-0000-0000-000000000001', 600000, null, '2024-06-01');

  -- E2: Two investors, profit (60/40)
  insert into cars (id, kind, purchase_price, profit_pct_company, loss_pct_company, purchased_on)
    values ('e2000000-0000-0000-0000-000000000002', 'investor_funded', 1, 60, 60, '2024-01-01');
  insert into car_contributions (car_id, party_id, amount, date) values
    ('e2000000-0000-0000-0000-000000000002', co, 100000, '2024-01-01'),
    ('e2000000-0000-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 200000, '2024-01-01'),
    ('e2000000-0000-0000-0000-000000000002', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 100000, '2024-01-01');
  insert into car_expenses (car_id, paid_by_party_id, category, amount, date) values
    ('e2000000-0000-0000-0000-000000000002', co, 'RTO', 40000, '2024-02-01');
  perform record_car_sale('e2000000-0000-0000-0000-000000000002', 540000, null, '2024-06-01');

  -- E3: Loss inside balance (50/50)
  insert into cars (id, kind, purchase_price, profit_pct_company, loss_pct_company, purchased_on)
    values ('e3000000-0000-0000-0000-000000000003', 'investor_funded', 1, 50, 50, '2024-01-01');
  insert into car_contributions (car_id, party_id, amount, date) values
    ('e3000000-0000-0000-0000-000000000003', co, 200000, '2024-01-01'),
    ('e3000000-0000-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 200000, '2024-01-01');
  perform record_car_sale('e3000000-0000-0000-0000-000000000003', 360000, null, '2024-06-01');

  -- E4: Loss beyond investor balance (50/50)
  insert into cars (id, kind, purchase_price, profit_pct_company, loss_pct_company, purchased_on)
    values ('e4000000-0000-0000-0000-000000000004', 'investor_funded', 1, 50, 50, '2024-01-01');
  insert into car_contributions (car_id, party_id, amount, date) values
    ('e4000000-0000-0000-0000-000000000004', co, 300000, '2024-01-01'),
    ('e4000000-0000-0000-0000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 100000, '2024-01-01');
  perform record_car_sale('e4000000-0000-0000-0000-000000000004', 100000, null, '2024-06-01');

  -- E5: Company-owned (100/0)
  insert into cars (id, kind, purchase_price, profit_pct_company, loss_pct_company, purchased_on)
    values ('e5000000-0000-0000-0000-000000000005', 'company_owned', 500000, 100, 100, '2024-01-01');
  insert into car_contributions (car_id, party_id, amount, date) values
    ('e5000000-0000-0000-0000-000000000005', co, 500000, '2024-01-01');
  perform record_car_sale('e5000000-0000-0000-0000-000000000005', 580000, null, '2024-06-01');

  -- E6: Same setup as E1 but we will recompute after changing % to 60/40
  insert into cars (id, kind, purchase_price, profit_pct_company, loss_pct_company, purchased_on)
    values ('e6000000-0000-0000-0000-000000000006', 'investor_funded', 1, 50, 50, '2024-01-01');
  insert into car_contributions (car_id, party_id, amount, date) values
    ('e6000000-0000-0000-0000-000000000006', co, 200000, '2024-01-01'),
    ('e6000000-0000-0000-0000-000000000006', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 300000, '2024-01-01');
  insert into car_expenses (car_id, paid_by_party_id, category, amount, date) values
    ('e6000000-0000-0000-0000-000000000006', co, 'repairs', 20000, '2024-02-01'),
    ('e6000000-0000-0000-0000-000000000006', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'transport', 10000, '2024-02-01');
  perform record_car_sale('e6000000-0000-0000-0000-000000000006', 600000, null, '2024-06-01');

  -- Now change E6 to 60/40 and recompute
  update cars set profit_pct_company = 60, loss_pct_company = 40
    where id = 'e6000000-0000-0000-0000-000000000006';
  perform recompute_car_sale('e6000000-0000-0000-0000-000000000006');
end $$;

-- =========================================================
-- Helper: payout = sum of active ledger entries per party per car
-- =========================================================

-- E1: Company payout = 2,55,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e1000000-0000-0000-0000-000000000001'
     and party_id = (select id from parties where kind = 'company' and deleted_at is null)
     and deleted_at is null),
  255000.00::numeric,
  'E1: Company payout = 2,55,000'
);

-- E1: A payout = 3,45,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e1000000-0000-0000-0000-000000000001'
     and party_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
     and deleted_at is null),
  345000.00::numeric,
  'E1: Investor A payout = 3,45,000'
);

-- E1: Payouts sum to sale price
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e1000000-0000-0000-0000-000000000001' and deleted_at is null),
  600000.00::numeric,
  'E1: Payouts sum = sale price'
);

-- E2: Company payout = 2,00,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e2000000-0000-0000-0000-000000000002'
     and party_id = (select id from parties where kind = 'company' and deleted_at is null)
     and deleted_at is null),
  200000.00::numeric,
  'E2: Company payout = 2,00,000'
);

-- E2: A payout = 2,26,666.67
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e2000000-0000-0000-0000-000000000002'
     and party_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
     and deleted_at is null),
  226666.67::numeric,
  'E2: Investor A payout = 2,26,666.67'
);

-- E2: B payout = 1,13,333.33
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e2000000-0000-0000-0000-000000000002'
     and party_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
     and deleted_at is null),
  113333.33::numeric,
  'E2: Investor B payout = 1,13,333.33'
);

-- E2: Payouts sum to sale price
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e2000000-0000-0000-0000-000000000002' and deleted_at is null),
  540000.00::numeric,
  'E2: Payouts sum = sale price'
);

-- E3: Company payout = 1,80,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e3000000-0000-0000-0000-000000000003'
     and party_id = (select id from parties where kind = 'company' and deleted_at is null)
     and deleted_at is null),
  180000.00::numeric,
  'E3: Company payout = 1,80,000'
);

-- E3: A payout = 1,80,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e3000000-0000-0000-0000-000000000003'
     and party_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
     and deleted_at is null),
  180000.00::numeric,
  'E3: Investor A payout = 1,80,000'
);

-- E3: Payouts sum
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e3000000-0000-0000-0000-000000000003' and deleted_at is null),
  360000.00::numeric,
  'E3: Payouts sum = sale price'
);

-- E4: Company payout = 1,00,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e4000000-0000-0000-0000-000000000004'
     and party_id = (select id from parties where kind = 'company' and deleted_at is null)
     and deleted_at is null),
  100000.00::numeric,
  'E4: Company payout = 1,00,000'
);

-- E4: A payout = 0
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e4000000-0000-0000-0000-000000000004'
     and party_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
     and deleted_at is null),
  0.00::numeric,
  'E4: Investor A payout = 0 (balance never negative)'
);

-- E4: Payouts sum
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e4000000-0000-0000-0000-000000000004' and deleted_at is null),
  100000.00::numeric,
  'E4: Payouts sum = sale price'
);

-- E4: loss_absorbed entry exists for company
select ok(
  exists(
    select 1 from ledger_entries
    where car_id = 'e4000000-0000-0000-0000-000000000004'
      and party_id = (select id from parties where kind = 'company' and deleted_at is null)
      and type = 'loss_absorbed'
      and deleted_at is null
  ),
  'E4: Company has loss_absorbed entry'
);

-- E5: Company payout = 5,80,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e5000000-0000-0000-0000-000000000005'
     and party_id = (select id from parties where kind = 'company' and deleted_at is null)
     and deleted_at is null),
  580000.00::numeric,
  'E5: Company payout = 5,80,000'
);

-- E5: Payouts sum
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e5000000-0000-0000-0000-000000000005' and deleted_at is null),
  580000.00::numeric,
  'E5: Payouts sum = sale price'
);

-- E6: After recompute with 60/40, company profit = 42,000
-- Company payout = 2,20,000 + 42,000 = 2,62,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e6000000-0000-0000-0000-000000000006'
     and party_id = (select id from parties where kind = 'company' and deleted_at is null)
     and deleted_at is null),
  262000.00::numeric,
  'E6: Company payout after recompute = 2,62,000'
);

-- E6: A payout = 3,10,000 + 28,000 = 3,38,000
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e6000000-0000-0000-0000-000000000006'
     and party_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
     and deleted_at is null),
  338000.00::numeric,
  'E6: Investor A payout after recompute = 3,38,000'
);

-- E6: Payouts sum after recompute
select is(
  (select sum(amount) from ledger_entries
   where car_id = 'e6000000-0000-0000-0000-000000000006' and deleted_at is null),
  600000.00::numeric,
  'E6: Payouts sum = sale price after recompute'
);

-- E6: Version incremented
select is(
  (select version from car_sales
   where car_id = 'e6000000-0000-0000-0000-000000000006' and deleted_at is null),
  2,
  'E6: Sale version = 2 after recompute'
);

-- E6: Old entries are soft-deleted (audit preserved)
select ok(
  (select count(*) from ledger_entries
   where car_id = 'e6000000-0000-0000-0000-000000000006' and deleted_at is not null) > 0,
  'E6: Old ledger entries soft-deleted'
);

-- E6: Re-running recompute gives same result as fresh
-- (checks rule: "Re-running after a % edit gives the same result as a fresh run")
-- Already verified by payout checks above

select * from finish();
rollback;
