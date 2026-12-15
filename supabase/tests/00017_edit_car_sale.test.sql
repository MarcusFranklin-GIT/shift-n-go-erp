-- Editing a car sale: entry date, approved periods, no future dates, only changed shares post.
-- Worked examples W9, W11-W16, C4 (docs/worked-examples.md). Plan: docs/plans/bug-edit-car-sale.md.
-- Safe on a database with data: reuses the company party, all other rows are new, rolled back.
begin;
select plan(48);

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
  values ('a0000000-0000-0000-0000-000000000016'::uuid, 'owner16@test.com', '{}');
insert into public.app_owner (user_id) values ('a0000000-0000-0000-0000-000000000016'::uuid);
insert into public.parties (id, kind, name)
  select 'c0000000-0000-0000-0000-000000000016'::uuid, 'company', 'Shift N Go'
  where not exists (select 1 from public.parties where kind = 'company' and deleted_at is null);
select set_config('t.co', (select id::text from public.parties where kind = 'company' and deleted_at is null), true);
insert into public.capital_entries (entry_date, amount, category, reason, source_label, note)
  values ('2025-01-01', 10000000, 'deposit', 'owner_funds', 'test seed', 'test seed');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-0000-0000-000000000016"}';

-- today in India, computed here so the tests do not trust today_ist()
select set_config('t.today', ((now() at time zone 'Asia/Kolkata')::date)::text, true);
select set_config('t.tomorrow', (current_setting('t.today')::date + 1)::text, true);

create temp table _seen (id uuid primary key) on commit drop;

create function pg_temp.id(k text) returns uuid language sql as
  $$ select current_setting('t.' || k)::uuid $$;

-- shares('ravi', '30000', 'co', '50000')
create function pg_temp.shares(variadic p text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('party_id', pg_temp.id(p[i]), 'amount', p[i + 1]::numeric))
  from generate_series(1, array_length(p, 1), 2) i
$$;

create function pg_temp.edit_sql(p_car text, p_price numeric, p_sold_on date, p_shares jsonb,
                                 p_entry date default null, p_buyer text default 'Kumar')
returns text language sql as $$
  select format('select public.edit_car_sale(%L::uuid, %s, %L::date, %L, %L::jsonb%s)',
    pg_temp.id(p_car), p_price, p_sold_on, p_buyer, p_shares,
    case when p_entry is null then '' else format(', p_entry_date => %L::date', p_entry) end)
$$;

-- one value, or the error text (keeps the file running while a function is missing)
create function pg_temp.val(q text) returns text language plpgsql as $$
declare v text;
begin
  execute q into v;
  return v;
exception when others then
  return 'ERROR: ' || sqlerrm;
end $$;

create function pg_temp.default_date(p_car text, p_price numeric, p_sold_on date, p_shares jsonb)
returns text language sql as $$
  select pg_temp.val(format('select public.edit_sale_entry_date(%L::uuid, %s, %L::date, %L::jsonb)',
    pg_temp.id(p_car), p_price, p_sold_on, p_shares))
$$;

-- remember existing ledger and capital rows
create function pg_temp.snap() returns void language sql as $$
  insert into _seen
    select id from public.ledger_entries union all select id from public.capital_entries
  on conflict do nothing
$$;

create function pg_temp.new_ledger(p_car text) returns text language sql as $$
  select coalesce(string_agg(format('%s %s %s', t.key, le.amount, le.date), '; '
           order by t.key, le.amount), 'none')
  from public.ledger_entries le
  join (values ('co'), ('ravi'), ('meena'), ('anil'), ('bala')) k(key) on true
  join lateral (select k.key where le.party_id = nullif(current_setting('t.' || k.key, true), '')::uuid) t on true
  where le.car_id = pg_temp.id(p_car) and le.id not in (select id from _seen)
$$;

