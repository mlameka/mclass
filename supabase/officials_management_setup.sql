-- MCLASS Officials and Multi-Role Foundation
-- Additive migration: preserves public.users and all existing records.
-- Apply only after reviewing this file. This migration does not yet replace
-- legacy operational RLS policies; those must be migrated module by module.

begin;

create table if not exists public.mclass_roles (
  role_key text primary key,
  display_name text not null,
  role_category text not null default 'official'
    check (role_category in ('student','official','system')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.mclass_roles (role_key, display_name, role_category)
values
  ('admin', 'Main Admin', 'system'),
  ('student', 'Student', 'student'),
  ('lecturer', 'Lecturer', 'official'),
  ('bursar', 'Bursar', 'official'),
  ('chancellor', 'Chancellor', 'official'),
  ('internal_auditor', 'Internal Auditor', 'official'),
  ('padmin', 'Programme Administrator', 'official'),
  ('vc', 'Vice Chancellor', 'official'),
  ('dvc_academic', 'Deputy Vice Chancellor – Academic Affairs', 'official'),
  ('dvc_finance_admin', 'Deputy Vice Chancellor – Finance and Administration', 'official'),
  ('academic_registrar', 'Academic Registrar', 'official'),
  ('dean', 'Dean', 'official'),
  ('hod', 'Head of Department', 'official'),
  ('admissions_officer', 'Admissions Officer', 'official'),
  ('faculty_registrar', 'Faculty Registrar', 'official'),
  ('university_secretary', 'University Secretary', 'official'),
  ('hr_director', 'Human Resources Director', 'official'),
  ('procurement_officer', 'Procurement Officer', 'official'),
  ('legal_counsel', 'Legal Counsel', 'official'),
  ('librarian', 'Librarian', 'official')
on conflict (role_key) do update
set display_name = excluded.display_name,
    role_category = excluded.role_category;

-- Preserve any additional role labels already present in users.role.
insert into public.mclass_roles (role_key, display_name, role_category)
select distinct
  lower(trim(u.role)),
  initcap(replace(lower(trim(u.role)), '_', ' ')),
  case when lower(trim(u.role)) = 'student' then 'student'
       when lower(trim(u.role)) = 'admin' then 'system'
       else 'official' end
from public.users u
where nullif(trim(u.role), '') is not null
on conflict (role_key) do nothing;

create table if not exists public.mclass_faculties (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.mclass_departments (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.mclass_faculties(id) on delete restrict,
  name text not null,
  code text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (faculty_id, name),
  unique (id, faculty_id)
);

create table if not exists public.user_role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete restrict,
  role_key text not null references public.mclass_roles(role_key) on delete restrict,
  faculty_id uuid references public.mclass_faculties(id) on delete restrict,
  department_id uuid,
  is_primary boolean not null default false,
  status text not null default 'active'
    check (status in ('active','inactive','retired')),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.users(id) on delete set null,
  ended_at timestamptz,
  ended_by uuid references public.users(id) on delete set null,
  notes text,
  constraint user_role_department_scope_check
    check (department_id is null or faculty_id is not null),
  constraint user_role_department_faculty_fk
    foreign key (department_id, faculty_id)
    references public.mclass_departments(id, faculty_id)
    on delete restrict
);

-- Append-only lifecycle log: reactivation never erases a previous end date.
create table if not exists public.user_role_assignment_history (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.user_role_assignments(id) on delete restrict,
  user_id uuid not null references public.users(id) on delete restrict,
  role_key text not null references public.mclass_roles(role_key) on delete restrict,
  event_type text not null check (event_type in ('assigned','deactivated','retired','reactivated')),
  previous_status text,
  new_status text not null,
  faculty_id uuid references public.mclass_faculties(id) on delete restrict,
  department_id uuid,
  changed_at timestamptz not null default now(),
  changed_by uuid references public.users(id) on delete set null,
  constraint user_role_history_department_scope_check
    check (department_id is null or faculty_id is not null)
);

create index if not exists user_role_assignment_history_user_idx
  on public.user_role_assignment_history(user_id, changed_at desc);
create index if not exists user_role_assignment_history_assignment_idx
  on public.user_role_assignment_history(assignment_id, changed_at desc);

create index if not exists user_role_assignments_user_status_idx
  on public.user_role_assignments(user_id, status);
create index if not exists user_role_assignments_role_scope_idx
  on public.user_role_assignments(role_key, faculty_id, department_id, status);

create unique index if not exists user_role_assignments_one_active_scoped_role
  on public.user_role_assignments (
    user_id,
    role_key,
    coalesce(faculty_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  where status = 'active';

create unique index if not exists user_role_assignments_one_primary_role
  on public.user_role_assignments(user_id)
  where status = 'active' and is_primary = true;

-- Backfill every existing account once, including students and Main Admin.
-- Existing users.role values remain unchanged for legacy application compatibility.
insert into public.user_role_assignments
  (user_id, role_key, is_primary, status, assigned_at)
select
  u.id,
  lower(trim(u.role)),
  true,
  'active',
  coalesce(u.created_at at time zone 'UTC', now())
from public.users u
where nullif(trim(u.role), '') is not null
  and exists (
    select 1 from public.mclass_roles r
    where r.role_key = lower(trim(u.role))
  )
  and not exists (
    select 1 from public.user_role_assignments a
    where a.user_id = u.id
  );

-- Record a baseline assignment event for all pre-existing and backfilled roles.
insert into public.user_role_assignment_history
  (assignment_id, user_id, role_key, event_type, previous_status, new_status,
   faculty_id, department_id, changed_at, changed_by)
select
  a.id, a.user_id, a.role_key, 'assigned', null, a.status,
  a.faculty_id, a.department_id, a.assigned_at, a.assigned_by
from public.user_role_assignments a
where not exists (
  select 1 from public.user_role_assignment_history h
  where h.assignment_id = a.id
);

alter table public.mclass_roles enable row level security;
alter table public.mclass_faculties enable row level security;
alter table public.mclass_departments enable row level security;
alter table public.user_role_assignments enable row level security;
alter table public.user_role_assignment_history enable row level security;

drop policy if exists mclass_roles_read_active on public.mclass_roles;
create policy mclass_roles_read_active
  on public.mclass_roles for select to authenticated
  using (is_active or exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))));

drop policy if exists mclass_faculties_read_active on public.mclass_faculties;
create policy mclass_faculties_read_active
  on public.mclass_faculties for select to authenticated
  using (is_active or exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))));

