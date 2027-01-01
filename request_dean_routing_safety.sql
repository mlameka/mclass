-- MCLASS request workflow: do not silently choose among multiple active
-- Deans assigned to the same faculty. Run after request_workflow_setup.sql.
-- A request can be submitted only when exactly one distinct active Dean account
-- is assigned to each faculty that must approve it.

create or replace function public.mclass_request_dean_for_faculty(p_faculty_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_dean_count integer;
  v_dean_auth_id uuid;
begin
  select count(distinct u.auth_id), min(u.auth_id::text)::uuid
    into v_dean_count, v_dean_auth_id
  from public.user_role_assignments a
  join public.users u on u.id = a.user_id
  where a.role_key = 'dean'
    and a.status = 'active'
    and a.faculty_id = p_faculty_id
    and u.auth_id is not null;

  if v_dean_count <> 1 then
    return null;
  end if;

  return v_dean_auth_id;
end;
$function$;