create function pg_temp.new_capital(p_car text) returns text language sql as $$
  select coalesce(string_agg(format('%s %s %s', ce.category, ce.amount, ce.entry_date), '; '
           order by ce.seq), 'none')
  from public.capital_entries ce
  where ce.source_table = 'car_sales'
    and ce.source_id in (select id from public.car_sales where car_id = pg_temp.id(p_car))
    and ce.id not in (select id from _seen)
$$;

-- payout = money in the car + (profit) or - (loss) current share; last item is the total
create function pg_temp.payouts(p_car text) returns text language sql as $$
  with s as (select * from public.car_sales where car_id = pg_temp.id(p_car) and deleted_at is null),
  c as (select party_id, total_capital as cap from public.car_capital_summary(pg_temp.id(p_car))),
  p as (
    select c.party_id,
      (c.cap + coalesce(sh.amount, 0)
        * case when s.sale_price >= (select sum(cap) from c) then 1 else -1 end)::numeric(14,2) as pay
    from c cross join s
    left join public.car_sale_shares sh
      on sh.sale_id = s.id and sh.version = s.version and sh.party_id = c.party_id
  )
  select string_agg(format('%s %s', k.key, p.pay), '; ' order by k.key) || '; total ' || sum(p.pay)
  from p join (values ('co'), ('ravi'), ('meena'), ('anil'), ('bala')) k(key)
    on p.party_id = nullif(current_setting('t.' || k.key, true), '')::uuid
$$;

create function pg_temp.fire() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end $$;

-- ============================================================
-- Setup: investors, cars, sales
-- ============================================================
select set_config('t.ravi', public.create_investor('Ravi E16', null, null, 500000, '2025-01-01')::text, true);
select set_config('t.meena', public.create_investor('Meena E16', null, null, 100000, '2025-01-01')::text, true);
select set_config('t.anil', public.create_investor('Anil E16', null, null, 300000, '2025-01-01')::text, true);
select set_config('t.bala', public.create_investor('Bala E16', null, null, 100000, '2025-01-01')::text, true);

create function pg_temp.car(p_key text, p_price numeric, variadic p_funding text[]) returns void language sql as $$
  select set_config('t.' || p_key, public.create_car(
    jsonb_build_object('reg_no', 'T16-' || p_key, 'purchase_price', p_price, 'purchased_on', '2025-01-05'),
    pg_temp.shares(variadic p_funding))::text, true);
  select null::void;
$$;

select pg_temp.car('ka', 400000, 'co', '200000', 'ravi', '200000');
select public.add_car_expense(pg_temp.id('ka'), pg_temp.id('co'), 'repairs', 15000, '2025-01-10');
select public.add_car_expense(pg_temp.id('ka'), pg_temp.id('ravi'), 'RTO', 5000, '2025-01-10');
select pg_temp.car('mh', 400000, 'co', '300000', 'meena', '100000');
select pg_temp.car('tn', 600000, 'co', '200000', 'anil', '300000', 'bala', '100000');
select pg_temp.car('fut', 100000, 'co', '100000');
select pg_temp.car('now', 100000, 'co', '100000');

select public.record_car_sale(pg_temp.id('ka'), 500000, '2025-01-20', 'Kumar',
  pg_temp.shares('ravi', '40000', 'co', '40000'));
select public.record_car_sale(pg_temp.id('mh'), 250000, '2025-01-22', 'Kumar',
  pg_temp.shares('meena', '100000', 'co', '50000'));
select public.record_car_sale(pg_temp.id('tn'), 690000, '2025-03-10', 'Kumar',
  pg_temp.shares('anil', '30000', 'bala', '15000', 'co', '45000'));
select pg_temp.fire();

-- ============================================================
-- W15: today in India, no future dates
-- ============================================================
select is(pg_temp.val($q$select public.today_ist('2025-02-28 19:00+00')$q$), '2025-03-01',
  'W15: today_ist uses India time');
