-- Company capital split into Cash and Bank: worked examples B1-B12 (docs/worked-examples.md)
begin;
select plan(108);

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
  values ('a0000000-0000-0000-0000-000000000016'::uuid, 'owner15@test.com', '{}'),
         ('a0000000-0000-0000-0000-000000000017'::uuid, 'other15@test.com', '{}');
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000016'::uuid);

insert into public.parties (id, kind, name)
  select 'c0000000-0000-0000-0000-000000000015'::uuid, 'company', 'Shift N Go'
  where not exists (select 1 from public.parties where kind = 'company' and deleted_at is null);
select set_config('t.co', (select id::text from public.parties where kind = 'company' and deleted_at is null), true);
delete from private.confidential_profits;

-- objects
select has_column('public', 'capital_entries', 'bank_amount', 'capital_entries.bank_amount exists');
select has_column('public', 'capital_entries', 'cash_amount', 'capital_entries.cash_amount exists');
select has_column('private', 'confidential_profits', 'account', 'confidential_profits.account exists');
select has_column('public', 'car_sales', 'return_bank', 'car_sales.return_bank exists');
select has_function('public', 'record_capital_transfer', array['numeric', 'date', 'text', 'text'], 'record_capital_transfer exists');
select has_function('public', 'company_capital_accounts', 'company_capital_accounts exists');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000016"}';

-- cash, bank, total, and cash + bank = company_capital()
create function pg_temp.acc(p_cash numeric, p_bank numeric, p_msg text) returns text language sql as $f$
  select results_eq(
    'select cash, bank, total, public.company_capital()::numeric from public.company_capital_accounts()',
    format('values (%s::numeric, %s::numeric, %s::numeric, %s::numeric)', p_cash, p_bank, p_cash + p_bank, p_cash + p_bank),
    p_msg)
$f$;

select set_config('t.ravi', public.create_investor('Ravi', null, null, 500000, '2025-01-01')::text, true);

-- B1: deposit split
select ok(public.record_capital_deposit(1000000, '2025-01-02', 'owner_funds', 'opening', p_cash => 400000, p_bank => 600000) is not null, 'B1: deposit 10,00,000');
select pg_temp.acc(400000, 600000, 'B1: cash 4,00,000, bank 6,00,000');
select results_eq(
  $q$select category, amount, cash_amount, bank_amount, cash_after, bank_after, balance_after from public.capital_log()$q$,
  $q$values ('deposit'::text, 1000000::numeric, 400000::numeric, 600000::numeric, 400000::numeric, 600000::numeric, 1000000::numeric)$q$,
  'B1: log row');

-- B2: bad splits
select throws_ok(
  $q$select public.record_capital_deposit(100000, '2025-01-03', 'owner_funds', null, p_cash => 50000, p_bank => 40000)$q$,
  'P0001', 'Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000.', 'B2: split does not add up');
select throws_ok(
  $q$select public.record_capital_deposit(100000, '2025-01-03', 'owner_funds', null, p_cash => -10000, p_bank => 110000)$q$,
  'P0001', 'Cash and bank cannot be negative.', 'B2: negative part');
select is((select total_count from public.capital_log() limit 1), 1::bigint, 'B2: nothing logged');
select pg_temp.acc(400000, 600000, 'B2: balances unchanged');

