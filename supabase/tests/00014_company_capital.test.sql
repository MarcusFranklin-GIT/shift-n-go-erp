-- Company capital: worked examples C1-C10 (docs/worked-examples.md)
begin;
select plan(115);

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

insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-000000000014'::uuid, 'owner14@test.com', '{}'),
         ('a0000000-0000-0000-0000-000000000015'::uuid, 'other14@test.com', '{}');
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000014'::uuid);

insert into public.parties (id, kind, name)
  select 'c0000000-0000-0000-0000-000000000014'::uuid, 'company', 'Shift N Go'
  where not exists (select 1 from public.parties where kind = 'company' and deleted_at is null);
select set_config('t.co', (select id::text from public.parties where kind = 'company' and deleted_at is null), true);
delete from private.confidential_profits;

select has_table('public', 'capital_entries', 'capital_entries table exists');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000014"}';

select set_config('t.ravi', public.create_investor('Ravi', null, null, 500000, '2025-01-01')::text, true);
select set_config('t.meena', public.create_investor('Meena', null, null, 100000, '2025-01-01')::text, true);

-- C1: opening deposit
select is(public.company_capital(), 0::numeric, 'C1: capital starts at 0');
select ok(public.record_capital_deposit(1000000, '2025-01-02', 'owner_funds', 'opening cash') is not null, 'C1: deposit 10,00,000');
select is(public.company_capital(), 1000000::numeric, 'C1: capital 10,00,000');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 25) order by seq$q$,
  $q$values ('deposit'::text, 1000000::numeric, 1000000::numeric)$q$,
  'C1: log');
select is((select total_count from public.capital_log() limit 1), 1::bigint, 'C1: one row, investor deposits not logged');

-- C2: car funding and expenses
select ok(public.create_car('{"reg_no":"KA-01","purchase_price":400000,"purchased_on":"2025-01-15"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 200000), jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 200000))) is not null, 'C2: KA-01 created');
select is(public.company_capital(), 800000::numeric, 'C2: capital 8,00,000');
select ok(public.add_car_expense((select id from public.cars where reg_no = 'KA-01'), current_setting('t.co')::uuid, 'repairs', 15000, '2025-01-16') is not null, 'C2: company repairs');
select is(public.company_capital(), 785000::numeric, 'C2: capital 7,85,000');
select ok(public.add_car_expense((select id from public.cars where reg_no = 'KA-01'), current_setting('t.ravi')::uuid, 'rto', 5000, '2025-01-17') is not null, 'C2: Ravi RTO');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 2) order by seq$q$,
  $q$values ('car_purchase'::text, -200000::numeric, 800000::numeric), ('car_expense'::text, -15000::numeric, 785000::numeric)$q$,
  'C2: log');
select is((select total_count from public.capital_log() limit 1), 3::bigint, 'C2: no row for Ravi money');

-- C3: sale, profit 80,000
select ok(public.record_car_sale((select id from public.cars where reg_no = 'KA-01'), 500000, '2025-02-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 40000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 40000))) is not null, 'C3: KA-01 sold');
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;
select is(public.company_capital(), 1040000::numeric, 'C3: capital 10,40,000');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 1) order by seq$q$,
  $q$values ('car_sale_return'::text, 255000::numeric, 1040000::numeric)$q$,
  'C3: log');
select is(
  (select amount from public.capital_log(array['car_sale_return']) where link_path = '/cars/' || (select id from public.cars where reg_no = 'KA-01') order by seq desc limit 1),
  255000::numeric, 'C3: company payout');
select is(
  (select coalesce(sum(amount), 0) from public.ledger_entries where party_id = current_setting('t.ravi')::uuid and car_id = (select id from public.cars where reg_no = 'KA-01')),
  40000::numeric, 'C3: Ravi share');
select is(
  255000::numeric
  + (select coalesce(sum(amount), 0) from public.car_contributions where car_id = (select id from public.cars where reg_no = 'KA-01') and party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.car_expenses where car_id = (select id from public.cars where reg_no = 'KA-01') and paid_by_party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.ledger_entries where car_id = (select id from public.cars where reg_no = 'KA-01') and party_id = current_setting('t.ravi')::uuid),
  500000::numeric, 'C3: payouts sum to the sale price');