select is(pg_temp.val($q$select public.today_ist()$q$), current_setting('t.today'),
  'W15: today_ist() is today in India');

select throws_ok(
  format($q$select public.record_car_sale(%L::uuid, 120000, %L::date, 'Kumar')$q$,
    pg_temp.id('fut'), current_setting('t.tomorrow')),
  'P0001', 'Sale date cannot be in the future.', 'W15: record with a future sale date is blocked');
select lives_ok(
  format($q$select public.record_car_sale(%L::uuid, 120000, %L::date, 'Kumar')$q$,
    pg_temp.id('now'), current_setting('t.today')),
  'W15: record with sale date today is allowed');
select pg_temp.fire();
select throws_ok(
  pg_temp.edit_sql('now', 130000, current_setting('t.tomorrow')::date, '[]'),
  'P0001', 'Sale date cannot be in the future.', 'W15: edit with a future sale date is blocked');
select throws_ok(
  pg_temp.edit_sql('now', 130000, current_setting('t.today')::date, '[]', current_setting('t.tomorrow')::date),
  'P0001', 'Entry date cannot be in the future.', 'W15: edit with a future entry date is blocked');
select lives_ok(
  pg_temp.edit_sql('now', 130000, current_setting('t.today')::date, '[]', current_setting('t.today')::date),
  'W15: edit dated today is allowed');
select pg_temp.fire();

-- ============================================================
-- W11: the preview of a sold car leaves out its own shares
-- ============================================================
select is(
  (select format('%s %s', x->>'new_total_capital', x->>'new_free_balance')
   from jsonb_array_elements(public.preview_car_sale(pg_temp.id('ka'), 500000,
          pg_temp.shares('ravi', '30000', 'co', '50000'))->'parties') x
   where (x->>'party_id')::uuid = pg_temp.id('ravi')),
  '530000.00 530000.00', 'W11: KA edit preview, Ravi new total and free 5,30,000');

-- ============================================================
-- W13 / C4: no approved statement, default entry date = sale date
-- ============================================================
select is(
  pg_temp.default_date('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000')),
  '2025-01-20', 'W13: default entry date is the sale date');

select pg_temp.snap();
select lives_ok(
  pg_temp.edit_sql('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000')),
  'W13: edit without an entry date');
select pg_temp.fire();
select is(pg_temp.new_ledger('ka'),
  'co -40000.00 2025-01-20; co 50000.00 2025-01-20; ravi -40000.00 2025-01-20; ravi 30000.00 2025-01-20',
  'W13: reversal and new rows dated the sale date');
select is(pg_temp.new_capital('ka'),
  'reversal -255000.00 2025-01-20; car_sale_return 265000.00 2025-01-20',
  'C4: capital reversal and return dated the sale date');
select is(pg_temp.payouts('ka'), 'co 265000.00; ravi 235000.00; total 500000.00',
  'W13: payouts sum to the sale price');

-- chosen entry date; only the current net is reversed (W12)
select pg_temp.snap();
select lives_ok(
  pg_temp.edit_sql('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '40000', 'co', '40000'), '2025-01-25'),
  'W13: edit with a chosen entry date');
select pg_temp.fire();
select is(pg_temp.new_ledger('ka'),
  'co -50000.00 2025-01-25; co 40000.00 2025-01-25; ravi -30000.00 2025-01-25; ravi 40000.00 2025-01-25',
  'W12: exactly 4 rows, dated the chosen date');
select is(pg_temp.new_capital('ka'),
  'reversal -265000.00 2025-01-25; car_sale_return 255000.00 2025-01-25',
  'W13: capital dated the chosen date');
select is(pg_temp.payouts('ka'), 'co 255000.00; ravi 245000.00; total 500000.00',
  'W12: payouts sum to the sale price');

-- ============================================================
-- W9 / W14: January approved
-- ============================================================
select set_config('t.stmt', public.create_statement(pg_temp.id('ravi'), '2025-01-01', '2025-01-31')::text, true);
select public.approve_statement(pg_temp.id('stmt'));

select is(
  pg_temp.default_date('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000')),
  current_setting('t.today'), 'W9: sale date is approved, so the default is today');