-- B3: car funding and expenses
select ok(public.create_car('{"reg_no":"KA-01","purchase_price":400000,"purchased_on":"2025-01-15"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 200000, 'cash', 50000, 'bank', 150000), jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 200000))) is not null, 'B3: KA-01 created');
select set_config('t.ka', (select id::text from public.cars where reg_no = 'KA-01'), true);
select pg_temp.acc(350000, 450000, 'B3: after company funding');
select results_eq(
  $q$select cash_amount, bank_amount from public.car_contributions where car_id = current_setting('t.ka')::uuid and party_id = current_setting('t.co')::uuid$q$,
  $q$values (50000::numeric, 150000::numeric)$q$,
  'B3: company contribution split stored');
select ok(public.add_car_expense(current_setting('t.ka')::uuid, current_setting('t.co')::uuid, 'repairs', 15000, '2025-01-16', p_cash => 15000, p_bank => 0) is not null, 'B3: company repairs in cash');
select pg_temp.acc(335000, 450000, 'B3: after repairs');
select ok(public.add_car_expense(current_setting('t.ka')::uuid, current_setting('t.ravi')::uuid, 'rto', 5000, '2025-01-17') is not null, 'B3: Ravi RTO');
select is((select total_count from public.capital_log() limit 1), 3::bigint, 'B3: no row for Ravi money');
select results_eq(
  $q$select cash_amount, bank_amount from public.car_expenses where car_id = current_setting('t.ka')::uuid and paid_by_party_id = current_setting('t.ravi')::uuid$q$,
  $q$values (null::numeric, null::numeric)$q$,
  'B3: Ravi expense split is null');
select results_eq(
  $q$select category, amount, cash_amount, bank_amount, cash_after, bank_after from public.capital_log(p_account => 'cash') order by seq$q$,
  $q$values ('deposit'::text, 1000000::numeric, 400000::numeric, 600000::numeric, 400000::numeric, 600000::numeric), ('car_purchase'::text, -200000::numeric, -50000::numeric, -150000::numeric, 350000::numeric, 450000::numeric), ('car_expense'::text, -15000::numeric, -15000::numeric, 0::numeric, 335000::numeric, 450000::numeric)$q$,
  'B3: cash filter');
select results_eq(
  $q$select category from public.capital_log(p_account => 'bank') order by seq$q$,
  $q$values ('deposit'::text), ('car_purchase'::text)$q$,
  'B3: bank filter');

-- B4: sale, profit 80,000
select is(
  (public.preview_car_sale(current_setting('t.ka')::uuid, 500000, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 40000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 40000)))->>'company_return')::numeric,
  255000::numeric, 'B4: preview company_return');