select is((select link_path from public.capital_log(p_limit => 1)), '/cars/' || (select id from public.cars where reg_no = 'KA-01'), 'C3: row links to the car');
select set_config('t.c3', (select id::text from public.capital_log(p_limit => 1)), true);

-- C4: sale edited to Ravi 30,000 / company 50,000
select lives_ok($q$select public.edit_car_sale((select id from public.cars where reg_no = 'KA-01'), 500000, '2025-02-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 30000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 50000)))$q$, 'C4: sale edited');
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;
select is(public.company_capital(), 1050000::numeric, 'C4: capital 10,50,000');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 2) order by seq$q$,
  $q$values ('reversal'::text, -255000::numeric, 785000::numeric), ('car_sale_return'::text, 265000::numeric, 1050000::numeric)$q$,
  'C4: reversal then new row');
select is(
  (select count(*)::int from public.capital_log(p_limit => 2) where corrects_entry_id = current_setting('t.c3')::uuid),
  2, 'C4: both rows correct the C3 row');
select ok(
  (select is_reversed from public.capital_log(p_limit => 100) where id = current_setting('t.c3')::uuid),
  'C4: C3 row is marked reversed');
select is(
  (select amount from public.capital_log(array['car_sale_return']) where link_path = '/cars/' || (select id from public.cars where reg_no = 'KA-01') order by seq desc limit 1),
  265000::numeric, 'C4: company payout');
select is(
  (select coalesce(sum(amount), 0) from public.ledger_entries where party_id = current_setting('t.ravi')::uuid and car_id = (select id from public.cars where reg_no = 'KA-01')),
  30000::numeric, 'C4: Ravi share');
select is(
  265000::numeric
  + (select coalesce(sum(amount), 0) from public.car_contributions where car_id = (select id from public.cars where reg_no = 'KA-01') and party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.car_expenses where car_id = (select id from public.cars where reg_no = 'KA-01') and paid_by_party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.ledger_entries where car_id = (select id from public.cars where reg_no = 'KA-01') and party_id = current_setting('t.ravi')::uuid),
  500000::numeric, 'C4: payouts sum to the sale price');

-- C5: losses
select ok(public.create_car('{"reg_no":"MH-01","purchase_price":420000,"purchased_on":"2025-03-01"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 210000), jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 210000))) is not null, 'C5: MH-01 created');
select ok(public.record_car_sale((select id from public.cars where reg_no = 'MH-01'), 390000, '2025-04-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 15000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 15000))) is not null, 'C5: MH-01 sold');
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;
select is(public.company_capital(), 1035000::numeric, 'C5: capital 10,35,000');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 2) order by seq$q$,
  $q$values ('car_purchase'::text, -210000::numeric, 840000::numeric), ('car_sale_return'::text, 195000::numeric, 1035000::numeric)$q$,
  'C5: log');
select is(
  (select amount from public.capital_log(array['car_sale_return']) where link_path = '/cars/' || (select id from public.cars where reg_no = 'MH-01') order by seq desc limit 1),
  195000::numeric, 'C5: company payout');
select is(
  (select coalesce(sum(amount), 0) from public.ledger_entries where party_id = current_setting('t.ravi')::uuid and car_id = (select id from public.cars where reg_no = 'MH-01')),
  -15000::numeric, 'C5: Ravi share');
select is(
  195000::numeric
  + (select coalesce(sum(amount), 0) from public.car_contributions where car_id = (select id from public.cars where reg_no = 'MH-01') and party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.car_expenses where car_id = (select id from public.cars where reg_no = 'MH-01') and paid_by_party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.ledger_entries where car_id = (select id from public.cars where reg_no = 'MH-01') and party_id = current_setting('t.ravi')::uuid),
  390000::numeric, 'C5: payouts sum to the sale price');
select ok(public.create_car('{"reg_no":"MH-12","purchase_price":400000,"purchased_on":"2025-04-15"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 300000), jsonb_build_object('party_id', current_setting('t.meena')::uuid, 'amount', 100000))) is not null, 'C5: MH-12 created');
select ok(public.record_car_sale((select id from public.cars where reg_no = 'MH-12'), 250000, '2025-05-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.meena')::uuid, 'amount', 100000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 50000))) is not null, 'C5: MH-12 sold');
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;
select is(public.company_capital(), 985000::numeric, 'C5: capital 9,85,000');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 2) order by seq$q$,
  $q$values ('car_purchase'::text, -300000::numeric, 735000::numeric), ('car_sale_return'::text, 250000::numeric, 985000::numeric)$q$,
  'C5: W6 car log');
