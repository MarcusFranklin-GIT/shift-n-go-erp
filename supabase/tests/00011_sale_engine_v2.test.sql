begin;
select plan(29);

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
-- Setup
-- ============================================================
insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-000000000011'::uuid, 'owner11@test.com', '{}');
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000011'::uuid);

-- Remove seeded company as superuser (transaction will rollback)
delete from public.car_contributions where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.ledger_entries where party_id = (select id from public.parties where kind = 'company' and deleted_at is null);
delete from public.parties where kind = 'company' and deleted_at is null;

-- Company with known test UUID
insert into public.parties (id, kind, name)
  values ('c0000000-0000-0000-0000-000000000011'::uuid, 'company', 'Shift N Go');

-- company money needs capital (docs/plans/capital.md)
insert into public.capital_entries (entry_date, amount, category, reason, source_label, note) values ('2025-01-01', 10000000, 'deposit', 'owner_funds', 'test seed', 'test seed');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000011"}';

-- Ravi: 5,00,000 deposit
select ok(
  public.create_investor('Ravi', null, null, 500000, '2025-01-01') is not null,
  'setup: Ravi created'
);
-- Meena: 1,00,000 deposit
select ok(
  public.create_investor('Meena', null, null, 100000, '2025-01-01') is not null,
  'setup: Meena created'
);

-- ============================================================
-- W2: Profit 50/50 typed by hand
-- Car KA-01: price 4,00,000. Company 2,00,000, Ravi 2,00,000.
-- Expenses: company 15,000 repairs, Ravi 5,000 RTO.
-- Cost = 4,20,000. Sold 5,00,000. Profit 80,000.
-- Shares: Ravi 40,000, company 40,000.
-- ============================================================
select ok(
  public.create_car(
    '{"reg_no":"KA-01","purchase_price":400000,"purchased_on":"2025-01-15"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 200000),
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 200000)
    )
  ) is not null,
  'W2: car KA-01 created'
);

select ok(
  public.add_car_expense((select id from cars where reg_no = 'KA-01'), 'c0000000-0000-0000-0000-000000000011', 'Repairs', 15000, '2025-01-18') is not null,
  'W2: company pays 15K repairs'
);
select ok(
  public.add_car_expense((select id from cars where reg_no = 'KA-01'), (select id from parties where name = 'Ravi'), 'RTO', 5000, '2025-01-20') is not null,
  'W2: Ravi pays 5K RTO'
);

-- Test 6: preview returns correct cost and result
select is(
  (public.preview_car_sale(
    (select id from cars where reg_no = 'KA-01'),
    500000,
    jsonb_build_array(
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 40000),
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 40000)
    )
  )->>'cost')::numeric,
  420000::numeric,
  'W2: preview cost = 4,20,000'
);

-- Test 7: preview has no errors
select is(
  jsonb_array_length(
    public.preview_car_sale(
      (select id from cars where reg_no = 'KA-01'),
      500000,
      jsonb_build_array(
        jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 40000),
        jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 40000)
      )
    )->'errors'
  ),
  0,
  'W2: preview has no errors'
);

-- Test 8: record the sale
select ok(
  public.record_car_sale(
    (select id from cars where reg_no = 'KA-01'),
    500000,
    '2025-02-01',
    'Buyer A',
    jsonb_build_array(
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 40000),
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 40000)
    )
  ) is not null,
  'W2: sale recorded'
);
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

-- Test 9: Ravi profit_share = +40,000
select is(
  (select sum(amount) from ledger_entries
    where party_id = (select id from parties where name = 'Ravi')
      and car_id = (select id from cars where reg_no = 'KA-01')
      and type = 'profit_share' and deleted_at is null),
  40000::numeric,
  'W2: Ravi profit_share = +40,000'
);

-- Test 10: Ravi total_capital = 5,40,000
select is(
  (select total_capital from public.investor_position((select id from parties where name = 'Ravi')) limit 1),
  540000::numeric,
  'W2: Ravi total capital = 5,40,000'
);