select ok(public.record_car_sale(current_setting('t.ka')::uuid, 500000, '2025-02-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 40000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 40000)), p_return_cash => 55000, p_return_bank => 200000) is not null, 'B4: KA-01 sold');
-- run the deferred car_sales trigger now, as COMMIT would
set constraints all immediate;
set constraints all deferred;
select pg_temp.acc(390000, 650000, 'B4: after sale');
select results_eq(
  $q$select category, amount, cash_amount, bank_amount, cash_after, bank_after from public.capital_log(p_limit => 1)$q$,
  $q$values ('car_sale_return'::text, 255000::numeric, 55000::numeric, 200000::numeric, 390000::numeric, 650000::numeric)$q$,
  'B4: company payout 2,55,000');
select is(
  (select sum(amount) from public.ledger_entries where car_id = current_setting('t.ka')::uuid and party_id = current_setting('t.ravi')::uuid),
  40000::numeric, 'B4: Ravi share');
select set_config('t.ravi_in', (
  (select coalesce(sum(amount), 0) from public.car_contributions where car_id = current_setting('t.ka')::uuid and party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.car_expenses where car_id = current_setting('t.ka')::uuid and paid_by_party_id = current_setting('t.ravi')::uuid and deleted_at is null))::text, true);
select is(
  current_setting('t.ravi_in')::numeric + (select sum(amount) from public.ledger_entries where car_id = current_setting('t.ka')::uuid and party_id = current_setting('t.ravi')::uuid),
  245000::numeric, 'B4: Ravi payout 2,45,000');
select is(
  current_setting('t.ravi_in')::numeric + (select sum(amount) from public.ledger_entries where car_id = current_setting('t.ka')::uuid and party_id = current_setting('t.ravi')::uuid)
  + (select sum(amount) from public.capital_entries where source_table = 'car_sales' and link_path = '/cars/' || current_setting('t.ka')),
  500000::numeric, 'B4: payouts sum to the sale price');

-- B5: split-only sale edit
select lives_ok($q$select public.edit_car_sale(current_setting('t.ka')::uuid, 500000, '2025-02-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 40000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 40000)), p_return_cash => 255000, p_return_bank => 0)$q$, 'B5: sale edited');
set constraints all immediate;
set constraints all deferred;
select pg_temp.acc(590000, 450000, 'B5: after edit');
select results_eq(
  $q$select category, amount, cash_amount, bank_amount from public.capital_log(p_limit => 2) order by seq$q$,
  $q$values ('reversal'::text, -255000::numeric, -55000::numeric, -200000::numeric), ('car_sale_return'::text, 255000::numeric, 255000::numeric, 0::numeric)$q$,
  'B5: reversal then new row');
select is(
  current_setting('t.ravi_in')::numeric + (select sum(amount) from public.ledger_entries where car_id = current_setting('t.ka')::uuid and party_id = current_setting('t.ravi')::uuid),
  245000::numeric, 'B5: Ravi payout 2,45,000');
select is(
  (select sum(amount) from public.capital_entries where source_table = 'car_sales' and link_path = '/cars/' || current_setting('t.ka')),
  255000::numeric, 'B5: company payout 2,55,000');
select is(
  current_setting('t.ravi_in')::numeric + (select sum(amount) from public.ledger_entries where car_id = current_setting('t.ka')::uuid and party_id = current_setting('t.ravi')::uuid)
  + (select sum(amount) from public.capital_entries where source_table = 'car_sales' and link_path = '/cars/' || current_setting('t.ka')),
  500000::numeric, 'B5: payouts sum to the sale price');
select throws_ok(
  $q$select public.edit_car_sale(current_setting('t.ka')::uuid, 500000, '2025-02-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 40000), jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 40000)), p_return_cash => 200000, p_return_bank => 50000)$q$,
  'P0001', 'Cash ₹2,00,000 + bank ₹50,000 must equal ₹2,55,000.', 'B5: wrong split blocked');

-- B6: company pays on a loss
select ok(public.create_car('{"reg_no":"MH-02","purchase_price":200000,"purchased_on":"2025-03-01"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 100000, 'cash', 0, 'bank', 100000), jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 100000))) is not null, 'B6: MH-02 created');
select set_config('t.mh', (select id::text from public.cars where reg_no = 'MH-02'), true);
select pg_temp.acc(590000, 350000, 'B6: after funding');
select is(
  (public.preview_car_sale(current_setting('t.mh')::uuid, 50000, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 150000)))->>'company_return')::numeric,
  -50000::numeric, 'B6: preview company pays 50,000');
select ok(public.record_car_sale(current_setting('t.mh')::uuid, 50000, '2025-04-01', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', 150000)), p_return_cash => 20000, p_return_bank => 30000) is not null, 'B6: MH-02 sold');
set constraints all immediate;
set constraints all deferred;
select pg_temp.acc(570000, 320000, 'B6: after loss sale');
select results_eq(
  $q$select category, amount, cash_amount, bank_amount from public.capital_log(p_limit => 1)$q$,
  $q$values ('car_sale_return'::text, -50000::numeric, -20000::numeric, -30000::numeric)$q$,
  'B6: company payout -50,000');
select is(
  (select sum(amount) from public.car_contributions where car_id = current_setting('t.mh')::uuid and party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.ledger_entries where car_id = current_setting('t.mh')::uuid and party_id = current_setting('t.ravi')::uuid),
  100000::numeric, 'B6: Ravi payout 1,00,000');
select is(
  (select sum(amount) from public.car_contributions where car_id = current_setting('t.mh')::uuid and party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select coalesce(sum(amount), 0) from public.ledger_entries where car_id = current_setting('t.mh')::uuid and party_id = current_setting('t.ravi')::uuid)
  + (select sum(amount) from public.capital_entries where source_table = 'car_sales' and link_path = '/cars/' || current_setting('t.mh')),
  50000::numeric, 'B6: payouts sum to the sale price');

select ok(public.create_car('{"reg_no":"RJ-01","purchase_price":100000,"purchased_on":"2025-04-02"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 100000))) is not null, 'B6: RJ-01 created');
select set_config('t.rj', (select id::text from public.cars where reg_no = 'RJ-01'), true);
select set_config('t.n', (select total_count::text from public.capital_log() limit 1), true);
select is(
  (public.preview_car_sale(current_setting('t.rj')::uuid, 120000, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 20000)))->>'company_return')::numeric,
  0::numeric, 'B6: RJ-01 company_return 0');
select throws_ok(
  $q$select public.record_car_sale(current_setting('t.rj')::uuid, 120000, '2025-04-03', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 20000)), p_return_cash => 1, p_return_bank => 0)$q$,
  'P0001', 'Cash ₹1 + bank ₹0 must equal ₹0.', 'B6: split on a zero return blocked');
select ok(public.record_car_sale(current_setting('t.rj')::uuid, 120000, '2025-04-03', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 20000))) is not null, 'B6: RJ-01 sold');
set constraints all immediate;
set constraints all deferred;
select is((select total_count from public.capital_log() limit 1), current_setting('t.n')::bigint, 'B6: RJ-01 logs no row');
select is(
  (select sum(amount) from public.car_contributions where car_id = current_setting('t.rj')::uuid and party_id = current_setting('t.ravi')::uuid and deleted_at is null)
  + (select sum(amount) from public.ledger_entries where car_id = current_setting('t.rj')::uuid and party_id = current_setting('t.ravi')::uuid),
  120000::numeric, 'B6: RJ-01 payouts sum to the sale price');
select pg_temp.acc(570000, 320000, 'B6: RJ-01 leaves balances alone');

-- B7: company items
insert into public.commissions (id, kind, description, amount, received_on)
  values ('d0000000-0000-0000-0000-000000000151', 'loan', 'HDFC file 15', 10000, '2025-05-01');
select pg_temp.acc(580000, 320000, 'B7: commission in cash');
select lives_ok($q$update public.commissions set cash_amount = 0, bank_amount = 10000 where id = 'd0000000-0000-0000-0000-000000000151'$q$, 'B7: split-only edit');
select pg_temp.acc(570000, 330000, 'B7: commission moved to bank');
select results_eq(
  $q$select category, amount, cash_amount, bank_amount from public.capital_log(p_limit => 2) order by seq$q$,
  $q$values ('reversal'::text, -10000::numeric, -10000::numeric, 0::numeric), ('commission'::text, 10000::numeric, 0::numeric, 10000::numeric)$q$,
  'B7: split-only edit reposts');
insert into public.office_expenses (id, name, amount, due_on)
  values ('d0000000-0000-0000-0000-000000000152', 'Office rent', 25000, '2025-05-05');
select lives_ok($q$update public.office_expenses set paid = true, paid_on = '2025-05-05', cash_amount = 5000, bank_amount = 20000 where id = 'd0000000-0000-0000-0000-000000000152'$q$, 'B7: rent paid');
select pg_temp.acc(565000, 310000, 'B7: after rent');
select throws_ok(
  $q$update public.office_expenses set amount = 27000 where id = 'd0000000-0000-0000-0000-000000000152'$q$,
  'P0001', 'Cash ₹5,000 + bank ₹20,000 must equal ₹27,000.', 'B7: amount edit needs a new split');
select lives_ok($q$update public.office_expenses set amount = 27000, cash_amount = 7000, bank_amount = 20000 where id = 'd0000000-0000-0000-0000-000000000152'$q$, 'B7: rent edited with a split');
select pg_temp.acc(563000, 310000, 'B7: after rent edit');

-- B8: transfer and per-account blocks
select set_config('t.tr', public.record_capital_transfer(560000, '2025-06-01', 'cash')::text, true);
select pg_temp.acc(3000, 870000, 'B8: after transfer');
select results_eq(
  $q$select category, direction, amount, cash_amount, bank_amount, cash_after, bank_after, balance_after, source_label, link_path from public.capital_log(p_limit => 1)$q$,
  $q$values ('transfer'::text, 'transfer'::text, 0::numeric, -560000::numeric, 560000::numeric, 3000::numeric, 870000::numeric, 873000::numeric, 'Transfer: cash to bank'::text, '/capital'::text)$q$,
  'B8: transfer row');
select is((select id from public.capital_log(p_account => 'cash', p_limit => 1)), current_setting('t.tr')::uuid, 'B8: transfer in cash filter');
select is((select id from public.capital_log(p_account => 'bank', p_limit => 1)), current_setting('t.tr')::uuid, 'B8: transfer in bank filter');
insert into public.receivables_payables (id, direction, counterparty, amount)
  values ('d0000000-0000-0000-0000-000000000153', 'payable', 'Tyre shop', 12000);
select throws_ok(
  $q$update public.receivables_payables set settled = true, settled_on = '2025-06-02' where id = 'd0000000-0000-0000-0000-000000000153'$q$,
  'P0001', 'Not enough cash: available ₹3,000, this needs ₹12,000.', 'B8: cash payable blocked');
select is((select settled from public.receivables_payables where id = 'd0000000-0000-0000-0000-000000000153'), false, 'B8: stays unsettled');
select lives_ok($q$update public.receivables_payables set settled = true, settled_on = '2025-06-02', cash_amount = 3000, bank_amount = 9000 where id = 'd0000000-0000-0000-0000-000000000153'$q$, 'B8: settled with a split');
select pg_temp.acc(0, 861000, 'B8: after payable');
select throws_ok(
  $q$select public.record_capital_transfer(1, '2025-06-03', 'cash')$q$,
  'P0001', 'Not enough cash: available ₹0, this needs ₹1.', 'B8: transfer from empty cash blocked');
select ok(public.reverse_capital_entry(current_setting('t.tr')::uuid, 'wrong transfer') is not null, 'B8: transfer reversed');
select pg_temp.acc(560000, 301000, 'B8: after reversal');
select results_eq(
  $q$select category, amount, cash_amount, bank_amount, corrects_entry_id from public.capital_log(p_limit => 1)$q$,
  $q$values ('reversal'::text, 0::numeric, 560000::numeric, -560000::numeric, current_setting('t.tr')::uuid)$q$,
  'B8: reversal row');
select throws_ok(
  $q$select public.record_capital_withdrawal(900000, '2025-06-04', 'other', null, 'test', p_cash => 0, p_bank => 900000)$q$,
  'P0001', 'Not enough company capital: available ₹8,61,000, this needs ₹9,00,000.', 'B8: total message wins');

-- B9: reversal blocked by one account
select set_config('t.dep', public.record_capital_deposit(100000, '2025-07-01', 'owner_funds', null, p_cash => 30000, p_bank => 70000)::text, true);
select pg_temp.acc(590000, 371000, 'B9: after deposit');
select set_config('t.sal', public.record_capital_withdrawal(350000, '2025-07-02', 'salary', 'Arun', null, p_cash => 0, p_bank => 350000)::text, true);
select pg_temp.acc(590000, 21000, 'B9: after salary');
select throws_ok(
  $q$select public.reverse_capital_entry(current_setting('t.dep')::uuid, 'wrong')$q$,
  'P0001', 'Not enough in bank: available ₹21,000, this needs ₹70,000.', 'B9: deposit reversal blocked');
select lives_ok($q$select public.reverse_capital_entry(current_setting('t.sal')::uuid, 'wrong')$q$, 'B9: salary reversed');
select lives_ok($q$select public.reverse_capital_entry(current_setting('t.dep')::uuid, 'wrong')$q$, 'B9: deposit reversed');
select pg_temp.acc(560000, 301000, 'B9: after reversals');

-- B10: confidential by account
-- now() is fixed inside a transaction: age the earlier rows so the confidential
-- profit is recorded after them
reset role;
alter table public.capital_entries disable trigger capital_entries_immutable;
update public.capital_entries set created_at = created_at - interval '1 hour';
alter table public.capital_entries enable trigger capital_entries_immutable;
set local role authenticated;
select set_config('t.n', (select total_count::text from public.capital_log() limit 1), true);
select set_config('t.conf', public.record_confidential_profit(25000, '2025-08-01', p_account => 'bank')::text, true);
select pg_temp.acc(560000, 326000, 'B10: confidential counts in bank');
select is((select total_count from public.capital_log() limit 1), current_setting('t.n')::bigint, 'B10: no log row');
select is((select account from public.list_confidential_profits() where id = current_setting('t.conf')::uuid), 'bank', 'B10: list returns the account');
select ok(public.record_capital_withdrawal(320000, '2025-08-02', 'other', null, 'test', p_cash => 0, p_bank => 320000) is not null, 'B10: withdraw from bank');
select results_eq(
  $q$select amount, cash_amount, bank_amount, cash_after, bank_after, balance_after from public.capital_log(p_limit => 1)$q$,
  $q$values (-320000::numeric, 0::numeric, -320000::numeric, 560000::numeric, 6000::numeric, 566000::numeric)$q$,
  'B10: balances after include confidential');
select throws_ok(
  $q$select public.remove_confidential_profit(current_setting('t.conf')::uuid)$q$,
  'P0001', 'Not enough in bank: available ₹6,000, this needs ₹25,000.', 'B10: removal blocked');
select set_config('t.conf2', public.record_confidential_profit(10000, '2025-08-03', p_account => 'cash')::text, true);
select pg_temp.acc(570000, 6000, 'B10: cash confidential');
select lives_ok($q$select public.remove_confidential_profit(current_setting('t.conf2')::uuid)$q$, 'B10: cash confidential removable');
select pg_temp.acc(560000, 6000, 'B10: after removal');

-- B11: investor money
select set_config('t.n', (select total_count::text from public.capital_log() limit 1), true);
select ok(public.record_investor_deposit(current_setting('t.ravi')::uuid, 100000, '2025-09-01') is not null, 'B11: Ravi deposit');
select ok(public.record_investor_withdrawal(current_setting('t.ravi')::uuid, 50000, '2025-09-02') is not null, 'B11: Ravi withdrawal');
select ok(public.create_car('{"reg_no":"TN-11","purchase_price":100000,"purchased_on":"2025-09-03"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.ravi')::uuid, 'amount', 100000, 'cash', 60000, 'bank', 40000))) is not null, 'B11: investor funding with cash/bank keys');
select is((select total_count from public.capital_log() limit 1), current_setting('t.n')::bigint, 'B11: nothing logged');
select results_eq(
  $q$select cash_amount, bank_amount from public.car_contributions where car_id = (select id from public.cars where reg_no = 'TN-11')$q$,
  $q$values (null::numeric, null::numeric)$q$,
  'B11: investor split is null');
