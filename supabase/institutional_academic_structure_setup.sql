-- Institutional academic structure configuration.
-- Main Admin creates faculty and department records.
-- Academic Registrar maps official programme groups to faculty and department.

CREATE OR REPLACE FUNCTION public.mclass_admin_save_faculty(p_name text, p_code text DEFAULT NULL::text, p_faculty_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid;
begin
  if not public.mclass_is_main_admin() then raise exception 'Only Main Admin may manage faculty records'; end if;
  if length(trim(coalesce(p_name,'')))<3 then raise exception 'Enter a valid faculty name'; end if;
  if p_faculty_id is null then
    insert into public.mclass_faculties(name,code,is_active)
    values(trim(p_name),nullif(upper(trim(coalesce(p_code,''))),''),true)
    returning id into v_id;
  else
    update public.mclass_faculties set name=trim(p_name),
      code=nullif(upper(trim(coalesce(p_code,''))), '')
    where id=p_faculty_id returning id into v_id;
    if v_id is null then raise exception 'Faculty record not found'; end if;
  end if;
  return v_id;
end $function$


CREATE OR REPLACE FUNCTION public.mclass_admin_save_department(p_faculty_id uuid, p_name text, p_code text DEFAULT NULL::text, p_department_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid;
begin
  if not public.mclass_is_main_admin() then raise exception 'Only Main Admin may manage department records'; end if;
  if not exists(select 1 from public.mclass_faculties where id=p_faculty_id and is_active) then
    raise exception 'Select an active faculty';
  end if;
  if length(trim(coalesce(p_name,'')))<2 then raise exception 'Enter a valid department name'; end if;
  if p_department_id is null then
    insert into public.mclass_departments(faculty_id,name,code,is_active)
    values(p_faculty_id,trim(p_name),nullif(upper(trim(coalesce(p_code,''))),''),true)
    returning id into v_id;
  else
    update public.mclass_departments set faculty_id=p_faculty_id,name=trim(p_name),
      code=nullif(upper(trim(coalesce(p_code,''))), '')
    where id=p_department_id returning id into v_id;
    if v_id is null then raise exception 'Department record not found'; end if;
  end if;
  return v_id;
end $function$


CREATE OR REPLACE FUNCTION public.mclass_academic_registrar_map_programme(p_programme_name text, p_faculty_id uuid, p_department_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_programme text;
begin
  if not public.mc_has_role('academic_registrar') then
    raise exception 'Only an assigned Academic Registrar may map programmes';
  end if;
  select name into v_programme from public.course_groups
  where lower(trim(name))=lower(trim(coalesce(p_programme_name,'')))
    and lower(trim(name))<>'all' limit 1;
  if v_programme is null then raise exception 'Choose a valid programme from the official course-group list'; end if;
  if not exists(select 1 from public.mclass_departments
    where id=p_department_id and faculty_id=p_faculty_id and is_active) then
    raise exception 'The selected department does not belong to the selected active faculty';
  end if;
  if not exists(select 1 from public.mclass_faculties where id=p_faculty_id and is_active) then
    raise exception 'Select an active faculty';
  end if;
  insert into public.mclass_programme_faculties(programme_name,faculty_id,department_id,is_active,updated_at,updated_by)
  values(v_programme,p_faculty_id,p_department_id,true,now(),auth.uid())
  on conflict(programme_name) do update set faculty_id=excluded.faculty_id,
    department_id=excluded.department_id,is_active=true,updated_at=now(),updated_by=auth.uid();
end $function$


revoke all on function public.mclass_admin_save_faculty(text,text,uuid) from anon,public;
revoke all on function public.mclass_admin_save_department(uuid,text,text,uuid) from public;
revoke all on function public.mclass_academic_registrar_map_programme(text,uuid,uuid) from public;
grant execute on function public.mclass_admin_save_faculty(text,text,uuid) to authenticated;
grant execute on function public.mclass_admin_save_department(uuid,text,text,uuid) to authenticated;
grant execute on function public.mclass_academic_registrar_map_programme(text,uuid,uuid) to authenticated;

drop policy if exists mclass_faculties_read_active on public.mclass_faculties;
create policy mclass_faculties_read_active on public.mclass_faculties for select to authenticated
using (is_active or public.mclass_is_main_admin() or public.mc_has_role('academic_registrar'));
drop policy if exists mclass_departments_read_active on public.mclass_departments;
create policy mclass_departments_read_active on public.mclass_departments for select to authenticated
using (is_active or public.mclass_is_main_admin() or public.mc_has_role('academic_registrar'));
