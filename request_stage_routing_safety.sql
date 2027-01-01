-- MCLASS request-stage routing safety
-- HOD approvals are routed using the student's programme-to-faculty mapping.
-- Until programme mappings carry a department_id, there must be exactly one
-- active HOD assignment in that faculty. Never silently choose the wrong HOD.

create or replace function public.mclass_request_stage_assignee(
  p_role_key text,
  p_faculty_id uuid
)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_count integer;
  v_assignee uuid;
begin
  if p_role_key = 'hod' then
    select count(distinct u.auth_id), (array_agg(distinct u.auth_id))[1]
      into v_count, v_assignee
    from public.user_role_assignments a
    join public.users u on u.id = a.user_id
    where a.role_key = 'hod'
      and a.status = 'active'
      and a.faculty_id = p_faculty_id
      and u.auth_id is not null;

    if v_count <> 1 then
      return null;
    end if;
    return v_assignee;
  end if;

  -- Prefer a faculty-specific assignment; otherwise use an institution-wide
  -- assignment. Multiple candidates at the selected scope are not guessed.
  select count(distinct u.auth_id), (array_agg(distinct u.auth_id))[1]
    into v_count, v_assignee
  from public.user_role_assignments a
  join public.users u on u.id = a.user_id
  where a.role_key = p_role_key
    and a.status = 'active'
    and a.faculty_id = p_faculty_id
    and u.auth_id is not null;

  if v_count > 0 then
    if v_count = 1 then return v_assignee; end if;
    return null;
  end if;

  select count(distinct u.auth_id), (array_agg(distinct u.auth_id))[1]
    into v_count, v_assignee
  from public.user_role_assignments a
  join public.users u on u.id = a.user_id
  where a.role_key = p_role_key
    and a.status = 'active'
    and a.faculty_id is null
    and a.department_id is null
    and u.auth_id is not null;

  if v_count = 1 then return v_assignee; end if;
  return null;
end;
$function$;

revoke all on function public.mclass_request_stage_assignee(text,uuid) from public;
