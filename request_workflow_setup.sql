-- MCLASS student-request routing foundation
-- Run after package2.sql, package3.sql and supabase/officials_management_setup.sql.
-- This migration establishes faculty-based academic routing. It does not grant
-- Main Admin academic approval powers or Bursar academic decision powers.

-- Academic Registrar maintains the programme-to-faculty directory.
create table if not exists public.mclass_programme_faculties (
  programme_name text primary key,
  faculty_id uuid not null references public.mclass_faculties(id) on delete restrict,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint mclass_programme_faculties_name_not_blank
    check (length(trim(programme_name)) > 0)
);

alter table public.mclass_programme_faculties enable row level security;

drop policy if exists mclass_programme_faculties_read on public.mclass_programme_faculties;
create policy mclass_programme_faculties_read
  on public.mclass_programme_faculties for select to authenticated
  using (is_active or public.mc_has_role('academic_registrar'));

drop policy if exists mclass_programme_faculties_insert on public.mclass_programme_faculties;
create policy mclass_programme_faculties_insert
  on public.mclass_programme_faculties for insert to authenticated
  with check (public.mc_has_role('academic_registrar'));

drop policy if exists mclass_programme_faculties_update on public.mclass_programme_faculties;
create policy mclass_programme_faculties_update
  on public.mclass_programme_faculties for update to authenticated
  using (public.mc_has_role('academic_registrar'))
  with check (public.mc_has_role('academic_registrar'));

-- One approval row per required stage. Programme changes require both Deans.
create table if not exists public.request_approvals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete restrict,
  stage_key text not null check (stage_key in ('current_dean','destination_dean','faculty_dean')),
  faculty_id uuid not null references public.mclass_faculties(id) on delete restrict,
  assigned_auth_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, stage_key)
);
create index if not exists request_approvals_assignee_idx
  on public.request_approvals(assigned_auth_id, status, created_at);

alter table public.request_approvals enable row level security;