select is(
  (select amount from public.capital_log(array['car_sale_return']) where link_path = '/cars/' || (select id from public.cars where reg_no = 'MH-12') order by seq desc limit 1),
  250000::numeric, 'C5 (W6 car): company payout');
select is(
  (select coalesce(sum(amount), 0) from public.ledger_entries where party_id = current_setting('t.meena')::uuid and car_id = (select id from public.cars where reg_no = 'MH-12')),
  -100000::numeric, 'C5 (W6 car): Meena share');
select is(
  250000::numeric
  + (select coalesce(sum(amount), 0) from public.car_contributions where car_id = (select id from public.cars where reg_no = 'MH-12') and party_id = current_setting('t.meena')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.car_expenses where car_id = (select id from public.cars where reg_no = 'MH-12') and paid_by_party_id = current_setting('t.meena')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.ledger_entries where car_id = (select id from public.cars where reg_no = 'MH-12') and party_id = current_setting('t.meena')::uuid),
  250000::numeric, 'C5 (W6 car): payouts sum to the sale price');

-- C6: company items
insert into public.commissions (id, kind, description, amount, received_on)
  values ('d0000000-0000-0000-0000-000000000141', 'loan', 'HDFC file 12', 10000, '2025-06-10');
select is(public.company_capital(), 995000::numeric, 'C6: commission +10,000');
insert into public.ps_cars (id, owner_name, owner_price, listed_price)
  values ('d0000000-0000-0000-0000-000000000142', 'Suresh', 400000, 450000);
select lives_ok($q$select public.record_ps_sale('d0000000-0000-0000-0000-000000000142', 430000)$q$, 'C6: P&S sold');
select is(public.company_capital(), 1025000::numeric, 'C6: P&S +30,000');
select set_config('t.ps', (select id::text from public.capital_log(p_limit => 1)), true);
select lives_ok($q$select public.cancel_ps_sale('d0000000-0000-0000-0000-000000000142')$q$, 'C6: P&S sale cancelled');
select is(public.company_capital(), 995000::numeric, 'C6: P&S cancel -30,000');
select is((select corrects_entry_id from public.capital_log(p_limit => 1)), current_setting('t.ps')::uuid, 'C6: cancel corrects the P&S row');
insert into public.receivables_payables (direction, counterparty, amount, settled, settled_on)
  values ('receivable', 'Suresh', 20000, true, '2025-06-11');
insert into public.receivables_payables (direction, counterparty, amount)
  values ('payable', 'Tyre shop', 12000);
update public.receivables_payables set settled = true, settled_on = '2025-06-12' where counterparty = 'Tyre shop' and amount = 12000;
insert into public.office_expenses (id, name, amount, due_on)
  values ('d0000000-0000-0000-0000-000000000143', 'Office rent', 25000, '2025-06-05');
update public.office_expenses set paid = true, paid_on = '2025-06-13' where id = 'd0000000-0000-0000-0000-000000000143';
select is(public.company_capital(), 978000::numeric, 'C6: after receivable, payable and rent');
update public.office_expenses set amount = 27000 where id = 'd0000000-0000-0000-0000-000000000143';
select is(public.company_capital(), 976000::numeric, 'C6: rent edited to 27,000');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 8) order by seq$q$,
  $q$values ('commission'::text, 10000::numeric, 995000::numeric), ('park_sell'::text, 30000::numeric, 1025000::numeric), ('reversal'::text, -30000::numeric, 995000::numeric), ('receivable'::text, 20000::numeric, 1015000::numeric), ('payable'::text, -12000::numeric, 1003000::numeric), ('office_expense'::text, -25000::numeric, 978000::numeric), ('reversal'::text, 25000::numeric, 1003000::numeric), ('office_expense'::text, -27000::numeric, 976000::numeric)$q$,
  'C6: log');
