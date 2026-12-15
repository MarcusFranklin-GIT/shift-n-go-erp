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

insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-000000000014'::uuid, 'owner14@test.com', '{}');
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000014'::uuid);

-- company money needs capital (docs/plans/capital.md)
insert into public.capital_entries (entry_date, amount, category, reason, source_label, note)
  values ('2025-01-01', 10000000, 'deposit', 'owner_funds', 'test seed', 'test seed');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000014"}';

create temp table _ids (key text primary key, val uuid) on commit drop;
insert into _ids select 'co', id from parties where kind = 'company' and deleted_at is null;

create function pg_temp.today() returns date language sql as
  $$ select (now() at time zone 'Asia/Kolkata')::date $$;
create function pg_temp.id(p_key text) returns uuid language sql as
  $$ select val from _ids where key = p_key $$;
create function pg_temp.split(p_key text, p_amt numeric, p_co numeric) returns jsonb language sql as
  $$ select jsonb_build_array(
       jsonb_build_object('party_id', pg_temp.id(p_key), 'amount', p_amt),
       jsonb_build_object('party_id', pg_temp.id('co'), 'amount', p_co)) $$;
create function pg_temp.car(p_key text, p_reg text, p_inv text, p_inv_amt numeric, p_co_amt numeric) returns void language plpgsql as $$
begin
  insert into _ids values (p_key, public.create_car(
    jsonb_build_object('reg_no', p_reg, 'purchase_price', p_inv_amt + p_co_amt, 'purchased_on', '2025-01-05'),
    jsonb_build_array(
      jsonb_build_object('party_id', pg_temp.id('co'), 'amount', p_co_amt),
      jsonb_build_object('party_id', pg_temp.id(p_inv), 'amount', p_inv_amt))));
end $$;

select ok(
  not exists(select 1 from pg_proc where proname = 'record_payout'),
  'record_payout is dropped'
);

-- W9/W13: with no approved statement, reversing and new rows are dated the sale date
do $$
begin
  insert into _ids values ('ravi', public.create_investor('Ravi 14', null, null, 500000, '2025-01-01'));
  perform pg_temp.car('k1', 'T14-W9', 'ravi', 200000, 200000);
  perform public.add_car_expense(pg_temp.id('k1'), pg_temp.id('co'), 'repairs', 15000, '2025-01-10');
  perform public.add_car_expense(pg_temp.id('k1'), pg_temp.id('ravi'), 'RTO', 5000, '2025-01-10');
  perform public.record_car_sale(pg_temp.id('k1'), 500000, '2025-01-20', null, pg_temp.split('ravi', 40000, 40000));
  perform public.edit_car_sale(pg_temp.id('k1'), 500000, '2025-01-20', null, pg_temp.split('ravi', 30000, 50000));
end $$;

select is(
  (select count(*)::int from ledger_entries where car_id = pg_temp.id('k1') and date = '2025-01-20'),
  6, 'W13: original, reversing and new rows are all on the sale date'
);
select is(
  (select count(*)::int from ledger_entries where car_id = pg_temp.id('k1') and date = pg_temp.today()),
  0, 'W13: nothing is dated the edit day'
);
select is(
  (select sum(amount) from ledger_entries where car_id = pg_temp.id('k1')
     and party_id = pg_temp.id('ravi') and date = '2025-01-20'),
  30000::numeric, 'W9: Ravi net on the sale date = 30,000'
);

-- the deferred company capital trigger runs now, as COMMIT would
set constraints all immediate;
set constraints all deferred;

-- a second edit reverses only the current version (Ravi 30,000 / company 50,000)
do $$
begin
  perform public.edit_car_sale(pg_temp.id('k1'), 500000, '2025-01-20', null, pg_temp.split('ravi', 20000, 60000));
end $$;
set constraints all immediate;
set constraints all deferred;