drop policy if exists mclass_departments_read_active on public.mclass_departments;
create policy mclass_departments_read_active
  on public.mclass_departments for select to authenticated
  using (
    is_active
    or exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active')))
  );

drop policy if exists user_role_assignments_read_scoped on public.user_role_assignments;
create policy user_role_assignments_read_scoped
  on public.user_role_assignments for select to authenticated
  using (
    user_id in (select u.id from public.users u where u.auth_id = auth.uid())
    or exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active')))
  );

drop policy if exists user_role_assignment_history_read_scoped on public.user_role_assignment_history;
create policy user_role_assignment_history_read_scoped
  on public.user_role_assignment_history for select to authenticated
  using (
    user_id in (select u.id from public.users u where u.auth_id = auth.uid())
    or exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active')))
  );

-- No direct insert/update/delete policy: lifecycle events are written only
-- by the protected role-management RPCs.

-- Main Admin may add institutional structure, but cannot delete it.
drop policy if exists mclass_faculties_admin_insert on public.mclass_faculties;
create policy mclass_faculties_admin_insert
  on public.mclass_faculties for insert to authenticated
  with check (exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))));

drop policy if exists mclass_faculties_admin_update on public.mclass_faculties;
create policy mclass_faculties_admin_update
  on public.mclass_faculties for update to authenticated
  using (exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))))
  with check (exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))));

drop policy if exists mclass_departments_admin_insert on public.mclass_departments;
create policy mclass_departments_admin_insert
  on public.mclass_departments for insert to authenticated
  with check (exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))));

drop policy if exists mclass_departments_admin_update on public.mclass_departments;
create policy mclass_departments_admin_update
  on public.mclass_departments for update to authenticated
  using (exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))))
  with check (exists (select 1 from public.users u where u.auth_id = auth.uid() and (u.role = 'admin' or exists (select 1 from public.user_role_assignments a where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'))));

-- Role assignments are read-only through the table API. All writes must pass
-- through the validated, Main-Admin-only security-definer functions below.
drop policy if exists user_role_assignments_admin_manage on public.user_role_assignments;

-- Return all currently active roles for the signed-in account.
create or replace function public.mc_roles()
returns text[]
language sql
stable
security definer
set search_path = public
as $function$
  select coalesce(
    array(
      select a.role_key
      from public.user_role_assignments a
      join public.users u on u.id = a.user_id
      where u.auth_id = auth.uid()
        and a.status = 'active'
      order by a.is_primary desc, a.role_key
    ),
    array[]::text[]
  );
$function$;

-- Check one explicit role assignment. Main Admin is not implicitly any other role.
create or replace function public.mc_has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select exists (
    select 1
    from public.user_role_assignments a
    join public.users u on u.id = a.user_id
    where u.auth_id = auth.uid()
      and a.role_key = lower(trim(p_role))
      and a.status = 'active'
  );
$function$;

-- Keep legacy single-role consumers working by returning the active primary role.
-- New multi-role code must use mc_roles() or mc_has_role().
create or replace function public.mc_role()
returns text
language sql
stable
security definer
set search_path = public
as $function$
  select coalesce(
    (
      select a.role_key
      from public.user_role_assignments a
      join public.users u on u.id = a.user_id
      where u.auth_id = auth.uid()
        and a.status = 'active'
      order by a.is_primary desc, a.assigned_at, a.role_key
      limit 1
    ),
    (
      select u.role
      from public.users u
      where u.auth_id = auth.uid()
        and not exists (
          select 1 from public.user_role_assignments a
          where a.user_id = u.id
        )
      limit 1
    )
  );
$function$;

create or replace function public.me_role()
returns text
language sql
stable
security definer
set search_path = public
as $function$
  select public.mc_role();
$function$;

grant execute on function public.mc_roles() to authenticated;
grant execute on function public.mc_has_role(text) to authenticated;
grant execute on function public.mc_role() to authenticated;
grant execute on function public.me_role() to authenticated;


-- Assign roles atomically so changing the primary role cannot violate the
-- one-primary-role constraint. Main Admin manages assignments, not operations.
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
    and (u.role = 'admin' or exists (
      select 1 from public.user_role_assignments a
      where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'
    ))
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
  if v_role in ('academic_registrar','librarian','dvc_academic','dvc_finance_admin','vc','chancellor')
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
    and (u.role = 'admin' or exists (
      select 1 from public.user_role_assignments a
      where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'
    ))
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
    and (u.role = 'admin' or exists (
      select 1 from public.user_role_assignments a
      where a.user_id = u.id and a.role_key = 'admin' and a.status = 'active'
    ))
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

-- IMPORTANT FOLLOW-UP:
-- Existing policies elsewhere still grant admin operational powers (for example
-- finance, marks, coursework, timetable and module management). This additive
-- foundation does not remove those grants. Each module's policies and UI checks
-- must be migrated to explicit role checks before the Main Admin separation is
-- considered complete.
