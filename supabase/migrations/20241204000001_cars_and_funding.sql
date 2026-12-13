-- M4: Cars, contributions, expenses, and capital summary function.

create table public.cars (
  id                 uuid primary key default gen_random_uuid(),
  kind               text           not null check (kind in ('company_owned', 'investor_funded')),
  reg_no             text,
  make               text,
  model              text,
  year               int,
  purchase_price     numeric(14,2)  not null check (purchase_price > 0),
  listed_price       numeric(14,2)  check (listed_price > 0),
  status             text           not null default 'Available'
                     check (status in ('Available', 'Reserved', 'Sold')),
  profit_pct_company numeric(5,2)   not null default 50
                     check (profit_pct_company >= 0 and profit_pct_company <= 100),
  loss_pct_company   numeric(5,2)   not null default 50
                     check (loss_pct_company >= 0 and loss_pct_company <= 100),
  purchased_on       date           not null,
  created_at         timestamptz    not null default now(),
  updated_at         timestamptz    not null default now(),
  deleted_at         timestamptz
);

alter table public.cars enable row level security;

create policy "owner_only" on public.cars
  for all
  using (public.is_owner());

create trigger audit_cars
  after insert or update or delete on public.cars
  for each row
  execute function public.audit_trigger_fn();

-- Capital put into a car by any party
create table public.car_contributions (
  id         uuid primary key default gen_random_uuid(),
  car_id     uuid           not null references public.cars(id),
  party_id   uuid           not null references public.parties(id),
  amount     numeric(14,2)  not null check (amount > 0),
  date       date           not null,
  created_at timestamptz    not null default now(),
  updated_at timestamptz    not null default now(),
  deleted_at timestamptz
);

alter table public.car_contributions enable row level security;

create policy "owner_only" on public.car_contributions
  for all
  using (public.is_owner());

create trigger audit_car_contributions
  after insert or update or delete on public.car_contributions
  for each row
  execute function public.audit_trigger_fn();

-- Repairs, transport, RTO, etc.
create table public.car_expenses (
  id               uuid primary key default gen_random_uuid(),
  car_id           uuid           not null references public.cars(id),
  paid_by_party_id uuid           not null references public.parties(id),
  category         text           not null,
  amount           numeric(14,2)  not null check (amount > 0),
  date             date           not null,
  note             text,
  created_at       timestamptz    not null default now(),
  updated_at       timestamptz    not null default now(),
  deleted_at       timestamptz
);

alter table public.car_expenses enable row level security;

create policy "owner_only" on public.car_expenses
  for all
  using (public.is_owner());

create trigger audit_car_expenses
  after insert or update or delete on public.car_expenses
  for each row
  execute function public.audit_trigger_fn();

-- Capital summary: contributions + expenses per party for a car.
-- Money math in SQL per golden rule #1.
create or replace function public.car_capital_summary(p_car_id uuid)
returns table (
  party_id      uuid,
  party_name    text,
  party_kind    text,
  contributions numeric,
  expenses      numeric,
  total_capital numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id as party_id,
    p.name as party_name,
    p.kind as party_kind,
    coalesce(c.total, 0) as contributions,
    coalesce(e.total, 0) as expenses,
    coalesce(c.total, 0) + coalesce(e.total, 0) as total_capital
  from parties p
  left join (
    select party_id, sum(amount) as total
    from car_contributions
    where car_id = p_car_id and deleted_at is null
    group by party_id
  ) c on c.party_id = p.id
  left join (
    select paid_by_party_id, sum(amount) as total
    from car_expenses
    where car_id = p_car_id and deleted_at is null
    group by paid_by_party_id
  ) e on e.paid_by_party_id = p.id
  where p.deleted_at is null
    and (c.total is not null or e.total is not null)
  order by p.kind, p.name;
$$;
