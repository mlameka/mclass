-- Harden Main Admin authorization across role-management policies and RPCs.
-- Retired/inactive Main Admin assignments do not retain access through users.role.
-- Legacy users.role='admin' fallback applies only when no assignment history exists.
begin;

-- Main Admin is active only through an active assignment. Legacy fallback is
-- retained solely for accounts that have never had any role-assignment rows.
create or replace function public.mclass_is_main_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select exists (
    select 1
    from public.users u
    where u.auth_id = auth.uid()
      and (
        exists (
          select 1 from public.user_role_assignments a
          where a.user_id = u.id
            and a.role_key = 'admin'
            and a.status = 'active'
        )
        or (
          u.role = 'admin'
          and not exists (
            select 1 from public.user_role_assignments any_assignment
            where any_assignment.user_id = u.id
          )
        )
      )
  );
$function$;

revoke all on function public.mclass_is_main_admin() from public;
grant execute on function public.mclass_is_main_admin() to authenticated;


drop policy if exists mclass_roles_read_active on public.mclass_roles;
create policy mclass_roles_read_active
  on public.mclass_roles for select to authenticated
  using (is_active or public.mclass_is_main_admin());

drop policy if exists mclass_faculties_read_active on public.mclass_faculties;
create policy mclass_faculties_read_active
  on public.mclass_faculties for select to authenticated
  using (is_active or public.mclass_is_main_admin());

drop policy if exists mclass_departments_read_active on public.mclass_departments;
create policy mclass_departments_read_active
  on public.mclass_departments for select to authenticated
  using (
    is_active
    or public.mclass_is_main_admin()
  );

drop policy if exists user_role_assignments_read_scoped on public.user_role_assignments;
create policy user_role_assignments_read_scoped
  on public.user_role_assignments for select to authenticated
  using (
    user_id in (select u.id from public.users u where u.auth_id = auth.uid())
    or public.mclass_is_main_admin()
  );

drop policy if exists user_role_assignment_history_read_scoped on public.user_role_assignment_history;
create policy user_role_assignment_history_read_scoped
  on public.user_role_assignment_history for select to authenticated
  using (
    user_id in (select u.id from public.users u where u.auth_id = auth.uid())
    or public.mclass_is_main_admin()
  );

-- No direct insert/update/delete policy: lifecycle events are written only
-- by the protected role-management RPCs.

-- Main Admin may add institutional structure, but cannot delete it.
drop policy if exists mclass_faculties_admin_insert on public.mclass_faculties;
create policy mclass_faculties_admin_insert
  on public.mclass_faculties for insert to authenticated
  with check (public.mclass_is_main_admin());

drop policy if exists mclass_faculties_admin_update on public.mclass_faculties;
create policy mclass_faculties_admin_update
  on public.mclass_faculties for update to authenticated
  using (public.mclass_is_main_admin())
  with check (public.mclass_is_main_admin());

drop policy if exists mclass_departments_admin_insert on public.mclass_departments;
create policy mclass_departments_admin_insert
  on public.mclass_departments for insert to authenticated
  with check (public.mclass_is_main_admin());

drop policy if exists mclass_departments_admin_update on public.mclass_departments;
create policy mclass_departments_admin_update
  on public.mclass_departments for update to authenticated
  using (public.mclass_is_main_admin())
  with check (public.mclass_is_main_admin());


