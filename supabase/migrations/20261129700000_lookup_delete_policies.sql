-- Let admins delete schools, rooms, grades, majors and degrees from the
-- Actions column. Past payments and residents store these as text, so
-- removing a row never breaks existing records.
drop policy if exists institutions_delete on public.institutions;
create policy institutions_delete on public.institutions for delete to authenticated using (public.is_admin());

drop policy if exists rooms_delete on public.rooms;
create policy rooms_delete on public.rooms for delete to authenticated using (public.is_admin());

drop policy if exists grades_delete on public.grades;
create policy grades_delete on public.grades for delete to authenticated using (public.is_admin());

drop policy if exists majors_delete on public.majors;
create policy majors_delete on public.majors for delete to authenticated using (public.is_admin());

drop policy if exists degrees_delete on public.degrees;
create policy degrees_delete on public.degrees for delete to authenticated using (public.is_admin());