select is((select total_count from public.capital_log() limit 1), 18::bigint, 'C6: 18 rows');

-- C7: blocks
select ok(public.record_capital_withdrawal(926000, '2025-07-01', 'other', null, 'test') is not null, 'C7: leave 50,000');
insert into public.office_expenses (id, name, amount, due_on)
  values ('d0000000-0000-0000-0000-000000000144', 'Office rent', 60000, '2025-07-05');
select throws_ok(
  $q$update public.office_expenses set paid = true, paid_on = '2025-07-05' where id = 'd0000000-0000-0000-0000-000000000144'$q$,
  'P0001', 'Not enough company capital: available ₹50,000, this needs ₹60,000.',
  'C7: rent 60,000 blocked');
select is((select paid from public.office_expenses where id = 'd0000000-0000-0000-0000-000000000144'), false, 'C7: rent stays unpaid');
select throws_ok(
  $q$select public.create_car('{"reg_no":"KA-07","purchase_price":100000,"purchased_on":"2025-07-06"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 100000)))$q$,
  'P0001', 'Not enough company capital: available ₹50,000, this needs ₹1,00,000.',
  'C7: new car blocked');
select ok(public.record_capital_withdrawal(47000, '2025-07-07', 'other', null, 'test') is not null, 'C7: leave 3,000');
select throws_ok(
  $q$update public.commissions set amount = 5000 where id = 'd0000000-0000-0000-0000-000000000141'$q$,
  'P0001', 'Not enough company capital: available ₹3,000, this needs ₹5,000.',
  'C7: commission edit down blocked');
select throws_ok(
  $q$delete from public.commissions where id = 'd0000000-0000-0000-0000-000000000141'$q$,
  'P0001', 'Not enough company capital: available ₹3,000, this needs ₹10,000.',
  'C7: commission delete blocked');
select is(public.company_capital(), 3000::numeric, 'C7: capital unchanged by blocked actions');
select is((select total_count from public.capital_log() limit 1), 20::bigint, 'C7: blocked actions log nothing');

-- C8: withdrawal and reversal
select ok(public.record_capital_deposit(997000, '2025-08-01', 'other', 'top up') is not null, 'C8: back to 10,00,000');
select set_config('t.w', public.record_capital_withdrawal(40000, '2025-08-02', 'salary', 'Arun', null)::text, true);
select is(public.company_capital(), 960000::numeric, 'C8: salary 40,000');
select ok(public.reverse_capital_entry(current_setting('t.w')::uuid, 'wrong entry') is not null, 'C8: reversed');
select is(public.company_capital(), 1000000::numeric, 'C8: capital 10,00,000 again');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 2) order by seq$q$,
  $q$values ('withdrawal'::text, -40000::numeric, 960000::numeric), ('reversal'::text, 40000::numeric, 1000000::numeric)$q$,
  'C8: log');
select is((select corrects_entry_id from public.capital_log(p_limit => 1)), current_setting('t.w')::uuid, 'C8: reversal corrects the withdrawal');
select throws_like(
  $q$select public.reverse_capital_entry(current_setting('t.w')::uuid, 'again')$q$,
  '%already reversed%', 'C8: second reversal refused');
select throws_ok(
  $q$select public.record_capital_withdrawal(1000001, '2025-08-03', 'other', null, 'too much')$q$,
  'P0001', 'Not enough company capital: available ₹10,00,000, this needs ₹10,00,001.',
  'C8: over-withdrawal blocked');