select is(
  (select count(*)::int from ledger_entries where car_id = pg_temp.id('k1')),
  10, 'second edit adds 2 reversing and 2 new rows'
);
select results_eq(
  $$select amount from ledger_entries where car_id = pg_temp.id('k1') and party_id = pg_temp.id('ravi') order by amount$$,
  $$values (-40000::numeric), (-30000), (20000), (30000), (40000)$$,
  'each version is reversed once'
);
select is(
  (select sum(amount) from ledger_entries where car_id = pg_temp.id('k1') and party_id = pg_temp.id('ravi')),
  20000::numeric, 'net is the latest split'
);

-- W11: edit checks ignore the rows being replaced
do $$
begin
  insert into _ids values ('meena', public.create_investor('Meena 14', null, null, 100000, '2025-01-01'));
  perform pg_temp.car('k2', 'T14-W11A', 'meena', 100000, 300000);
  perform public.record_car_sale(pg_temp.id('k2'), 280000, '2025-02-01', null, pg_temp.split('meena', 60000, 60000));
end $$;

create temp table _p on commit drop as
  select public.preview_car_sale(pg_temp.id('k2'), 280000, pg_temp.split('meena', 80000, 40000)) as j;

select is((select jsonb_array_length(j->'errors') from _p), 0, 'W11: edit preview is not blocked');
select is((select jsonb_array_length(j->'warnings') from _p), 0, 'W11: edit preview has no warning');
select is((select (j->'parties'->0->>'new_total_capital')::numeric from _p), 20000::numeric,
  'W11: preview total capital = 20,000');
select is((select (j->'parties'->0->>'new_free_balance')::numeric from _p), 20000::numeric,
  'W11: preview free balance = 20,000');
select is((select (j->>'company_return')::numeric from _p), 260000::numeric,
  'edit preview still returns what the company gets back');
select is((select count(*)::int from pg_proc where proname = 'edit_car_sale'), 1,
  'one edit_car_sale signature');
select lives_ok(
  $$select public.edit_car_sale(pg_temp.id('k2'), 280000, '2025-02-01', null, pg_temp.split('meena', 80000, 40000))$$,
  'W11: edit is allowed'
);
select is(
  (select total_capital from public.investor_position(pg_temp.id('meena'))),
  20000::numeric, 'W11: Meena total capital = 20,000'
);

-- W11: break-even edit after the profit was withdrawn
do $$
begin
  insert into _ids values ('arun', public.create_investor('Arun 14', null, null, 100000, '2025-01-01'));
  perform pg_temp.car('k3', 'T14-W11B', 'arun', 100000, 100000);
  perform public.record_car_sale(pg_temp.id('k3'), 240000, '2025-02-01', null, pg_temp.split('arun', 40000, 0));
  perform public.record_investor_withdrawal(pg_temp.id('arun'), 140000, '2025-03-01', null);
end $$;

select ok(
  jsonb_array_length(public.preview_car_sale(pg_temp.id('k3'), 200000, '[]'::jsonb)->'errors') > 0,
  'W11: break-even preview is blocked'
);
select throws_like(
  $$select public.edit_car_sale(pg_temp.id('k3'), 200000, '2025-02-01', null, '[]'::jsonb)$$,
  '%total capital would go below zero%',
  'W11: break-even edit is blocked'
);
select is(
  (select version from car_sales where car_id = pg_temp.id('k3')),
  1, 'W11: blocked edit changes nothing'
);

-- Company-only car: edit without typed shares, as for record
do $$
begin
  insert into _ids values ('k4', public.create_car(
    '{"reg_no":"T14-CO","purchase_price":100000,"purchased_on":"2025-01-05"}'::jsonb,
    jsonb_build_array(jsonb_build_object('party_id', pg_temp.id('co'), 'amount', 100000))));
  perform public.record_car_sale(pg_temp.id('k4'), 120000, '2025-02-01', null);
end $$;

select lives_ok(
  $$select public.edit_car_sale(p_car_id => pg_temp.id('k4'), p_sale_price => 130000,
      p_sold_on => '2025-02-01', p_buyer => null)$$,
  'company-only edit works without p_shares'
);

set constraints all immediate;

select * from finish();
rollback;
