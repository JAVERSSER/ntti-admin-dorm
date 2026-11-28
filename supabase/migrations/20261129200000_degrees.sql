-- =============================================================================
-- Degrees: the suggestion list for "Degree" on the resident form (Degrees page).
-- Works like grades: hide with is_active instead of deleting.
--
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.degrees (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 80),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists degrees_name_key on public.degrees (lower(name));

drop trigger if exists degrees_updated_at on public.degrees;
create trigger degrees_updated_at before update on public.degrees
  for each row execute function public.set_updated_at();
drop trigger if exists audit_degrees on public.degrees;
create trigger audit_degrees after insert or update or delete on public.degrees
  for each row execute function public.audit_row_change();

alter table public.degrees enable row level security;
drop policy if exists degrees_select on public.degrees;
drop policy if exists degrees_insert on public.degrees;
drop policy if exists degrees_update on public.degrees;
create policy degrees_select on public.degrees for select to authenticated using (public.is_admin());
create policy degrees_insert on public.degrees for insert to authenticated with check (public.is_admin());
create policy degrees_update on public.degrees for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.degrees from anon;

-- Start with the list that used to be built in.
insert into public.degrees (name, sort_order) values
  ('Bachelor''s degree', 10), ('Associate degree', 20), ('C1', 30), ('C2', 40), ('C3', 50)
on conflict do nothing;
