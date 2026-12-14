-- F7: Dashboard and company items polish (R10, R11).
-- R10: totals from SQL, not JS floats.
-- R11: generate_due_office_expenses() creates monthly "Paid?" reminders.

-- company_items_summary: all money totals in SQL
create or replace function public.company_items_summary()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'commissions_total',
      (select coalesce(sum(amount), 0) from commissions where deleted_at is null),
    'ps_income',
      (select coalesce(sum(final_price - owner_price), 0)
       from ps_cars where status = 'Sold' and deleted_at is null),
    'receivables_open',
      (select coalesce(sum(amount), 0)
       from receivables_payables where direction = 'receivable' and settled = false and deleted_at is null),
    'payables_open',
      (select coalesce(sum(amount), 0)
       from receivables_payables where direction = 'payable' and settled = false and deleted_at is null),
    'expenses_unpaid',
      (select coalesce(sum(amount), 0)
       from office_expenses where paid = false and deleted_at is null),
    'expenses_paid',
      (select coalesce(sum(amount), 0)
       from office_expenses where paid = true and deleted_at is null)
  );
$$;

-- generate_due_office_expenses: idempotent, creates this month's unpaid
-- rows from active templates. Safe to call on every dashboard load.
create or replace function public.generate_due_office_expenses()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
  v_tmpl  record;
  v_due   date;
  v_month_start date;
begin
  if not public.is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  v_month_start := date_trunc('month', current_date)::date;

  for v_tmpl in
    select * from office_expense_templates
      where active = true and deleted_at is null
  loop
    v_due := v_month_start + (least(v_tmpl.day_of_month, extract(day from (v_month_start + interval '1 month' - interval '1 day'))::int) - 1);

    if not exists (
      select 1 from office_expenses
        where template_id = v_tmpl.id
          and due_on >= v_month_start
          and due_on < v_month_start + interval '1 month'
          and deleted_at is null
    ) then
      insert into office_expenses (template_id, name, amount, due_on)
        values (v_tmpl.id, v_tmpl.name, v_tmpl.amount, v_due);
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

-- Extend dashboard_summary with money-in-stock and sold-this-month
create or replace function public.dashboard_summary()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'cars_available',  (select count(*) from cars where status = 'Available' and deleted_at is null),
    'cars_reserved',   (select count(*) from cars where status = 'Reserved' and deleted_at is null),
    'cars_sold',       (select count(*) from cars where status = 'Sold' and deleted_at is null),
    'money_in_stock',  (select coalesce(sum(cc.amount), 0)
                        from car_contributions cc
                        join cars c on c.id = cc.car_id
                        where c.status in ('Available', 'Reserved') and c.deleted_at is null and cc.deleted_at is null)
                       +
                       (select coalesce(sum(ce.amount), 0)
                        from car_expenses ce
                        join cars c on c.id = ce.car_id
                        where c.status in ('Available', 'Reserved') and c.deleted_at is null and ce.deleted_at is null),
    'sold_this_month', (select count(*)
                        from car_sales cs
                        where cs.deleted_at is null
                          and cs.sold_on >= date_trunc('month', current_date)::date),
    'ps_available',    (select count(*) from ps_cars where status = 'Available' and deleted_at is null),
    'ps_sold',         (select count(*) from ps_cars where status = 'Sold' and deleted_at is null),
    'ps_income',       (select coalesce(sum(final_price - owner_price), 0) from ps_cars where status = 'Sold' and deleted_at is null),
    'commissions_total', (select coalesce(sum(amount), 0) from commissions where deleted_at is null),
    'expenses_unpaid', (select coalesce(sum(amount), 0) from office_expenses where paid = false and deleted_at is null),
    'expenses_paid',   (select coalesce(sum(amount), 0) from office_expenses where paid = true and deleted_at is null),
    'receivables',     (select coalesce(sum(amount), 0) from receivables_payables where direction = 'receivable' and settled = false and deleted_at is null),
    'payables',        (select coalesce(sum(amount), 0) from receivables_payables where direction = 'payable' and settled = false and deleted_at is null),
    'due_expenses',    (select coalesce(jsonb_agg(jsonb_build_object(
                          'id', oe.id,
                          'name', oe.name,
                          'amount', oe.amount,
                          'due_on', oe.due_on
                        )), '[]'::jsonb)
                        from office_expenses oe
                        where oe.paid = false and oe.deleted_at is null
                          and oe.due_on <= current_date + interval '7 days'
                        )
  );
$$;

grant execute on function public.company_items_summary() to authenticated;
grant execute on function public.generate_due_office_expenses() to authenticated;
