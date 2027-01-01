-- MCLASS: restrict Faculty Registrar access to their assigned faculty
-- Run after officials_management_setup.sql and admissions_setup.sql.

begin;

drop policy if exists admissions_conversion_read on public.admissions_student_conversion_queue;
create policy admissions_conversion_read on public.admissions_student_conversion_queue
 for select to authenticated
 using(
   public.mc_has_role('academic_registrar')
   or public.mc_has_role('bursar')
   or (
     public.mc_has_role('faculty_registrar')
     and exists(
       select 1
       from public.users u
       join public.user_role_assignments ura on ura.user_id=u.id
       join public.mclass_faculties mf on mf.id=ura.faculty_id
       where u.auth_id=auth.uid()
         and ura.role_key='faculty_registrar'
         and ura.status='active'
         and lower(trim(mf.name))=lower(trim(admissions_student_conversion_queue.faculty))
     )
   )
 );

drop policy if exists admissions_conversion_staff on public.admissions_student_conversion_queue;
create policy admissions_conversion_staff on public.admissions_student_conversion_queue
 for update to authenticated
 using(
   public.mc_has_role('academic_registrar')
   or (
     public.mc_has_role('faculty_registrar')
     and exists(
       select 1
       from public.users u
       join public.user_role_assignments ura on ura.user_id=u.id
       join public.mclass_faculties mf on mf.id=ura.faculty_id
       where u.auth_id=auth.uid()
         and ura.role_key='faculty_registrar'
         and ura.status='active'
         and lower(trim(mf.name))=lower(trim(admissions_student_conversion_queue.faculty))
     )
   )
 )
 with check(
   public.mc_has_role('academic_registrar')
   or (
     public.mc_has_role('faculty_registrar')
     and exists(
       select 1
       from public.users u
       join public.user_role_assignments ura on ura.user_id=u.id
       join public.mclass_faculties mf on mf.id=ura.faculty_id
       where u.auth_id=auth.uid()
         and ura.role_key='faculty_registrar'
         and ura.status='active'
         and lower(trim(mf.name))=lower(trim(admissions_student_conversion_queue.faculty))
     )
   )
 );

commit;