-- C9: confidential profit counts in the total but has no log row
select ok(public.record_capital_withdrawal(900000, '2025-09-01', 'other', null, 'test') is not null, 'C9: leave 1,00,000');
-- now() is fixed inside a transaction: age the earlier rows so the confidential
-- profit is recorded after them
reset role;
alter table public.capital_entries disable trigger capital_entries_immutable;
update public.capital_entries set created_at = created_at - interval '1 hour';
alter table public.capital_entries enable trigger capital_entries_immutable;
set local role authenticated;
select set_config('t.conf', public.record_confidential_profit(25000, '2025-09-02')::text, true);
select is(public.company_capital(), 125000::numeric, 'C9: total includes confidential');
select is((select total_count from public.capital_log() limit 1), 24::bigint, 'C9: no new log row');
select is((select balance_after from public.capital_log(p_limit => 1)), 100000::numeric, 'C9: latest balance after 1,00,000');
select ok(public.record_capital_withdrawal(120000, '2025-09-03', 'other', null, 'test') is not null, 'C9: withdraw 1,20,000');
select results_eq(
  $q$select category, amount, balance_after from public.capital_log(p_limit => 1) order by seq$q$,
  $q$values ('withdrawal'::text, -120000::numeric, 5000::numeric)$q$,
  'C9: balance after 5,000');
select throws_ok(
  $q$select public.remove_confidential_profit(current_setting('t.conf')::uuid)$q$,
  'P0001', 'Not enough company capital: available ₹5,000, this needs ₹25,000.',
  'C9: removing confidential blocked');
select is(public.company_capital(), 5000::numeric, 'C9: capital 5,000');

-- C10: investor-only money leaves capital alone
select set_config('t.asha', public.create_investor('Asha', null, null, 500000, '2025-10-01')::text, true);
select ok(public.record_investor_withdrawal(current_setting('t.asha')::uuid, 100000, '2025-10-02') is not null, 'C10: investor withdrawal');
select ok(public.create_car('{"reg_no":"TN-10","purchase_price":300000,"purchased_on":"2025-10-03"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.asha')::uuid, 'amount', 300000))) is not null, 'C10: investor-only car');
select ok(public.record_car_sale((select id from public.cars where reg_no = 'TN-10'), 360000, '2025-10-10', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.asha')::uuid, 'amount', 60000))) is not null, 'C10: sold');
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;
select is(
  (select coalesce(sum(amount), 0) from public.ledger_entries where party_id = current_setting('t.asha')::uuid and car_id = (select id from public.cars where reg_no = 'TN-10')),
  60000::numeric, 'C10: investor share');
select is(
  0::numeric
  + (select coalesce(sum(amount), 0) from public.car_contributions where car_id = (select id from public.cars where reg_no = 'TN-10') and party_id = current_setting('t.asha')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.car_expenses where car_id = (select id from public.cars where reg_no = 'TN-10') and paid_by_party_id = current_setting('t.asha')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.ledger_entries where car_id = (select id from public.cars where reg_no = 'TN-10') and party_id = current_setting('t.asha')::uuid),
  360000::numeric, 'C10: payouts sum to the sale price');
select is((select total_count from public.capital_log() limit 1), 25::bigint, 'C10: no capital rows');
select is(public.company_capital(), 5000::numeric, 'C10: capital unchanged');

-- Filters and paging
select is((select total_count from public.capital_log(array['car_sale_return']) limit 1), 4::bigint, 'filter: 4 sale return rows');
select is((select total_count from public.capital_log(array['reversal']) limit 1), 4::bigint, 'filter: 4 reversal rows');
select results_eq(
  $q$select amount, total_count from public.capital_log(array['car_sale_return'], p_limit => 2, p_offset => 0)$q$,
  $q$values (250000::numeric, 4::bigint), (195000::numeric, 4::bigint)$q$,
  'paging: 2 per page, offset 0');
select results_eq(
  $q$select amount, total_count from public.capital_log(array['car_sale_return'], p_limit => 2, p_offset => 2)$q$,
  $q$values (265000::numeric, 4::bigint), (255000::numeric, 4::bigint)$q$,
  'paging: 2 per page, offset 2');
select results_eq(
  $q$select category, amount from public.capital_log(p_from => '2025-06-10', p_to => '2025-06-10')$q$,
  $q$values ('commission'::text, 10000::numeric)$q$,
  'filter: date range');
select results_eq(
  $q$select amount from public.capital_log(array['car_sale_return'], '2025-04-01', '2025-04-30')$q$,
  $q$values (195000::numeric)$q$,
  'filter: category and date');

-- Writes on a car lock the car row before anything else
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.add_car_contribution'::regproc),
  'lock: add_car_contribution locks the car first');
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.update_car_contribution'::regproc),
  'lock: update_car_contribution locks the car first');
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.remove_car_contribution'::regproc),
  'lock: remove_car_contribution locks the car first');
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.add_car_expense'::regproc),
  'lock: add_car_expense locks the car first');
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.update_car_expense'::regproc),
  'lock: update_car_expense locks the car first');
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.remove_car_expense'::regproc),
  'lock: remove_car_expense locks the car first');
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.record_car_sale'::regproc),
  'lock: record_car_sale locks the car first');
