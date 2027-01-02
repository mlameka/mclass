-- ===== MClass Package 2: Academic tab, marks, coursework, grades =====
-- Run this whole file once in Supabase > SQL Editor. It is safe to run twice.

-- helper functions used by the security rules
create or replace function public.mc_role() returns text language sql stable security definer set search_path=public as
$$ select role from public.users where auth_id = auth.uid() limit 1 $$;
create or replace function public.mc_reg() returns text language sql stable security definer set search_path=public as
$$ select reg_no from public.users where auth_id = auth.uid() limit 1 $$;

-- module credit units (default 3; edit per module)
alter table public.modules add column if not exists credit_units int default 3;

-- academic year and pass mark (one row)
create table if not exists public.academic_settings(
  id int primary key default 1 check (id = 1),
  pass_mark int not null default 50,
  academic_year text not null default '2026/2027');
insert into public.academic_settings(id) values (1) on conflict (id) do nothing;

-- grades set by the main admin
create table if not exists public.grade_scale(
  id bigint generated always as identity primary key,
  min_score int not null, max_score int not null,
  grade text not null, points numeric(3,1) not null, comment text);
-- starter scale (the Academic Registrar manages the grade ranges)
insert into public.grade_scale(min_score,max_score,grade,points,comment)
select * from (values
 (80,100,'A',5.0,'Excellent'),(75,79,'B+',4.5,'Very good'),(70,74,'B',4.0,'Good'),(65,69,'C+',3.5,'Fairly good'),
 (60,64,'C',3.0,'Fair'),(55,59,'D+',2.5,'Pass'),(50,54,'D',2.0,'Marginal pass'),(0,49,'F',0.0,'Fail')) v
where not exists (select 1 from public.grade_scale);

-- coursework (like assignments, with opening and closing times)
create table if not exists public.coursework(
  id uuid primary key default gen_random_uuid(),
  title text not null, module text, description text, file_link text, course_group text,
  start_at timestamptz, deadline timestamptz not null, university text default 'PEARLBRIDGE UNIVERSITY',
  created_at timestamptz default now());
create table if not exists public.coursework_answers(
  id uuid primary key default gen_random_uuid(),
  coursework_id uuid references public.coursework(id) on delete cascade,
  reg_no text not null, name text, course_group text, answer_link text, university text default 'PEARLBRIDGE UNIVERSITY',
  created_at timestamptz default now());

-- marks: one row per student, kind, module and academic year
create table if not exists public.marks(
  id uuid primary key default gen_random_uuid(),
  reg_no text not null, student_name text,
  kind text not null check (kind in ('exam','coursework','assignment')),
  module_code text not null, module_title text, credit_units int,
  academic_year text not null, semester int default 1,
  score numeric not null default 0, max_score numeric not null,
  status text not null default 'present' check (status in ('present','absent')),
  comment text, course_group text, entered_by text, updated_by text, updated_at timestamptz,
  created_at timestamptz default now(),
  unique (reg_no, kind, module_code, academic_year),
  check ((kind='exam' and max_score=60) or (kind='coursework' and max_score=30) or (kind='assignment' and max_score=10)),
  check (score >= 0 and score <= max_score));

-- security
alter table public.academic_settings enable row level security;
alter table public.grade_scale enable row level security;
alter table public.coursework enable row level security;
alter table public.coursework_answers enable row level security;
alter table public.marks enable row level security;

drop policy if exists acs_read on public.academic_settings;
create policy acs_read on public.academic_settings for select to authenticated using (true);
drop policy if exists acs_admin on public.academic_settings;
create policy acs_academic_registrar on public.academic_settings for update to authenticated using (public.mc_has_role('academic_registrar')) with check (public.mc_has_role('academic_registrar'));

drop policy if exists gs_read on public.grade_scale;
create policy gs_read on public.grade_scale for select to authenticated using (true);
drop policy if exists gs_admin on public.grade_scale;
create policy gs_academic_registrar on public.grade_scale for all to authenticated using (public.mc_has_role('academic_registrar')) with check (public.mc_has_role('academic_registrar'));

drop policy if exists cw_read on public.coursework;
create policy cw_read on public.coursework for select to authenticated using (true);
drop policy if exists cw_staff on public.coursework;
create policy cw_staff on public.coursework for all to authenticated using (public.mc_has_role('lecturer')) with check (public.mc_has_role('lecturer'));

drop policy if exists cwa_read on public.coursework_answers;
create policy cwa_read on public.coursework_answers for select to authenticated using (reg_no = mc_reg() or public.mc_has_role('lecturer') or public.mc_has_role('padmin'));
drop policy if exists cwa_insert on public.coursework_answers;
-- students can upload only while the coursework is open (time limit enforced here)
create policy cwa_insert on public.coursework_answers for insert to authenticated with check (
  reg_no = mc_reg() and exists (select 1 from public.coursework c where c.id = coursework_id
    and now() >= coalesce(c.start_at,'-infinity') and now() <= c.deadline));
drop policy if exists cwa_delete on public.coursework_answers;
create policy cwa_delete on public.coursework_answers for delete to authenticated using (public.mc_has_role('lecturer'));

drop policy if exists mk_student_read on public.marks;
create policy mk_student_read on public.marks for select to authenticated using (reg_no = mc_reg() or public.mc_has_role('lecturer') or public.mc_has_role('padmin'));
-- lecturers can ADD marks but never change or delete them
drop policy if exists mk_lecturer_insert on public.marks;
create policy mk_lecturer_insert on public.marks for insert to authenticated with check (public.mc_has_role('lecturer') and entered_by = mc_reg());
-- only the Academic Registrar can correct lecturer-entered marks
drop policy if exists mk_admin_update on public.marks;
drop policy if exists mk_admin_delete on public.marks;
drop policy if exists mk_academic_registrar_update on public.marks;
create policy mk_academic_registrar_update on public.marks for update to authenticated using (public.mc_has_role('academic_registrar')) with check (public.mc_has_role('academic_registrar'));
