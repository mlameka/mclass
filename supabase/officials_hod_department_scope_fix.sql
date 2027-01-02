-- Require HOD assignments to identify one active department within the selected faculty.
-- Bursar is an institution-wide role and cannot be scoped to a faculty or department.
CREATE OR REPLACE FUNCTION public.mclass_assign_official_role(p_user_id uuid, p_role_key text, p_faculty_id uuid DEFAULT NULL::uuid, p_department_id uuid DEFAULT NULL::uuid, p_is_primary boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_role text:=lower(trim(coalesce(p_role_key,''))); v_assignment_id uuid; v_admin_id uuid;
begin
 select u.id into v_admin_id from public.users u
 where u.auth_id=auth.uid() and public.mclass_is_main_admin() limit 1;
 if v_admin_id is null then raise exception 'Only Main Admin can assign official roles'; end if;
 if v_role in ('vc','chancellor') then raise exception 'Chancellor and Vice Chancellor are built-in accounts and cannot be assigned through Main Admin role management'; end if;
 if exists(select 1 from public.users where id=p_user_id and role in ('vc','chancellor')) then
  raise exception 'Built-in Chancellor and Vice Chancellor accounts cannot be modified through Main Admin role management';
 end if;
 if not exists(select 1 from public.mclass_roles where role_key=v_role and role_category='official' and is_active) then
  raise exception 'Choose an active official role';
 end if;
 if not exists(select 1 from public.users where id=p_user_id and role<>'student') then
  raise exception 'Choose an existing official or staff account, not a student account';
 end if;
 if p_department_id is not null and p_faculty_id is null then raise exception 'A department assignment requires a faculty'; end if;
 if v_role in ('dean','faculty_registrar') and (p_faculty_id is null or p_department_id is not null) then
  raise exception 'This role must be assigned to one faculty, not a department';
 end if;
 if v_role='hod' and (p_faculty_id is null or p_department_id is null) then
  raise exception 'A Head of Department must be assigned to a specific faculty and department';
 end if;
 if p_department_id is not null and not exists (
  select 1 from public.mclass_departments d
  where d.id=p_department_id and d.faculty_id=p_faculty_id and d.is_active
 ) then raise exception 'The selected department does not belong to the selected active faculty'; end if;
 if v_role in ('academic_registrar','admissions_officer','librarian','bursar','dvc_academic','dvc_finance_admin','university_secretary','hr_director','procurement_officer','legal_counsel')
  and (p_faculty_id is not null or p_department_id is not null) then
  raise exception 'This role is institution-wide and must not have faculty or department scope';
 end if;
 if v_role<>'admin' and exists(select 1 from public.user_role_assignments
  where user_id=p_user_id and role_key='admin' and status='active' and is_primary) then p_is_primary:=false; end if;
 if p_is_primary then
  update public.user_role_assignments set is_primary=false where user_id=p_user_id and status='active' and is_primary;
 end if;
 select id into v_assignment_id from public.user_role_assignments
 where user_id=p_user_id and role_key=v_role and faculty_id is not distinct from p_faculty_id
  and department_id is not distinct from p_department_id and status='active' limit 1;
 if v_assignment_id is not null then
  update public.user_role_assignments set is_primary=p_is_primary where id=v_assignment_id;
  return v_assignment_id;
 end if;
 insert into public.user_role_assignments(user_id,role_key,faculty_id,department_id,is_primary,status,assigned_by)
 values(p_user_id,v_role,p_faculty_id,p_department_id,p_is_primary,'active',v_admin_id)
 returning id into v_assignment_id;
 insert into public.user_role_assignment_history(assignment_id,user_id,role_key,event_type,previous_status,new_status,faculty_id,department_id,changed_by)
 values(v_assignment_id,p_user_id,v_role,'assigned',null,'active',p_faculty_id,p_department_id,v_admin_id);
 return v_assignment_id;
end $function$
;
revoke all on function public.mclass_assign_official_role(uuid,text,uuid,uuid,boolean) from anon,public;
grant execute on function public.mclass_assign_official_role(uuid,text,uuid,uuid,boolean) to authenticated;
