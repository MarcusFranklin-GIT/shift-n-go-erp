-- Company capital position: worked examples CP1-CP9 (docs/worked-examples.md)
begin;
select no_plan();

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
  values ('a0000000-0000-0000-0000-000000000018'::uuid, 'owner18@test.com', '{}'),
         ('a0000000-0000-0000-0000-000000000019'::uuid, 'other18@test.com', '{}');
delete from public.app_owner;
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000018'::uuid);
select set_config('t.co', (select id::text from public.parties where kind = 'company' and deleted_at is null), true);

-- the whole position row, then the two identities that must always hold
create function pg_temp.pos(p_dep numeric, p_wd numeric, p_prof numeric, p_loss numeric, p_cars numeric, p_free numeric, p_bank numeric, label text)
returns setof text language plpgsql as $f$
begin
  return next results_eq(
    'select deposited::numeric(14,2), withdrawn::numeric(14,2), profit::numeric(14,2), loss::numeric(14,2), total_capital::numeric(14,2), in_cars::numeric(14,2), free_balance::numeric(14,2), net_value::numeric(14,2), cash::numeric(14,2), bank::numeric(14,2) from public.company_capital_position()',
    format('select %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2), %s::numeric(14,2)',
      p_dep, p_wd, p_prof, p_loss, p_free + p_cars, p_cars, p_free, p_free + p_cars, p_free - p_bank, p_bank),
    label);
  return next ok(
    (select cash + bank = free_balance and free_balance + in_cars = total_capital from public.company_capital_position()),
    label || ': cash + bank = free, free + in cars = total');
end $f$;

-- "deposited/profit/loss/net_return"; does not abort the file if the function is missing
create function pg_temp.totals() returns text language plpgsql as $f$
declare r text;
begin
  execute 'select string_agg(concat_ws(''/'', deposited::numeric(14,2), profit::numeric(14,2), loss::numeric(14,2), net_return::numeric(14,2)), '';'') from public.investor_totals()' into r;
  return r;
exception when undefined_function then
  return 'investor_totals() does not exist';
end $f$;

-- payouts of one sale: company (capital log) and one investor (stake + ledger)
create function pg_temp.payouts(reg text, investor uuid, price numeric, co_pay numeric, inv_pay numeric, label text)
returns setof text language plpgsql as $f$
declare v_car uuid; v_co numeric; v_inv numeric;
begin
  select id into v_car from public.cars where reg_no = reg;
  select coalesce((select amount from public.capital_log(array['car_sale_return']) where link_path = '/cars/' || v_car order by seq desc limit 1), 0) into v_co;
  select coalesce((select sum(amount) from public.car_contributions where car_id = v_car and party_id = investor and deleted_at is null), 0)
       + coalesce((select sum(amount) from public.car_expenses where car_id = v_car and paid_by_party_id = investor and deleted_at is null), 0)
       + coalesce((select sum(amount) from public.ledger_entries where car_id = v_car and party_id = investor), 0)
    into v_inv;
  return next is(v_co, co_pay, label || ': company payout');
  return next is(v_inv, inv_pay, label || ': investor payout');
  return next is(v_co + v_inv, price, label || ': payouts sum to the sale price');
end $f$;

-- [{party, amount}, ...] for the company and one investor
create function pg_temp.pair(co numeric, investor uuid, inv numeric) returns jsonb language sql as $f$
  select jsonb_build_array(
    jsonb_build_object('party_id', current_setting('t.co')::uuid, 'amount', co),
    jsonb_build_object('party_id', investor, 'amount', inv));
$f$;

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000018"}';

select has_function('public', 'investor_totals', '{}'::name[], 'investor_totals() exists');
select is(pg_temp.totals(), '0.00/0.00/0.00/0.00', 'investor_totals: all zeros with no investors');
select * from pg_temp.pos(0, 0, 0, 0, 0, 0, 0, 'start');

-- CP1
select ok(public.record_capital_deposit(1000000, '2025-01-02', 'owner_funds', 'opening') is not null, 'CP1: deposit 10,00,000');
select * from pg_temp.pos(1000000, 0, 0, 0, 0, 1000000, 0, 'CP1: after deposit');
select set_config('t.ravi', public.create_investor('Ravi', null, null, 500000, '2025-01-01')::text, true);
select ok(public.create_car('{"reg_no":"KA-01","purchase_price":400000,"purchased_on":"2025-01-15"}'::jsonb, pg_temp.pair(200000, current_setting('t.ravi')::uuid, 200000)) is not null, 'CP1: KA-01 bought');
select * from pg_temp.pos(1000000, 0, 0, 0, 200000, 800000, 0, 'CP1: after purchase');
select ok(public.add_car_expense((select id from public.cars where reg_no = 'KA-01'), current_setting('t.co')::uuid, 'repairs', 15000, '2025-01-16') is not null, 'CP1: company repairs');
select ok(public.add_car_expense((select id from public.cars where reg_no = 'KA-01'), current_setting('t.ravi')::uuid, 'rto', 5000, '2025-01-17') is not null, 'CP1: Ravi RTO');
select * from pg_temp.pos(1000000, 0, 0, 0, 215000, 785000, 0, 'CP1');