create or replace function public.mclass_assign_official_role(
  p_user_id uuid,
  p_role_key text,
  p_faculty_id uuid default null,
  p_department_id uuid default null,
  p_is_primary boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_role text := lower(trim(coalesce(p_role_key, '')));
  v_assignment_id uuid;
  v_admin_id uuid;
begin
  select u.id into v_admin_id
  from public.users u
  where u.auth_id = auth.uid()
    and public.mclass_is_main_admin()
  limit 1;

  if v_admin_id is null then
    raise exception 'Only Main Admin can assign official roles';
  end if;

  if not exists (
    select 1 from public.mclass_roles
    where role_key = v_role and role_category = 'official' and is_active
  ) then
    raise exception 'Choose an active official role';
  end if;

  if not exists (
    select 1 from public.users where id = p_user_id and role <> 'student'
  ) then
    raise exception 'Choose an existing official or staff account, not a student account';
  end if;

  if p_department_id is not null and p_faculty_id is null then
    raise exception 'A department assignment requires a faculty';
  end if;
  if v_role in ('dean','faculty_registrar')
     and (p_faculty_id is null or p_department_id is not null) then
    raise exception 'This role must be assigned to one faculty, not a department';
  end if;
  if v_role = 'hod'
     and (p_faculty_id is null or p_department_id is not null) then
    raise exception 'A Head of Department must be assigned to one faculty only. HOD routing currently supports one HOD per faculty.';
  end if;
  if v_role in ('academic_registrar','admissions_officer','librarian','dvc_academic','dvc_finance_admin','vc','chancellor','university_secretary','hr_director','procurement_officer','legal_counsel')
     and (p_faculty_id is not null or p_department_id is not null) then
    raise exception 'This role is institution-wide and must not have faculty or department scope';
  end if;

  -- Keep Main Admin's system role primary. Additional official roles may
  -- be assigned to that account without removing its admin identity.
  if v_role <> 'admin' and exists (
    select 1 from public.user_role_assignments
    where user_id = p_user_id and role_key = 'admin'
      and status = 'active' and is_primary
  ) then
    p_is_primary := false;
  end if;

  if p_is_primary then
    update public.user_role_assignments
    set is_primary = false
    where user_id = p_user_id and status = 'active' and is_primary;
  end if;

  select id into v_assignment_id
  from public.user_role_assignments
  where user_id = p_user_id
    and role_key = v_role
    and faculty_id is not distinct from p_faculty_id
    and department_id is not distinct from p_department_id
    and status = 'active'
  limit 1;

  if v_assignment_id is not null then
    update public.user_role_assignments
    set is_primary = p_is_primary
    where id = v_assignment_id;
    return v_assignment_id;
  end if;

  insert into public.user_role_assignments
    (user_id, role_key, faculty_id, department_id, is_primary, status, assigned_by)
  values
    (p_user_id, v_role, p_faculty_id, p_department_id, p_is_primary, 'active', v_admin_id)
  returning id into v_assignment_id;

  insert into public.user_role_assignment_history
    (assignment_id, user_id, role_key, event_type, previous_status, new_status,
     faculty_id, department_id, changed_by)
  values
    (v_assignment_id, p_user_id, v_role, 'assigned', null, 'active',
     p_faculty_id, p_department_id, v_admin_id);

  return v_assignment_id;
end;
$function$;

revoke all on function public.mclass_assign_official_role(uuid,text,uuid,uuid,boolean) from public;
grant execute on function public.mclass_assign_official_role(uuid,text,uuid,uuid,boolean) to authenticated;

-- End an assignment without deleting its institutional history.
create or replace function public.mclass_end_official_role(
  p_assignment_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_admin_id uuid;
  v_assignment public.user_role_assignments%rowtype;
begin
  if p_status not in ('inactive','retired') then
    raise exception 'Status must be inactive or retired';
  end if;

  select u.id into v_admin_id
  from public.users u
  where u.auth_id = auth.uid()
    and public.mclass_is_main_admin()
  limit 1;

  if v_admin_id is null then
    raise exception 'Only Main Admin can end official role assignments';
  end if;

  select * into v_assignment
  from public.user_role_assignments
  where id = p_assignment_id and status = 'active'
  for update;

  if not found then
    raise exception 'Active role assignment not found';
  end if;

  update public.user_role_assignments
  set status = p_status,
      ended_at = now(),
      ended_by = v_admin_id,
      is_primary = false
  where id = p_assignment_id;

  insert into public.user_role_assignment_history
    (assignment_id, user_id, role_key, event_type, previous_status, new_status,
     faculty_id, department_id, changed_by)
  values
    (v_assignment.id, v_assignment.user_id, v_assignment.role_key,
     case when p_status = 'retired' then 'retired' else 'deactivated' end,
     'active', p_status, v_assignment.faculty_id, v_assignment.department_id, v_admin_id);
end;
$function$;

revoke all on function public.mclass_end_official_role(uuid,text) from public;
grant execute on function public.mclass_end_official_role(uuid,text) to authenticated;

-- Reactivation also passes through the role and history constraints.
create or replace function public.mclass_reactivate_official_role(
  p_assignment_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_admin_id uuid;
  v_assignment public.user_role_assignments%rowtype;
begin
  select u.id into v_admin_id
  from public.users u
  where u.auth_id = auth.uid()
    and public.mclass_is_main_admin()
  limit 1;

  if v_admin_id is null then
    raise exception 'Only Main Admin can reactivate official role assignments';
  end if;

  select * into v_assignment
  from public.user_role_assignments
  where id = p_assignment_id and status in ('inactive','retired')
  for update;

  if not found then
    raise exception 'Inactive or retired role assignment not found';
  end if;

  update public.user_role_assignments
  set status = 'active',
      ended_at = null,
      ended_by = null,
      is_primary = false
  where id = p_assignment_id;

  insert into public.user_role_assignment_history
    (assignment_id, user_id, role_key, event_type, previous_status, new_status,
     faculty_id, department_id, changed_by)
  values
    (v_assignment.id, v_assignment.user_id, v_assignment.role_key,
     'reactivated', v_assignment.status, 'active',
     v_assignment.faculty_id, v_assignment.department_id, v_admin_id);
end;
$function$;

revoke all on function public.mclass_reactivate_official_role(uuid) from public;
grant execute on function public.mclass_reactivate_official_role(uuid) to authenticated;


commit;
