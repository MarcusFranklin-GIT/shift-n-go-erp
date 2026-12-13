-- M1: audit_log table and generic trigger function
-- Records every insert/update/delete on audited tables. Not editable from the app.

create table public.audit_log (
  id         bigint generated always as identity primary key,
  table_name text        not null,
  row_id     uuid        not null,
  action     text        not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data   jsonb,
  new_data   jsonb,
  changed_by uuid        references auth.users(id),
  changed_at timestamptz not null default now()
);

alter table public.audit_log enable row level security;

create policy "owner_only" on public.audit_log
  for all
  using (public.is_owner());

-- Prevent any updates or deletes on audit_log rows
create or replace function public.audit_log_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_log rows are immutable';
end;
$$;

create trigger prevent_audit_log_mutation
  before update or delete on public.audit_log
  for each row
  execute function public.audit_log_immutable();

-- Generic trigger function to write audit entries
create or replace function public.audit_trigger_fn()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
begin
  if tg_op = 'DELETE' then
    rid := old.id;
    insert into public.audit_log (table_name, row_id, action, old_data, changed_by)
    values (tg_table_name, rid, tg_op, to_jsonb(old), auth.uid());
    return old;
  elsif tg_op = 'UPDATE' then
    rid := new.id;
    insert into public.audit_log (table_name, row_id, action, old_data, new_data, changed_by)
    values (tg_table_name, rid, tg_op, to_jsonb(old), to_jsonb(new), auth.uid());
    return new;
  else
    rid := new.id;
    insert into public.audit_log (table_name, row_id, action, new_data, changed_by)
    values (tg_table_name, rid, tg_op, to_jsonb(new), auth.uid());
    return new;
  end if;
end;
$$;

-- Attach audit trigger to app_owner
create trigger audit_app_owner
  after insert or update or delete on public.app_owner
  for each row
  execute function public.audit_trigger_fn();