select pg_temp.acc(560000, 6000, 'B11: balances unchanged');
select throws_like(
  $q$select public.record_confidential_profit(100, '2025-09-04', p_account => 'upi')$q$,
  '%account%', 'B11: unknown account refused');

-- B12: defaults are all cash
select set_config('t.def', public.record_capital_deposit(1000, '2025-10-01', 'owner_funds', null)::text, true);
select results_eq(
  $q$select cash_amount, bank_amount from public.capital_log() where id = current_setting('t.def')::uuid$q$,
  $q$values (1000::numeric, 0::numeric)$q$,
  'B12: deposit without a split is cash');
select pg_temp.acc(561000, 6000, 'B12: after deposit');
reset role;
insert into public.capital_entries (entry_date, amount, category, reason, source_label)
  values ('2025-10-02', 500, 'deposit', 'owner_funds', 'seed');
set local role authenticated;
select results_eq(
  $q$select cash_amount, bank_amount from public.capital_entries where source_label = 'seed'$q$,
  $q$values (500::numeric, 0::numeric)$q$,
  'B12: seed row is cash');
select pg_temp.acc(561500, 6000, 'B12: after seed');
insert into public.commissions (id, kind, description, amount, received_on)
  values ('d0000000-0000-0000-0000-000000000154', 'loan', 'ICICI file 2', 10000, '2025-10-03');
select pg_temp.acc(571500, 6000, 'B12: commission in cash');
select lives_ok($q$update public.commissions set amount = 5000 where id = 'd0000000-0000-0000-0000-000000000154'$q$, 'B12: all-cash edit without a split');
select results_eq(
  $q$select cash_amount, bank_amount from public.commissions where id = 'd0000000-0000-0000-0000-000000000154'$q$,
  $q$values (5000::numeric, 0::numeric)$q$,
  'B12: split follows the amount');
select pg_temp.acc(566500, 6000, 'B12: after edit');

-- non-owner
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000017"}';
select throws_ok($q$select public.record_capital_transfer(1, '2025-01-01', 'cash')$q$, '42501', null, 'non-owner: record_capital_transfer raises');
select throws_ok($q$select * from public.company_capital_accounts()$q$, '42501', null, 'non-owner: company_capital_accounts raises');

-- anon
set local role anon;
set local request.jwt.claims to '{}';
select throws_ok($q$select public.record_capital_transfer(1, '2025-01-01', 'cash')$q$, '42501', null, 'anon: record_capital_transfer raises');
select throws_ok($q$select * from public.company_capital_accounts()$q$, '42501', null, 'anon: company_capital_accounts raises');

select * from finish();
rollback;