select throws_ok(
  pg_temp.edit_sql('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000'), '2025-01-25'),
  'P0001',
  'Entry date 25 Jan 2025 is inside Ravi E16''s approved statement (01 Jan 2025 to 31 Jan 2025). Pick another date.',
  'W14: entry date inside the approved period is blocked');
select throws_ok(
  pg_temp.edit_sql('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000'), '2025-01-31'),
  'P0001',
  'Entry date 31 Jan 2025 is inside Ravi E16''s approved statement (01 Jan 2025 to 31 Jan 2025). Pick another date.',
  'W14: the last day of the period is blocked too');

select throws_ok(
  pg_temp.edit_sql('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000'), '2024-12-31'),
  'P0001',
  'Entry date 31 Dec 2024 is before Ravi E16''s approved statement (01 Jan 2025 to 31 Jan 2025). Pick a later date.',
  'W14: entry date before the approved period is blocked too');

select pg_temp.snap();
select lives_ok(
  pg_temp.edit_sql('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000')),
  'W9: edit after approval with the default date');
select pg_temp.fire();
select is(pg_temp.new_ledger('ka'),
  format('co -40000.00 %1$s; co 50000.00 %1$s; ravi -40000.00 %1$s; ravi 30000.00 %1$s', current_setting('t.today')),
  'W9: rows dated today, none on the sale date');
select is(pg_temp.new_capital('ka'),
  format('reversal -255000.00 %1$s; car_sale_return 265000.00 %1$s', current_setting('t.today')),
  'W9: capital dated today');
select is(pg_temp.payouts('ka'), 'co 265000.00; ravi 235000.00; total 500000.00',
  'W9: payouts sum to the sale price');
select is(
  (select sum(amount) from public.ledger_entries where party_id = pg_temp.id('ravi') and date <= '2025-01-31'),
  540000.00, 'W9: Ravi total at 31 January is still 5,40,000');
select is(
  (select sum(amount) from public.ledger_entries where party_id = pg_temp.id('ravi')),
  530000.00, 'W9: Ravi total capital 5,30,000');

-- W12: same shares, only the buyer changed; no investor is affected, so an approved date is fine
select set_config('t.version',
  (select version::text from public.car_sales where car_id = pg_temp.id('ka') and deleted_at is null), true);
select pg_temp.snap();
select lives_ok(
  pg_temp.edit_sql('ka', 500000, '2025-01-20', pg_temp.shares('ravi', '30000', 'co', '50000'), '2025-01-25', 'Suresh'),
  'W12: save with the same shares');
select pg_temp.fire();
select is(pg_temp.new_ledger('ka'), 'none', 'W12: no ledger row');
select is(pg_temp.new_capital('ka'), 'none', 'W12: no capital row');
select is(
  (select version from public.car_sales where car_id = pg_temp.id('ka') and deleted_at is null),
  current_setting('t.version')::int + 1, 'W12: version + 1');

-- ============================================================
-- W11: W6 re-split is not blocked
-- ============================================================
select lives_ok(
  pg_temp.edit_sql('mh', 250000, '2025-01-22', pg_temp.shares('meena', '90000', 'co', '60000')),
  'W11: Meena 90,000 / company 60,000 is allowed');
select pg_temp.fire();
select is(
  (select sum(amount) from public.ledger_entries where party_id = pg_temp.id('meena')),
  10000.00, 'W11: Meena total capital 10,000');
select is(pg_temp.payouts('mh'), 'co 240000.00; meena 10000.00; total 250000.00',
  'W11: payouts sum to the sale price');

