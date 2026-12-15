-- Retired: replaced by 00011_sale_engine_v2.test.sql (F5).
-- The old %-based profit engine was replaced by manual typed shares in F5.
begin;
select plan(1);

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
select pass('old profit engine test retired — see 00011_sale_engine_v2.test.sql');
select * from finish();
rollback;
