begin;
select plan(10);

-- Schema checks
select ok(
  (select relrowsecurity from pg_class where relname = 'statements'),
  'statements has RLS enabled'
);
select ok(
  exists(select 1 from pg_policies where tablename = 'statements' and policyname = 'owner_only'),
  'statements has owner_only policy'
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
  exists(select 1 from pg_proc where proname = 'record_payout'),
  'record_payout function exists'
);
select ok(
  exists(select 1 from pg_proc where proname = 'investor_balances'),
  'investor_balances function exists'
);
select ok(
  exists(select 1 from pg_proc where proname = 'dashboard_summary'),
  'dashboard_summary function exists'
);

-- Dashboard summary does NOT include confidential data
do $$
declare
  v_summary jsonb;
begin
  v_summary := (select dashboard_summary());
  -- Verify no confidential key exists
  if v_summary ? 'confidential' then
    raise exception 'dashboard_summary must not include confidential data';
  end if;
end $$;

select pass('dashboard_summary does not expose confidential data');

-- Payout creates negative ledger entry
do $$
declare
  co uuid;
  inv_id uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
begin
  select id into co from parties where kind = 'company' and deleted_at is null;

  insert into parties (id, kind, name) values (inv_id, 'investor', 'Test Investor');

  -- Give investor a balance via a fake capital_return entry
  insert into ledger_entries (party_id, type, amount, date, ref)
    values (inv_id, 'capital_return', 100000, '2024-06-01', 'test');

  perform record_payout(inv_id, 50000, '2024-07-01');
end $$;

select is(
  (select sum(amount) from ledger_entries
   where party_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and deleted_at is null),
  50000.00::numeric,
  'payout reduces investor balance correctly'
);

-- Statement approve workflow
do $$
declare
  stmt_id uuid;
begin
  insert into statements (id, party_id, period_from, period_to, status)
    values (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2024-01-01', '2024-06-30', 'draft')
    returning id into stmt_id;
  perform approve_statement(stmt_id);
end $$;

select is(
  (select status from statements where deleted_at is null limit 1),
  'approved',
  'approve_statement sets status to approved'
);

select * from finish();
rollback;
