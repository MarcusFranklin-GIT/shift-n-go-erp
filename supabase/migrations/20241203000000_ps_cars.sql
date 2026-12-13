-- M3: Park & Sell cars
-- Third-party cars the business sells on consignment.
-- Income = final_price - owner_price, recorded only when status = 'Sold'.

create table public.ps_cars (
  id                uuid primary key default gen_random_uuid(),
  owner_name        text           not null,
  owner_phone       text,
  owner_price       numeric(14,2)  not null check (owner_price > 0),
  listed_price      numeric(14,2)  not null check (listed_price > 0),
  status            text           not null default 'Available'
                    check (status in ('Available', 'Reserved', 'Sold', 'Unavailable')),
  final_price       numeric(14,2)  check (final_price > 0),
  sold_on           date,
  created_at        timestamptz    not null default now(),
  updated_at        timestamptz    not null default now(),
  deleted_at        timestamptz,

  constraint sold_requires_final_price
    check (
      (status = 'Sold' and final_price is not null and sold_on is not null)
      or
      (status <> 'Sold' and final_price is null and sold_on is null)
    )
);

alter table public.ps_cars enable row level security;

create policy "owner_only" on public.ps_cars
  for all
  using (public.is_owner());

create trigger audit_ps_cars
  after insert or update or delete on public.ps_cars
  for each row
  execute function public.audit_trigger_fn();

-- Record a Park & Sell sale (money write via SQL function per golden rule #4).
-- Sets status to Sold, records final_price and sold_on.
create or replace function public.record_ps_sale(
  p_car_id     uuid,
  p_final_price numeric
)
returns public.ps_cars
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.ps_cars;
begin
  if p_final_price is null or p_final_price <= 0 then
    raise exception 'final_price must be positive';
  end if;

  update public.ps_cars
  set
    status      = 'Sold',
    final_price = p_final_price,
    sold_on     = current_date,
    updated_at  = now()
  where id = p_car_id
    and deleted_at is null
    and status in ('Available', 'Reserved')
  returning * into result;

  if result is null then
    raise exception 'car not found or not in a sellable status';
  end if;

  return result;
end;
$$;

-- Cancel a Park & Sell sale (reverses income).
-- Resets status to Available, clears final_price and sold_on.
create or replace function public.cancel_ps_sale(
  p_car_id uuid
)
returns public.ps_cars
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.ps_cars;
begin
  update public.ps_cars
  set
    status      = 'Available',
    final_price = null,
    sold_on     = null,
    updated_at  = now()
  where id = p_car_id
    and deleted_at is null
    and status = 'Sold'
  returning * into result;

  if result is null then
    raise exception 'car not found or not currently sold';
  end if;

  return result;
end;
$$;