-- Test 11: Ravi free = 5,40,000 (nothing in cars)
select is(
  (select free_balance from public.investor_position((select id from parties where name = 'Ravi')) limit 1),
  540000::numeric,
  'W2: Ravi free balance = 5,40,000'
);

-- ============================================================
-- W4: Two investors and company
-- Car TN-09: price 6,00,000. Company 2,00,000, Ravi 3,00,000, Meena 1,00,000.
-- No expenses. Sold 6,90,000. Profit 90,000.
-- Shares: Ravi 30,000, Meena 15,000, company 45,000.
-- ============================================================
select ok(
  public.create_car(
    '{"reg_no":"TN-09","purchase_price":600000,"purchased_on":"2025-02-01"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 200000),
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 300000),
      jsonb_build_object('party_id', (select id from parties where name = 'Meena'), 'amount', 100000)
    )
  ) is not null,
  'W4: car TN-09 created'
);

select ok(
  public.record_car_sale(
    (select id from cars where reg_no = 'TN-09'),
    690000,
    '2025-03-01',
    null,
    jsonb_build_array(
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 30000),
      jsonb_build_object('party_id', (select id from parties where name = 'Meena'), 'amount', 15000),
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 45000)
    )
  ) is not null,
  'W4: sale recorded'
);
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

-- Test 14: sum of profit_shares = 90,000 (the profit)
select is(
  (select sum(amount) from ledger_entries
    where car_id = (select id from cars where reg_no = 'TN-09')
      and type = 'profit_share' and deleted_at is null),
  90000::numeric,
  'W4: sum of profit shares = 90,000'
);

-- ============================================================
-- W4 error case: share > total profit
-- ============================================================
select ok(
  jsonb_array_length(
    public.preview_car_sale(
      (select id from cars where reg_no = 'TN-09'),
      690000,
      jsonb_build_array(
        jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 100000),
        jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 0)
      )
    )->'errors'
  ) > 0,
  'W4: share > profit triggers error in preview'
);

-- ============================================================
-- W5: Loss split equally
-- Car KA-05: price 4,20,000. Company 2,10,000, Ravi 2,10,000.
-- Sold 3,90,000. Loss 30,000. Ravi 15,000, company 15,000.
-- ============================================================
select ok(
  public.create_car(
    '{"reg_no":"KA-05","purchase_price":420000,"purchased_on":"2025-03-01"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 210000),
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 210000)
    )
  ) is not null,
  'W5: car KA-05 created'
);

select ok(
  public.record_car_sale(
    (select id from cars where reg_no = 'KA-05'),
    390000,
    '2025-04-01',
    null,
    jsonb_build_array(
      jsonb_build_object('party_id', (select id from parties where name = 'Ravi'), 'amount', 15000),
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 15000)
    )
  ) is not null,
  'W5: loss sale recorded'
);
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

-- Test 19: Ravi loss_share = -15,000
select is(
  (select sum(amount) from ledger_entries
    where party_id = (select id from parties where name = 'Ravi')
      and car_id = (select id from cars where reg_no = 'KA-05')
      and type = 'loss_share' and deleted_at is null),
  -15000::numeric,
  'W5: Ravi loss_share = -15,000'
);

-- ============================================================
-- W6: Loss blocked — total capital would go negative
-- Meena: total_capital = 1,15,000 (100K deposit + 15K profit from TN-09).
-- Car MH-12: price 4,00,000. Company 3,00,000, Meena 1,00,000.
-- Sold 2,50,000. Loss 1,50,000.
-- Dealer types Meena 1,20,000 → blocked (total_capital would be -5,000)
-- ============================================================
select ok(
  public.create_car(
    '{"reg_no":"MH-12","purchase_price":400000,"purchased_on":"2025-04-01"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 300000),
      jsonb_build_object('party_id', (select id from parties where name = 'Meena'), 'amount', 100000)
    )
  ) is not null,
  'W6: car MH-12 created'
);