-- CP2
select ok(public.record_car_sale((select id from public.cars where reg_no = 'KA-01'), 500000, '2025-02-01', 'Kumar', pg_temp.pair(40000, current_setting('t.ravi')::uuid, 40000)) is not null, 'CP2: KA-01 sold');
set constraints all immediate;
set constraints all deferred;
select * from pg_temp.payouts('KA-01', current_setting('t.ravi')::uuid, 500000, 255000, 245000, 'CP2');
select * from pg_temp.pos(1000000, 0, 40000, 0, 0, 1040000, 0, 'CP2');

-- CP3
select lives_ok($q$select public.edit_car_sale((select id from public.cars where reg_no = 'KA-01'), 500000, '2025-02-01', 'Kumar', pg_temp.pair(50000, current_setting('t.ravi')::uuid, 30000))$q$, 'CP3: sale edited');
set constraints all immediate;
set constraints all deferred;
select * from pg_temp.payouts('KA-01', current_setting('t.ravi')::uuid, 500000, 265000, 235000, 'CP3');
select * from pg_temp.pos(1000000, 0, 50000, 0, 0, 1050000, 0, 'CP3');

-- CP4
select ok(public.create_car('{"reg_no":"MH-01","purchase_price":420000,"purchased_on":"2025-03-01"}'::jsonb, pg_temp.pair(210000, current_setting('t.ravi')::uuid, 210000)) is not null, 'CP4: MH-01 bought');
select * from pg_temp.pos(1000000, 0, 50000, 0, 210000, 840000, 0, 'CP4: after purchase');
select ok(public.record_car_sale((select id from public.cars where reg_no = 'MH-01'), 390000, '2025-04-01', 'Kumar', pg_temp.pair(15000, current_setting('t.ravi')::uuid, 15000)) is not null, 'CP4: MH-01 sold');
set constraints all immediate;
set constraints all deferred;
select * from pg_temp.payouts('MH-01', current_setting('t.ravi')::uuid, 390000, 195000, 195000, 'CP4 sale');
select * from pg_temp.pos(1000000, 0, 50000, 15000, 0, 1035000, 0, 'CP4: sold at a loss');
select lives_ok($q$select public.edit_car_sale((select id from public.cars where reg_no = 'MH-01'), 390000, '2025-04-01', 'Kumar', pg_temp.pair(10000, current_setting('t.ravi')::uuid, 20000))$q$, 'CP4: shares edited');
set constraints all immediate;
set constraints all deferred;
select * from pg_temp.payouts('MH-01', current_setting('t.ravi')::uuid, 390000, 200000, 190000, 'CP4 share edit');
select * from pg_temp.pos(1000000, 0, 50000, 10000, 0, 1040000, 0, 'CP4: loss 10,000 not 40,000');
select lives_ok($q$select public.edit_car_sale((select id from public.cars where reg_no = 'MH-01'), 440000, '2025-04-01', 'Kumar', pg_temp.pair(10000, current_setting('t.ravi')::uuid, 10000))$q$, 'CP4: price edited');
set constraints all immediate;
set constraints all deferred;
select * from pg_temp.payouts('MH-01', current_setting('t.ravi')::uuid, 440000, 220000, 220000, 'CP4 price edit');
select * from pg_temp.pos(1000000, 0, 60000, 0, 0, 1060000, 0, 'CP4: loss turned into profit');

-- CP5
insert into public.commissions (id, kind, description, amount, received_on)
  values ('d0000000-0000-0000-0000-000000000181', 'loan', 'HDFC file 18', 10000, '2025-06-10');
update public.commissions set amount = 8000 where id = 'd0000000-0000-0000-0000-000000000181';
select * from pg_temp.pos(1000000, 0, 68000, 0, 0, 1068000, 0, 'CP5: commission edited');
insert into public.ps_cars (id, owner_name, owner_price, listed_price)
  values ('d0000000-0000-0000-0000-000000000182', 'Suresh', 400000, 450000);
select lives_ok($q$select public.record_ps_sale('d0000000-0000-0000-0000-000000000182', 430000)$q$, 'CP5: P&S sold');
select * from pg_temp.pos(1000000, 0, 98000, 0, 0, 1098000, 0, 'CP5: P&S sold');
select lives_ok($q$select public.cancel_ps_sale('d0000000-0000-0000-0000-000000000182')$q$, 'CP5: P&S cancelled');
select * from pg_temp.pos(1000000, 0, 68000, 0, 0, 1068000, 0, 'CP5: P&S cancelled');
insert into public.office_expenses (id, name, amount, due_on)
  values ('d0000000-0000-0000-0000-000000000183', 'Office rent', 25000, '2025-06-05');
