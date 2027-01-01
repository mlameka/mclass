-- MCLASS: enforce Programme Admin ownership of modules and timetables.
-- Main Admin and lecturers may upload files to existing programme modules,
-- but cannot create/edit/delete modules or timetable entries.
-- Run after package4.sql. Safe to rerun.

do $$
declare p record;
begin
  -- PostgreSQL policies are permissive by default: an older broad policy can
  -- silently override a newer role-specific policy. Remove every existing
  -- policy on these three tables before installing the intended rules.
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('modules', 'module_files', 'timetable')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

alter table public.modules enable row level security;
alter table public.module_files enable row level security;
alter table public.timetable enable row level security;

-- Modules: everyone authenticated can view; only the Programme Admin for
-- the group can create, change or delete modules.
create policy modules_authenticated_read
on public.modules for select to authenticated
using (true);

create policy modules_padmin_manage
on public.modules for all to authenticated
using (public.mc_has_role('padmin') and course_group = public.mc_group())
with check (public.mc_has_role('padmin') and course_group = public.mc_group());

-- Module files: authenticated users can view/download. PAdmin controls all
-- file management. Main Admin and lecturers can upload to modules that
-- already exist in their assigned programme group.
create policy module_files_authenticated_read
on public.module_files for select to authenticated
using (true);

create policy module_files_padmin_manage
on public.module_files for all to authenticated
using (public.mc_has_role('padmin') and course_group = public.mc_group())
with check (public.mc_has_role('padmin') and course_group = public.mc_group());

create policy module_files_staff_upload
on public.module_files for insert to authenticated
with check (
  (public.mc_has_role('admin') or public.mc_has_role('lecturer'))
  and course_group = public.mc_group()
  and exists (
    select 1 from public.modules m
    where m.id::text = module_files.module_id::text
      and m.course_group = public.mc_group()
  )
);

-- Timetable: everyone authenticated can view; only PAdmin manages entries.
create policy timetable_authenticated_read
on public.timetable for select to authenticated
using (true);

create policy timetable_padmin_manage
on public.timetable for all to authenticated
using (public.mc_has_role('padmin') and course_group = public.mc_group())
with check (public.mc_has_role('padmin') and course_group = public.mc_group());