-- Test 21: preview with Meena 1,20,000 has errors
select ok(
  jsonb_array_length(
    public.preview_car_sale(
      (select id from cars where reg_no = 'MH-12'),
      250000,
      jsonb_build_array(
        jsonb_build_object('party_id', (select id from parties where name = 'Meena'), 'amount', 120000),
        jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 30000)
      )
    )->'errors'
  ) > 0,
  'W6: Meena 1,20,000 blocked — total capital would go negative'
);

-- Test 22: record with Meena 1,20,000 raises
select throws_like(
  format(
    'select public.record_car_sale(
       (select id from cars where reg_no = ''MH-12''),
       250000, ''2025-05-01'', null,
       jsonb_build_array(
         jsonb_build_object(''party_id'', %L, ''amount'', 120000),
         jsonb_build_object(''party_id'', ''c0000000-0000-0000-0000-000000000011'', ''amount'', 30000)
       ))',
    (select id from parties where name = 'Meena')
  ),
  '%total capital would go below zero%',
  'W6: record blocked — Meena total capital would go negative'
);

-- Test 23: Meena 1,00,000 + company 50,000 works
select ok(
  public.record_car_sale(
    (select id from cars where reg_no = 'MH-12'),
    250000,
    '2025-05-01',
    null,
    jsonb_build_array(
      jsonb_build_object('party_id', (select id from parties where name = 'Meena'), 'amount', 100000),
      jsonb_build_object('party_id', 'c0000000-0000-0000-0000-000000000011', 'amount', 50000)
    )
  ) is not null,
  'W6: Meena 1,00,000 + company 50,000 accepted'
);
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

-- Test 24: Meena total_capital = 15,000 (100K deposit + 15K profit - 100K loss)
select is(
  (select total_capital from public.investor_position((select id from parties where name = 'Meena')) limit 1),
  15000::numeric,
  'W6: Meena total capital = 15,000'
);

-- ============================================================
-- W9: Sale edited — reversing entries
-- Edit KA-01 sale: change Ravi from 40K to 30K, company from 40K to 50K.
-- Reversing rows + new rows. Ravi total_capital adjusts by -10K.
-- ============================================================

-- Ravi TC before edit
select is(
  (select total_capital from public.investor_position((select id from parties where name = 'Ravi')) limit 1),
  555000::numeric,
  'W9 pre-edit: Ravi total capital (540K + 30K TN-09 - 15K KA-05)'
);

select lives_ok(
  format(
    'select public.edit_car_sale(
       (select id from cars where reg_no = ''KA-01''),
       500000, ''2025-02-01'', ''Buyer A'',
       jsonb_build_array(
         jsonb_build_object(''party_id'', %L, ''amount'', 30000),
         jsonb_build_object(''party_id'', ''c0000000-0000-0000-0000-000000000011'', ''amount'', 50000)
       ))',
    (select id from parties where name = 'Ravi')
  ),
  'W9: edit_car_sale succeeds'
);
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

-- Test 27: version bumped to 2
select is(
  (select version from car_sales where car_id = (select id from cars where reg_no = 'KA-01') and deleted_at is null),
  2,
  'W9: sale version = 2 after edit'
);

-- Test 28: Ravi total_capital adjusts by -10K
select is(
  (select total_capital from public.investor_position((select id from parties where name = 'Ravi')) limit 1),
  545000::numeric,
  'W9: Ravi total capital = 5,45,000 after edit (530K + 30K TN-09 - 15K KA-05)'
);

-- Test 29: car_sale_shares has version 2 entries
select is(
  (select count(*)::int from car_sale_shares
    where sale_id = (select id from car_sales where car_id = (select id from cars where reg_no = 'KA-01') and deleted_at is null)
      and version = 2),
  2,
  'W9: 2 share entries at version 2'
);

-- ============================================================
-- Test 30: non-owner blocked
-- ============================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-0000-0000-000000000099"}';

select throws_ok(
  format(
    'select public.record_car_sale(
       (select id from cars where reg_no = ''KA-01''),
       100000, ''2025-06-01'', null, ''[]''::jsonb)'
  ),
  '42501',
  'not allowed',
  'non-owner cannot call record_car_sale'
);

select * from finish();
rollback;
