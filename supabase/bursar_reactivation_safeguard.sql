-- MCLASS: protect Bursar reactivation from restoring a scoped or duplicate office.
-- Apply after officials_management_setup.sql and bursar_institution_wide_scope_enforcement.sql.
-- The unique partial index in bursar_single_office_enforcement.sql remains the
-- final concurrency safeguard for one active Bursar across the university.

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

  if v_assignment.role_key = 'bursar' then
    if v_assignment.faculty_id is not null or v_assignment.department_id is not null then
      raise exception 'A Bursar assignment must be institution-wide, without faculty or department scope';
    end if;
    if exists (
      select 1 from public.user_role_assignments active_bursar
      where active_bursar.role_key = 'bursar'
        and active_bursar.status = 'active'
        and active_bursar.id <> v_assignment.id
    ) then
      raise exception 'Another active university-wide Bursar is already assigned. Deactivate or retire that assignment before reactivating this one.';
    end if;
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