update public.office_expenses set paid = true, paid_on = '2025-06-13' where id = 'd0000000-0000-0000-0000-000000000183';
update public.office_expenses set amount = 27000 where id = 'd0000000-0000-0000-0000-000000000183';
select * from pg_temp.pos(1000000, 0, 68000, 27000, 0, 1041000, 0, 'CP5: rent edited, net return 41,000');
insert into public.ps_cars (id, owner_name, owner_price, listed_price)
  values ('d0000000-0000-0000-0000-000000000184', 'Imran', 400000, 420000);
select lives_ok($q$select public.record_ps_sale('d0000000-0000-0000-0000-000000000184', 390000)$q$, 'CP5: P&S sold below owner price');
select * from pg_temp.pos(1000000, 0, 58000, 27000, 0, 1031000, 0, 'CP5: shortfall reduces profit, not loss');
select lives_ok($q$select public.cancel_ps_sale('d0000000-0000-0000-0000-000000000184')$q$, 'CP5: below-price sale cancelled');
select * from pg_temp.pos(1000000, 0, 68000, 27000, 0, 1041000, 0, 'CP5: below-price sale cancelled');

-- CP6
insert into public.receivables_payables (direction, counterparty, amount, settled, settled_on)
  values ('receivable', 'Suresh', 20000, true, '2025-06-11');
insert into public.receivables_payables (direction, counterparty, amount)
  values ('payable', 'Tyre shop', 12000);
update public.receivables_payables set settled = true, settled_on = '2025-06-12' where counterparty = 'Tyre shop';
select * from pg_temp.pos(1000000, 0, 68000, 27000, 0, 1049000, 0, 'CP6: receivable and payable are not profit or loss');

-- CP7
select set_config('t.dep', public.record_capital_deposit(100000, '2025-07-01', 'other', 'mistake')::text, true);
select ok(public.reverse_capital_entry(current_setting('t.dep')::uuid, 'wrong') is not null, 'CP7: deposit reversed');
select * from pg_temp.pos(1000000, 0, 68000, 27000, 0, 1049000, 0, 'CP7: reversed deposit not counted');
select set_config('t.wd', public.record_capital_withdrawal(40000, '2025-07-02', 'salary', 'Arun', null)::text, true);
select ok(public.reverse_capital_entry(current_setting('t.wd')::uuid, 'wrong') is not null, 'CP7: withdrawal reversed');
select * from pg_temp.pos(1000000, 0, 68000, 27000, 0, 1049000, 0, 'CP7: reversed withdrawal not counted');
select ok(public.record_capital_withdrawal(49000, '2025-07-03', 'other', null, 'test') is not null, 'CP7: withdraw 49,000');
select * from pg_temp.pos(1000000, 49000, 68000, 27000, 0, 1000000, 0, 'CP7: withdrawn 49,000');
select ok(public.record_capital_transfer(300000, '2025-07-04', 'cash') is not null, 'CP7: 3,00,000 to bank');
select * from pg_temp.pos(1000000, 49000, 68000, 27000, 0, 1000000, 300000, 'CP7: after transfer');

-- CP8
select ok(public.record_confidential_profit(25000, '2025-08-01', p_account => 'cash') is not null, 'CP8: confidential 25,000');
select * from pg_temp.pos(1000000, 49000, 68000, 27000, 0, 1025000, 300000, 'CP8');

-- CP9
select set_config('t.meena', public.create_investor('Meena', null, null, 100000, '2025-09-01')::text, true);
select ok(public.create_car('{"reg_no":"TN-09","purchase_price":100000,"purchased_on":"2025-09-02"}'::jsonb, jsonb_build_array(jsonb_build_object('party_id', current_setting('t.meena')::uuid, 'amount', 100000))) is not null, 'CP9: Meena-only car');
select ok(public.record_car_sale((select id from public.cars where reg_no = 'TN-09'), 90000, '2025-09-10', 'Kumar', jsonb_build_array(jsonb_build_object('party_id', current_setting('t.meena')::uuid, 'amount', 10000))) is not null, 'CP9: sold at a loss');
set constraints all immediate;
set constraints all deferred;
select * from pg_temp.payouts('TN-09', current_setting('t.meena')::uuid, 90000, 0, 90000, 'CP9');
select * from pg_temp.pos(1000000, 49000, 68000, 27000, 0, 1025000, 300000, 'CP9: company unchanged');
select is(pg_temp.totals(), '600000.00/40000.00/10000.00/30000.00', 'CP9: investor totals');

-- non-owner
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000019"}';
select throws_ok($q$select * from public.company_capital_position()$q$, '42501', null, 'non-owner: company_capital_position raises');
select throws_ok($q$select * from public.investor_totals()$q$, '42501', null, 'non-owner: investor_totals raises');

-- anon
set local role anon;
set local request.jwt.claims to '{}';
select throws_ok($q$select * from public.company_capital_position()$q$, '42501', null, 'anon: company_capital_position raises');
select throws_ok($q$select * from public.investor_totals()$q$, '42501', null, 'anon: investor_totals raises');

select * from finish();
rollback;
