-- DEV AND CI ONLY. Sample data for running the pgTAP suite on a DB that holds data.
-- Never run against a remote or real database. It commits, and refuses to run unless the DB is empty.
-- Usage (after `supabase db reset`):
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -f scripts/db/seed-sample-data.sql
\set ON_ERROR_STOP on

begin;

do $$
begin
  if exists (select 1 from auth.users)
     or exists (select 1 from public.app_owner)
     or exists (select 1 from public.parties where kind <> 'company')
     or exists (select 1 from public.cars)
     or exists (select 1 from public.capital_entries) then
    raise exception 'seed-sample-data: database is not empty, run `supabase db reset` first';
  end if;
end $$;

insert into auth.users (id, email, raw_user_meta_data)
  values ('5eed0000-0000-0000-0000-000000000001', 'sample-owner@example.test', '{}');
insert into public.app_owner (user_id)
  values ('5eed0000-0000-0000-0000-000000000001');

set local role authenticated;
set local request.jwt.claims to '{"sub":"5eed0000-0000-0000-0000-000000000001"}';

do $$
declare
  v_co    uuid := (select id from public.parties where kind = 'company' and deleted_at is null);
  v_ravi  uuid;
  v_meena uuid;
  v_car   uuid;
begin
  v_ravi  := public.create_investor('Ravi', null, null, 500000, '2025-01-01');
  v_meena := public.create_investor('Meena', null, null, 300000, '2025-01-01');
  perform public.create_investor('Asha', null, null, 200000, '2025-01-01');

  perform public.record_capital_deposit(2000000, '2025-01-02', 'owner_funds', 'sample opening cash');

  -- sold car with a company contribution
  v_car := public.create_car(
    '{"reg_no":"KA-01","purchase_price":400000,"purchased_on":"2025-01-15"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', v_co, 'amount', 200000),
      jsonb_build_object('party_id', v_ravi, 'amount', 200000)));
  perform public.add_car_expense(v_car, v_co, 'repairs', 15000, '2025-01-16');
  perform public.add_car_expense(v_car, v_ravi, 'rto', 5000, '2025-01-17');
  perform public.record_car_sale(
    v_car, 500000, '2025-02-01', 'Sample Buyer',
    jsonb_build_array(
      jsonb_build_object('party_id', v_ravi, 'amount', 40000),
      jsonb_build_object('party_id', v_co, 'amount', 40000)));

  -- unsold car
  perform public.create_car(
    '{"reg_no":"MH-01","purchase_price":300000,"purchased_on":"2025-03-01"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('party_id', v_co, 'amount', 200000),
      jsonb_build_object('party_id', v_meena, 'amount', 100000)));

  perform public.record_confidential_profit(25000, '2025-02-02', v_car, 'sample');

  insert into public.office_expense_templates (name, amount, day_of_month)
    values ('Sample rent', 12000, 5);

  insert into public.commissions (kind, description, amount, received_on)
    values ('car_deal_buyer', 'sample commission', 8000, '2025-02-10');

  insert into public.ps_cars (owner_name, owner_price, listed_price)
    values ('Sample P&S owner', 250000, 275000);

  perform public.approve_statement(public.create_statement(v_ravi, '2025-01-01', '2025-02-28'));
end $$;

commit;
