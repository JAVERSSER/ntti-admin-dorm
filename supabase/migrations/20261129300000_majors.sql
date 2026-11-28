-- =============================================================================
-- Majors: the list for "Major" on the resident form (Majors page).
-- Works like degrees: hide with is_active instead of deleting.
--
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.majors (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 160),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists majors_name_key on public.majors (lower(name));

drop trigger if exists majors_updated_at on public.majors;
create trigger majors_updated_at before update on public.majors
  for each row execute function public.set_updated_at();
drop trigger if exists audit_majors on public.majors;
create trigger audit_majors after insert or update or delete on public.majors
  for each row execute function public.audit_row_change();

alter table public.majors enable row level security;
drop policy if exists majors_select on public.majors;
drop policy if exists majors_insert on public.majors;
drop policy if exists majors_update on public.majors;
create policy majors_select on public.majors for select to authenticated using (public.is_admin());
create policy majors_insert on public.majors for insert to authenticated with check (public.is_admin());
create policy majors_update on public.majors for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.majors from anon;

-- Start with the majors residents already have.
insert into public.majors (name, sort_order)
select distinct on (lower(trim(major))) trim(major), 100
from public.dorm_residents
where major is not null and char_length(trim(major)) between 1 and 160
on conflict do nothing;