select ok(
  (select position('perform 1 from cars where id' in prosrc) between 1 and position('from parties' in prosrc || 'from parties') - 1
          and prosrc ~ 'perform 1 from cars where id = [^;]+ for update;'
     from pg_proc where oid = 'public.edit_car_sale'::regproc),
  'lock: edit_car_sale locks the car first');

-- A source row's id cannot change (it would break the link to its log rows)
select throws_ok(
  $q$update public.commissions set id = gen_random_uuid()$q$,
  'P0001', 'id cannot be changed', 'commissions: id change blocked');
select throws_ok(
  $q$update public.ps_cars set id = gen_random_uuid()$q$,
  'P0001', 'id cannot be changed', 'ps_cars: id change blocked');
select throws_ok(
  $q$update public.receivables_payables set id = gen_random_uuid()$q$,
  'P0001', 'id cannot be changed', 'receivables_payables: id change blocked');
select throws_ok(
  $q$update public.office_expenses set id = gen_random_uuid()$q$,
  'P0001', 'id cannot be changed', 'office_expenses: id change blocked');

-- Append-only for clients
select throws_ok($q$insert into public.capital_entries (entry_date, amount, category, reason, source_label) values ('2025-01-01', 1, 'deposit', 'owner_funds', 'x')$q$, '42501', null, 'authenticated: direct insert fails');
select throws_ok($q$update public.capital_entries set amount = 1$q$, '42501', null, 'authenticated: direct update fails');
select throws_ok($q$delete from public.capital_entries$q$, '42501', null, 'authenticated: direct delete fails');

-- non-owner
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000015"}';
select throws_ok($q$select public.record_capital_deposit(1, '2025-01-01', 'owner_funds', null)$q$, '42501', null, 'non-owner: record_capital_deposit raises');
select throws_ok($q$select public.record_capital_withdrawal(1, '2025-01-01', 'other', null, 'x')$q$, '42501', null, 'non-owner: record_capital_withdrawal raises');
select throws_ok($q$select public.reverse_capital_entry('00000000-0000-0000-0000-000000000000', 'x')$q$, '42501', null, 'non-owner: reverse_capital_entry raises');
select throws_ok($q$select public.company_capital()$q$, '42501', null, 'non-owner: company_capital raises');
select throws_ok($q$select * from public.capital_log()$q$, '42501', null, 'non-owner: capital_log raises');

-- anon
set local role anon;
set local request.jwt.claims to '{}';
select throws_ok($q$select public.record_capital_deposit(1, '2025-01-01', 'owner_funds', null)$q$, '42501', null, 'anon: record_capital_deposit raises');
select throws_ok($q$select public.record_capital_withdrawal(1, '2025-01-01', 'other', null, 'x')$q$, '42501', null, 'anon: record_capital_withdrawal raises');
select throws_ok($q$select public.reverse_capital_entry('00000000-0000-0000-0000-000000000000', 'x')$q$, '42501', null, 'anon: reverse_capital_entry raises');
select throws_ok($q$select public.company_capital()$q$, '42501', null, 'anon: company_capital raises');
select throws_ok($q$select * from public.capital_log()$q$, '42501', null, 'anon: capital_log raises');

select * from finish();
rollback;