-- ============================================================
-- W14: an investor whose share does not change is not affected
-- ============================================================
select set_config('t.stmt', public.create_statement(pg_temp.id('bala'), '2025-03-01', '2025-03-31')::text, true);
select public.approve_statement(pg_temp.id('stmt'));
select is(
  pg_temp.default_date('tn', 690000, '2025-03-10', pg_temp.shares('anil', '20000', 'bala', '15000', 'co', '55000')),
  '2025-03-10', 'W14: Bala unaffected, default stays the sale date');
select pg_temp.snap();
select lives_ok(
  pg_temp.edit_sql('tn', 690000, '2025-03-10', pg_temp.shares('anil', '20000', 'bala', '15000', 'co', '55000')),
  'W14: edit that leaves Bala unchanged');
select pg_temp.fire();
select is(pg_temp.new_ledger('tn'),
  'anil -30000.00 2025-03-10; anil 20000.00 2025-03-10; co -45000.00 2025-03-10; co 55000.00 2025-03-10',
  'W14: no rows for Bala');
select is(pg_temp.payouts('tn'), 'anil 320000.00; bala 115000.00; co 255000.00; total 690000.00',
  'W14: payouts sum to the sale price');

-- ============================================================
-- Break-even edit keeps its shares for the next edit
-- ============================================================
select lives_ok(
  pg_temp.edit_sql('mh', 400000, '2025-01-22', '[]'),
  'break-even edit is allowed');
select pg_temp.fire();
select is(
  (select string_agg(p.kind || ' ' || sh.amount, '; ' order by p.kind)
   from public.car_sales s
   join public.car_sale_shares sh on sh.sale_id = s.id and sh.version = s.version
   join public.parties p on p.id = sh.party_id
   where s.car_id = pg_temp.id('mh') and s.deleted_at is null),
  'company 0.00; investor 0.00', 'break-even edit writes zero shares for every party');
select is(
  (select sum(amount) from public.ledger_entries where car_id = pg_temp.id('mh')),
  0.00, 'break-even: ledger for the car nets to zero');

-- ============================================================
-- W16: only an ended period can be approved
-- ============================================================
select set_config('t.stmt',
  public.create_statement(pg_temp.id('meena'), '2025-04-01', current_setting('t.tomorrow')::date)::text, true);
select throws_like(
  $$select public.approve_statement(pg_temp.id('stmt'))$$,
  'This statement period ends on %. Approve it on or after that date.',
  'W16: period ending tomorrow cannot be approved');
select is(
  (select status from public.statements where id = pg_temp.id('stmt')),
  'draft', 'W16: blocked statement stays a draft');
select set_config('t.stmt',
  public.create_statement(pg_temp.id('anil'), '2025-04-01', current_setting('t.today')::date)::text, true);
select lives_ok(
  $$select public.approve_statement(pg_temp.id('stmt'))$$,
  'W16: period ending today can be approved');

-- ============================================================
-- Grants and owner check on the new signatures
-- ============================================================
select ok(to_regprocedure('public.edit_car_sale(uuid,numeric,date,text,jsonb,numeric,numeric)') is null,
  'old 7-argument edit_car_sale is dropped');
select ok(coalesce(not has_function_privilege('anon',
    to_regprocedure('public.edit_car_sale(uuid,numeric,date,text,jsonb,numeric,numeric,date)')::oid, 'execute'), false),
  'anon cannot execute edit_car_sale');
select ok(coalesce(not has_function_privilege('anon',
    to_regprocedure('public.edit_sale_entry_date(uuid,numeric,date,jsonb)')::oid, 'execute'), false),
  'anon cannot execute edit_sale_entry_date');
set local request.jwt.claims to '{"sub":"b0000000-0000-0000-0000-000000000099"}';
select throws_ok(
  $$select public.edit_sale_entry_date('00000000-0000-0000-0000-000000000000', 1, '2025-01-01', '[]')$$,
  '42501', 'not allowed', 'non-owner cannot call edit_sale_entry_date');

select * from finish();
rollback;
