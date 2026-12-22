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

-- T1-3: Functions exist
select ok(
  exists(select 1 from pg_proc where proname = 'company_items_summary'),
  'company_items_summary function exists'
);
select ok(
  exists(select 1 from pg_proc where proname = 'generate_due_office_expenses'),
  'generate_due_office_expenses function exists'
);
select ok(
  exists(select 1 from pg_proc where proname = 'dashboard_summary'),
  'dashboard_summary function exists (extended)'
);

-- Set up owner auth context
insert into auth.users (id, email, raw_user_meta_data)
  values ('a0000000-0000-0000-0000-000000000013'::uuid, 'owner13@test.com', '{}')
  on conflict do nothing;
insert into public.app_owner (user_id)
  values ('a0000000-0000-0000-0000-000000000013'::uuid)
  on conflict do nothing;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000013"}';

-- T4: dashboard_summary includes new keys
do $$
declare
  v_summary jsonb;
begin
  v_summary := (select dashboard_summary());
  if not (v_summary ? 'money_in_stock') then
    raise exception 'missing money_in_stock';
  end if;
  if not (v_summary ? 'sold_this_month') then
    raise exception 'missing sold_this_month';
  end if;
  if not (v_summary ? 'due_expenses') then
    raise exception 'missing due_expenses';
  end if;
end $$;
select pass('dashboard_summary has money_in_stock, sold_this_month, due_expenses');

-- T5: dashboard_summary still has no confidential data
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

-- T6-8: generate_due_office_expenses
-- Insert template as owner via RLS (owner_only policy allows all)
do $$
declare
  v_tmpl_id uuid;
  v_count int;
begin
  insert into office_expense_templates (name, amount, day_of_month)
    values ('Test Rent', 25000, 1)
    returning id into v_tmpl_id;

  v_count := (select generate_due_office_expenses());
  if v_count <> 1 then
    raise exception 'T6 FAIL: expected 1 expense generated, got %', v_count;
  end if;

  v_count := (select generate_due_office_expenses());
  if v_count <> 0 then
    raise exception 'T7 FAIL: expected 0 (idempotent), got %', v_count;
  end if;
end $$;

select pass('generate_due_office_expenses creates expenses from templates');
select pass('generate_due_office_expenses is idempotent');

-- T8: generated expense exists and is unpaid
select ok(
  exists(select 1 from office_expenses where name = 'Test Rent' and paid = false and deleted_at is null),
  'generated expense is unpaid'
);

-- T9: company_items_summary returns correct totals
do $$
declare
  v_summary jsonb;
begin
  v_summary := (select company_items_summary());
  if (v_summary->>'expenses_unpaid')::numeric < 25000 then
    raise exception 'T9 FAIL: expenses_unpaid should include the generated expense';
  end if;
end $$;
select pass('company_items_summary includes generated expense total');

-- T10: Non-owner blocked
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-0000-0000-000000000099"}';

select throws_ok(
  $$select generate_due_office_expenses()$$,
  '42501',
  'not allowed',
  'generate_due_office_expenses blocked for non-owner'
);

select * from finish();
rollback;
