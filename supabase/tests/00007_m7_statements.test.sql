begin;
select plan(10);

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

-- Schema checks
select ok(
  (select relrowsecurity from pg_class where relname = 'statements'),
  'statements has RLS enabled'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'statements' and policyname in ('owner_only', 'owner_select_only')),
  'statements has owner policy'
);
select ok(
  exists(select 1 from information_schema.triggers where event_object_table = 'statements' and trigger_name = 'audit_statements'),
  'statements has audit trigger'
);

-- Functions exist
select ok(
  exists(select 1 from pg_proc where proname = 'approve_statement'),
  'approve_statement function exists'
);
select ok(
  not exists(select 1 from pg_proc where proname = 'record_payout'),
  'record_payout function is dropped'
);
select ok(
  exists(select 1 from pg_proc where proname = 'investor_balances'),
  'investor_balances function exists'
);
select ok(
  exists(select 1 from pg_proc where proname = 'dashboard_summary'),
  'dashboard_summary function exists'
);

-- Set up owner auth context for functional tests
insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-00000000cc07'::uuid, 'owner_m7@test.com', '{}')
  on conflict do nothing;
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-00000000cc07'::uuid)
  on conflict do nothing;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-00000000cc07"}';

-- Dashboard summary does NOT include confidential data
do $$
declare
  v_summary jsonb;
begin
  v_summary := (select dashboard_summary());
  if v_summary ? 'confidential' then
    raise exception 'dashboard_summary must not include confidential data';
  end if;
end $$;

select pass('dashboard_summary does not expose confidential data');

-- Withdrawal (payout) creates negative ledger entry
-- Use create_investor (F3 function) to properly set up investor with deposit
do $$
declare
  inv_id uuid;
begin
  inv_id := public.create_investor('Test Investor M7', null, null, 100000, '2024-06-01');
  perform set_config('test.m7_inv_id', inv_id::text, true);

  perform record_investor_withdrawal(inv_id, 50000, '2024-07-01', null);
end $$;

select is(
  (select sum(amount) from ledger_entries
   where party_id = current_setting('test.m7_inv_id')::uuid and deleted_at is null),
  50000.00::numeric,
  'payout reduces investor balance correctly'
);

-- Statement approve workflow
do $$
declare
  stmt_id uuid;
  inv_id uuid := current_setting('test.m7_inv_id')::uuid;
begin
  stmt_id := public.create_statement(inv_id, '2024-01-01', '2024-06-30');
  perform approve_statement(stmt_id);
  perform set_config('test.m7_stmt_id', stmt_id::text, true);
end $$;

select is(
  (select status from statements where id = current_setting('test.m7_stmt_id')::uuid),
  'approved',
  'approve_statement sets status to approved'
);

select * from finish();
rollback;