-- Security-definer helper avoids recursive RLS checks between requests
-- and request_approvals when an assigned Dean opens a routed request.
create or replace function public.mclass_can_read_routed_request(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select exists (
    select 1 from public.request_approvals a
    where a.request_id = p_request_id
      and a.assigned_auth_id = auth.uid()
  )
$function$;

revoke all on function public.mclass_can_read_routed_request(uuid) from public;
grant execute on function public.mclass_can_read_routed_request(uuid) to authenticated;

drop policy if exists rq_read_assigned_dean on public.requests;
create policy rq_read_assigned_dean
  on public.requests for select to authenticated
  using (public.mclass_can_read_routed_request(id));

drop policy if exists request_approvals_read_assigned on public.request_approvals;
create policy request_approvals_read_assigned
  on public.request_approvals for select to authenticated
  using (
    assigned_auth_id = auth.uid()
    or exists (
      select 1 from public.requests r
      join public.users u on u.reg_no = r.reg_no
      where r.id = request_id and u.auth_id = auth.uid()
    )
  );

-- Durable in-app notifications for the student and the responsible officials.
create table if not exists public.request_notifications (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete restrict,
  recipient_auth_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists request_notifications_recipient_idx
  on public.request_notifications(recipient_auth_id, created_at desc);

alter table public.request_notifications enable row level security;

drop policy if exists request_notifications_read_own on public.request_notifications;
create policy request_notifications_read_own
  on public.request_notifications for select to authenticated
  using (recipient_auth_id = auth.uid());

drop policy if exists request_notifications_mark_own on public.request_notifications;
create policy request_notifications_mark_own
  on public.request_notifications for update to authenticated
  using (recipient_auth_id = auth.uid())
  with check (recipient_auth_id = auth.uid());
revoke update on public.request_notifications from authenticated;
grant update (read_at) on public.request_notifications to authenticated;

-- Resolve one active Dean assigned to a faculty. If none exists, keep the
-- approval unassigned rather than sending it to an unrelated official.
create or replace function public.mclass_request_dean_for_faculty(p_faculty_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $function$
  select u.auth_id
  from public.user_role_assignments a
  join public.users u on u.id = a.user_id
  where a.role_key = 'dean'
    and a.status = 'active'
    and a.faculty_id = p_faculty_id
    and u.auth_id is not null
  order by a.is_primary desc, a.assigned_at asc
  limit 1
$function$;

-- Route programme-change and exemption requests at submission time.
create or replace function public.mclass_route_academic_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_current_faculty uuid;
  v_destination_faculty uuid;
  v_current_dean uuid;
  v_destination_dean uuid;
  v_student_auth uuid;
begin
  if new.type not in ('programme_change','exemption') then
    return new;
  end if;

  select u.auth_id into v_student_auth
  from public.users u
  where u.reg_no = new.reg_no
  limit 1;

  select pf.faculty_id into v_current_faculty
  from public.mclass_programme_faculties pf
  where lower(trim(pf.programme_name)) = lower(trim(coalesce(new.course_group,'')))
    and pf.is_active
  limit 1;

  if new.type = 'programme_change' then
    select pf.faculty_id into v_destination_faculty
    from public.mclass_programme_faculties pf
    where lower(trim(pf.programme_name)) = lower(trim(coalesce(new.details->>'new_programme','')))
      and pf.is_active
    limit 1;

    if v_current_faculty is null or v_destination_faculty is null then
      raise exception 'Programme-to-faculty mapping is incomplete. Contact the Academic Registrar before submitting this programme-change request.';
    end if;

    v_current_dean := public.mclass_request_dean_for_faculty(v_current_faculty);
    v_destination_dean := public.mclass_request_dean_for_faculty(v_destination_faculty);
    if v_current_dean is null or v_destination_dean is null then
      raise exception 'Both the current and destination faculties must have an active assigned Dean before this request can be submitted.';
    end if;

    insert into public.request_approvals
      (request_id,stage_key,faculty_id,assigned_auth_id)
    values
      (new.id,'current_dean',v_current_faculty,v_current_dean),
      (new.id,'destination_dean',v_destination_faculty,v_destination_dean);

    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_student_auth,'Programme change submitted',
        'Your programme-change request is awaiting approval by the Dean of your current faculty and the Dean of your requested faculty.');
    end if;

    if v_current_dean is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_current_dean,'Programme change requires your review',
        'A student programme-change request requires your faculty decision. Request reference: '||new.id::text);
    end if;
    if v_destination_dean is not null and v_destination_dean is distinct from v_current_dean then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_destination_dean,'Programme change requires your review',
        'A student is requesting transfer into your faculty. Your Dean approval is required. Request reference: '||new.id::text);
    end if;

  elsif new.type = 'exemption' then
    if v_current_faculty is null then
      raise exception 'The student programme is not linked to a faculty. Contact the Academic Registrar before submitting this exemption request.';
    end if;

    v_current_dean := public.mclass_request_dean_for_faculty(v_current_faculty);
    if v_current_dean is null then
      raise exception 'An active Dean must be assigned to the student faculty before an exemption request can be submitted.';
    end if;
    insert into public.request_approvals
      (request_id,stage_key,faculty_id,assigned_auth_id)
    values (new.id,'faculty_dean',v_current_faculty,v_current_dean);

    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_student_auth,'Exemption request submitted',
        'Your exemption request has been sent for evaluation by your Faculty Dean. The Academic Registrar office or Head of Department will communicate the outcome.');
    end if;
    if v_current_dean is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_current_dean,'Exemption request requires evaluation',
        'A student exemption or credit-transfer request requires your faculty evaluation. Request reference: '||new.id::text);
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists requests_route_academic on public.requests;
create trigger requests_route_academic
  after insert on public.requests
  for each row execute function public.mclass_route_academic_request();

