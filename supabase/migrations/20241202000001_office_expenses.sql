-- M2: Office expense templates and actual expense payments.
-- Recurring items (rent, salary) create reminders; nothing is paid automatically.

create table public.office_expense_templates (
  id           uuid primary key default gen_random_uuid(),
  name         text           not null,
  amount       numeric(14,2)  not null check (amount > 0),
  day_of_month int            not null check (day_of_month between 1 and 31),
  active       boolean        not null default true,
  created_at   timestamptz    not null default now(),
  updated_at   timestamptz    not null default now(),
  deleted_at   timestamptz
);

alter table public.office_expense_templates enable row level security;

create policy "owner_only" on public.office_expense_templates
  for all
  using (public.is_owner());

create trigger audit_office_expense_templates
  after insert or update or delete on public.office_expense_templates
  for each row
  execute function public.audit_trigger_fn();

create table public.office_expenses (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid           references public.office_expense_templates(id),
  name        text           not null,
  amount      numeric(14,2)  not null check (amount > 0),
  due_on      date           not null,
  paid        boolean        not null default false,
  paid_on     date,
  created_at  timestamptz    not null default now(),
  updated_at  timestamptz    not null default now(),
  deleted_at  timestamptz
);

alter table public.office_expenses enable row level security;

create policy "owner_only" on public.office_expenses
  for all
  using (public.is_owner());

create trigger audit_office_expenses
  after insert or update or delete on public.office_expenses
  for each row
  execute function public.audit_trigger_fn();
