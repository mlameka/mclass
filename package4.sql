-- ===== MClass Package 4: programme admin, blocks, modules, timetable, student placement =====
-- Run this whole file once in Supabase > SQL Editor (after package2.sql and package3.sql). Safe to run twice.

create or replace function public.mc_group() returns text language sql stable security definer set search_path=public as
$$ select course_group from public.users where auth_id = auth.uid() limit 1 $$;

-- blocks: a period (for example BLOCK ONE, 2 Nov - 6 Dec 2026) inside a group, year and semester
create table if not exists public.blocks(
  id uuid primary key default gen_random_uuid(),
  course_group text not null, year_of_study int not null, semester int not null,
  name text not null, start_date date not null, end_date date not null,
  created_at timestamptz default now(), check (end_date >= start_date));

-- programme details shown at the top of the student module list
create table if not exists public.programme_info(
  id uuid primary key default gen_random_uuid(),
  course_group text not null, year_of_entry int not null, programme text not null,
  study_years int not null, modules_count int not null,
  unique (course_group, year_of_entry));

-- where each student is placed
alter table public.users add column if not exists year_of_study int;
alter table public.users add column if not exists semester int;
alter table public.users add column if not exists block_id uuid references public.blocks(id) on delete set null;

-- modules and timetable rows belong to a block and disappear with it
alter table public.modules add column if not exists block_id uuid references public.blocks(id) on delete cascade;
alter table public.modules add column if not exists year_of_study int;
alter table public.modules add column if not exists semester int;
alter table public.timetable add column if not exists block_id uuid references public.blocks(id) on delete cascade;
alter table public.timetable add column if not exists year_of_study int;
alter table public.timetable add column if not exists semester int;

-- the modules a student has selected and saved
create table if not exists public.student_modules(
  id uuid primary key default gen_random_uuid(),
  reg_no text not null, module_id text not null, created_at timestamptz default now(),
  unique (reg_no, module_id));

-- allow the new role name if the users table limits the allowed roles
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid='public.users'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%role%' loop
    execute format('alter table public.users drop constraint %I', c.conname);
  end loop;
end $$;

-- security
alter table public.blocks enable row level security;
alter table public.programme_info enable row level security;
alter table public.student_modules enable row level security;

drop policy if exists blocks_read on public.blocks;
create policy blocks_read on public.blocks for select to authenticated using (true);
drop policy if exists blocks_padmin on public.blocks;
create policy blocks_padmin on public.blocks for all to authenticated
  using (mc_has_role('padmin') and course_group = mc_group()) with check (mc_has_role('padmin') and course_group = mc_group());

drop policy if exists pinfo_read on public.programme_info;
create policy pinfo_read on public.programme_info for select to authenticated using (true);
drop policy if exists pinfo_padmin on public.programme_info;
create policy pinfo_padmin on public.programme_info for all to authenticated
  using (mc_has_role('padmin') and course_group = mc_group()) with check (mc_has_role('padmin') and course_group = mc_group());

drop policy if exists sm_read on public.student_modules;
create policy sm_read on public.student_modules for select to authenticated using (reg_no = mc_reg() or (mc_has_role('padmin') or mc_has_role('admin') or mc_has_role('lecturer')));
drop policy if exists sm_insert on public.student_modules;
create policy sm_insert on public.student_modules for insert to authenticated with check (mc_role()='student' and reg_no = mc_reg());
drop policy if exists sm_delete on public.student_modules;
create policy sm_delete on public.student_modules for delete to authenticated using (mc_role()='student' and reg_no = mc_reg());

-- programme admins manage the modules, notes and timetable of their own group
drop policy if exists modules_padmin on public.modules;
create policy modules_padmin on public.modules for all to authenticated
  using (mc_has_role('padmin') and course_group = mc_group()) with check (mc_has_role('padmin') and course_group = mc_group());
drop policy if exists mfiles_padmin on public.module_files;
create policy mfiles_padmin on public.module_files for all to authenticated
  using (mc_has_role('padmin') and course_group = mc_group()) with check (mc_has_role('padmin') and course_group = mc_group());
drop policy if exists tt_padmin on public.timetable;
create policy tt_padmin on public.timetable for all to authenticated
  using (mc_has_role('padmin') and course_group = mc_group()) with check (mc_has_role('padmin') and course_group = mc_group());

-- list and search the students of the programme admin's group (and students not yet in any group)
create or replace function public.padmin_list_students(p_q text default '')
returns table(reg_no text, name text, course_group text, year_of_study int, semester int, block_id uuid)
language sql stable security definer set search_path=public as $$
  select u.reg_no, u.name, u.course_group, u.year_of_study, u.semester, u.block_id
  from public.users u
  where public.mc_has_role('padmin') and u.role='student'
    and (u.course_group = public.mc_group() or coalesce(u.course_group,'')='')
    and (coalesce(p_q,'')='' or u.reg_no ilike '%'||p_q||'%' or u.name ilike '%'||p_q||'%')
  order by u.reg_no limit 300 $$;

-- place a student in a year, semester and block
create or replace function public.padmin_set_placement(p_reg text, p_year int, p_sem int, p_block uuid)
returns void language plpgsql security definer set search_path=public as $$
declare g text; u record; b record;
begin
  if not public.mc_has_role('padmin') then raise exception 'Only a programme admin can do this'; end if;
  g := public.mc_group();
  select * into u from public.users where reg_no = p_reg and role = 'student';
  if not found then raise exception 'Student not found'; end if;
  if coalesce(u.course_group,'') <> '' and u.course_group <> g then raise exception 'This student belongs to another group'; end if;
  select * into b from public.blocks where id = p_block and course_group = g;
  if not found then raise exception 'Block not found in your group'; end if;
  update public.users set course_group = g, year_of_study = p_year, semester = p_sem, block_id = p_block where reg_no = p_reg;
end $$;

-- delete finished blocks together with their modules, notes, selections and timetable (runs when anyone opens the app)
create or replace function public.mc_purge_expired() returns void language plpgsql security definer set search_path=public as $$
begin
  delete from public.module_files where module_id::text in (select id::text from public.modules where block_id in (select id from public.blocks where end_date < current_date));
  delete from public.student_modules where module_id in (select id::text from public.modules where block_id in (select id from public.blocks where end_date < current_date));
  delete from public.blocks where end_date < current_date;
end $$;

grant execute on function public.mc_group() to authenticated;
grant execute on function public.padmin_list_students(text) to authenticated;
grant execute on function public.padmin_set_placement(text,int,int,uuid) to authenticated;
grant execute on function public.mc_purge_expired() to authenticated;
