-- MCLASS: enforce one university-wide active Bursar assignment.
-- Additive and intentionally fails safely if more than one active Bursar
-- already exists; resolve that staffing conflict before applying this file.
begin;

do $$
declare
  active_bursars bigint;
begin
  select count(*) into active_bursars
  from public.user_role_assignments
  where role_key = 'bursar'
    and status = 'active';

  if active_bursars > 1 then
    raise exception
      'Cannot enforce one university-wide Bursar: % active Bursar assignments already exist. Have Main Admin review and resolve the duplicate assignments first.',
      active_bursars;
  end if;
end;
$$;

-- A single global role assignment: no faculty or department-specific Bursars.
create unique index if not exists user_role_assignments_one_active_bursar
  on public.user_role_assignments (role_key)
  where role_key = 'bursar' and status = 'active';

comment on index public.user_role_assignments_one_active_bursar is
  'MCLASS staffing rule: at most one active university-wide Bursar assignment.';

commit;