-- A Dean may decide only an approval explicitly assigned to that Dean.
-- Programme changes become approved only after BOTH faculty Deans approve.
create or replace function public.mclass_decide_request_approval(
  p_approval_id uuid,
  p_decision text,
  p_decision_note text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_approval public.request_approvals%rowtype;
  v_request public.requests%rowtype;
  v_staff_reg text;
  v_student_auth uuid;
  v_remaining integer;
begin
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;
  if p_decision = 'rejected' and length(trim(coalesce(p_decision_note,''))) < 3 then
    raise exception 'A rejection reason of at least 3 characters is required';
  end if;

  select * into v_approval
  from public.request_approvals
  where id = p_approval_id
  for update;

  if not found or v_approval.assigned_auth_id is distinct from auth.uid() then
    raise exception 'This approval is not assigned to your account';
  end if;
  if v_approval.status <> 'pending' then
    raise exception 'This approval has already been decided';
  end if;
  if not exists (
    select 1 from public.user_role_assignments a
    join public.users u on u.id = a.user_id
    where u.auth_id = auth.uid()
      and a.role_key = 'dean'
      and a.status = 'active'
      and a.faculty_id = v_approval.faculty_id
  ) then
    raise exception 'An active Dean assignment for this faculty is required';
  end if;

  select * into v_request from public.requests where id = v_approval.request_id for update;
  if not found or v_request.status <> 'pending' then
    raise exception 'The student request is no longer pending';
  end if;

  select reg_no into v_staff_reg from public.users where auth_id = auth.uid() limit 1;

  update public.request_approvals
  set status = p_decision,
      decision_note = nullif(trim(coalesce(p_decision_note,'')),''),
      decided_at = now()
  where id = p_approval_id;

  select u.auth_id into v_student_auth
  from public.users u where u.reg_no = v_request.reg_no limit 1;

  if p_decision = 'rejected' then
    update public.requests
    set status = 'rejected',
        reject_reason = coalesce(nullif(trim(coalesce(p_decision_note,'')),''),'Rejected by the responsible Faculty Dean'),
        decided_by = v_staff_reg,
        decided_at = now()
    where id = v_request.id;

    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (v_request.id,v_student_auth,'Request not approved',
        'Your '||replace(v_request.type,'_',' ')||' request was not approved. Reason: '||
        coalesce(nullif(trim(coalesce(p_decision_note,'')),''),'Please contact your Faculty Dean.'));
    end if;
    if v_request.type = 'exemption' then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      select distinct v_request.id,u.auth_id,'Exemption outcome communication required',
        'The Faculty Dean has decided this exemption request. Please communicate the outcome to the student within the required two-week period. Request reference: '||v_request.id::text
      from public.user_role_assignments a
      join public.users u on u.id = a.user_id
      where a.status = 'active'
        and a.role_key in ('academic_registrar','hod')
        and u.auth_id is not null
        and (a.role_key = 'academic_registrar' or a.faculty_id = v_approval.faculty_id);
    end if;
    return 'rejected';
  end if;

  select count(*) into v_remaining
  from public.request_approvals
  where request_id = v_request.id and status <> 'approved';

  if v_remaining = 0 then
    update public.requests
    set status = 'approved',
        decided_by = v_staff_reg,
        decided_at = now()
    where id = v_request.id;

    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (v_request.id,v_student_auth,'Academic approval completed',
        'Your '||replace(v_request.type,'_',' ')||' request has received the required Dean approval. Any applicable fee will be handled separately by the Bursar.');
    end if;
    if coalesce(v_request.fee,0) > 0 then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      select distinct v_request.id,u.auth_id,'Approved request requires fee processing',
        'An academically approved '||replace(v_request.type,'_',' ')||
        ' request requires Bursar fee processing. Amount: UGX '||
        to_char(v_request.fee,'FM999,999,999,990.00')||
        '. Request reference: '||v_request.id::text
      from public.user_role_assignments a
      join public.users u on u.id = a.user_id
      where a.role_key = 'bursar'
        and a.status = 'active'
        and u.auth_id is not null;
    end if;
    if v_request.type = 'exemption' then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      select distinct v_request.id,u.auth_id,'Exemption outcome communication required',
        'The Faculty Dean has decided this exemption request. Please communicate the outcome to the student within the required two-week period. Request reference: '||v_request.id::text
      from public.user_role_assignments a
      join public.users u on u.id = a.user_id
      where a.status = 'active'
        and a.role_key in ('academic_registrar','hod')
        and u.auth_id is not null
        and (a.role_key = 'academic_registrar' or a.faculty_id = v_approval.faculty_id);
    end if;
    return 'approved';
  end if;

  if v_student_auth is not null then
    insert into public.request_notifications(request_id,recipient_auth_id,title,message)
    values (v_request.id,v_student_auth,'Faculty approval received',
      'One required Dean approval has been received. Your request is awaiting the remaining faculty decision.');
  end if;
  return 'awaiting_other_dean';
end;
$function$;

revoke all on function public.mclass_request_dean_for_faculty(uuid) from public;
revoke all on function public.mclass_decide_request_approval(uuid,text,text) from public;
grant execute on function public.mclass_decide_request_approval(uuid,text,text) to authenticated;
 
-- Bursar can inspect academically approved requests and process their fees.
drop policy if exists rq_read_bursar_approved on public.requests;
create policy rq_read_bursar_approved
  on public.requests for select to authenticated
  using (public.mc_has_role('bursar') and status = 'approved');

-- Process an approved request fee exactly once. The row lock and balance update
-- are in one transaction; academic status cannot be changed by the Bursar.
create or replace function public.mclass_bursar_process_request_fee(p_request_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_request public.requests%rowtype;
  v_student_auth uuid;
  v_tuition numeric;
  v_student_matches integer;
begin
  if not public.mc_has_role('bursar') then
    raise exception 'Only an assigned Bursar may process request fees';
  end if;

  select * into v_request
  from public.requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Request not found';
  end if;
  if v_request.status <> 'approved' then
    raise exception 'Only academically approved requests may be charged';
  end if;
  if v_request.charged then
    raise exception 'This request fee has already been processed';
  end if;
  if coalesce(v_request.fee,0) < 0 then
    raise exception 'Invalid request fee amount';
  end if;

  select count(*) into v_student_matches
  from public.users
  where reg_no = v_request.reg_no;

  if v_student_matches = 0 then
    raise exception 'Student account not found';
  elsif v_student_matches > 1 then
    raise exception 'Multiple student accounts share this registration number. Resolve the duplicate records before processing the fee.';
  end if;

  select auth_id, coalesce(tuition_amount,0)
    into v_student_auth, v_tuition
  from public.users
  where reg_no = v_request.reg_no
  for update;

  if not found or v_student_auth is null then
    raise exception 'The student account is not linked to a valid sign-in account. Resolve the account link before processing the fee.';
  end if;

  if coalesce(v_request.fee,0) > 0 then
    update public.users
    set tuition_amount = v_tuition + v_request.fee
    where reg_no = v_request.reg_no;
  end if;

  update public.requests
  set charged = true, charged_at = now()
  where id = v_request.id;

  if v_student_auth is not null then
    insert into public.request_notifications(request_id,recipient_auth_id,title,message)
    values (
      v_request.id,
      v_student_auth,
      'Approved request fee processed',
      case when coalesce(v_request.fee,0) > 0
        then 'The Bursar has added UGX '||to_char(v_request.fee,'FM999,999,999,990.00')||' to your tuition balance for your approved '||replace(v_request.type,'_',' ')||' request.'
        else 'Your approved '||replace(v_request.type,'_',' ')||' request has been processed. No fee was payable.'
      end
    );
  end if;

  return 'processed';
end;
$function$;

revoke all on function public.mclass_bursar_process_request_fee(uuid) from public;
grant execute on function public.mclass_bursar_process_request_fee(uuid) to authenticated;

