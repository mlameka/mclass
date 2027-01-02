-- MCLASS request HOD routing is department-scoped.
-- Programme-to-faculty/department mappings are maintained by the Academic Registrar.
-- Global fallback is permitted only for Academic Registrar, Admissions Officer and Librarian.
-- HOD and Faculty Registrar assignments must be explicitly scoped to the relevant faculty/department.
alter table public.mclass_programme_faculties add column if not exists department_id uuid;
alter table public.mclass_programme_faculties add constraint mclass_programme_faculties_department_faculty_fk
  foreign key(department_id,faculty_id) references public.mclass_departments(id,faculty_id) on delete restrict;
alter table public.request_stage_approvals add column if not exists department_id uuid references public.mclass_departments(id) on delete restrict;

CREATE OR REPLACE FUNCTION public.mclass_request_stage_assignee(p_role_key text, p_faculty_id uuid, p_department_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_count integer;
  v_assignee uuid;
begin
  if p_role_key='hod' then
    if p_department_id is null then return null; end if;
    select count(distinct u.auth_id),(array_agg(distinct u.auth_id))[1]
      into v_count,v_assignee
    from public.user_role_assignments a
    join public.users u on u.id=a.user_id
    where a.role_key='hod' and a.status='active'
      and a.faculty_id=p_faculty_id
      and a.department_id=p_department_id
      and u.auth_id is not null;
    if v_count<>1 then return null; end if;
    return v_assignee;
  end if;

  select count(distinct u.auth_id),(array_agg(distinct u.auth_id))[1]
    into v_count,v_assignee
  from public.user_role_assignments a
  join public.users u on u.id=a.user_id
  where a.role_key=p_role_key and a.status='active'
    and a.faculty_id=p_faculty_id and u.auth_id is not null;
  if v_count>0 then
    if v_count=1 then return v_assignee; end if;
    return null;
  end if;

  if p_role_key not in ('academic_registrar','admissions_officer','librarian') then
    return null;
  end if;

  select count(distinct u.auth_id),(array_agg(distinct u.auth_id))[1]
    into v_count,v_assignee
  from public.user_role_assignments a
  join public.users u on u.id=a.user_id
  where a.role_key=p_role_key and a.status='active'
    and a.faculty_id is null and a.department_id is null
    and u.auth_id is not null;
  if v_count=1 then return v_assignee; end if;
  return null;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.mclass_route_additional_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_faculty uuid;
  v_department uuid;
  v_student_auth uuid;
  v_stages text[];
  v_roles text[];
  v_labels text[];
  v_assignee uuid;
  v_i integer;
begin
  if new.type not in ('resit','retake','intake_change','session_change','graduation') then return new; end if;

  select pf.faculty_id,pf.department_id into v_faculty,v_department
  from public.mclass_programme_faculties pf
  where lower(trim(pf.programme_name))=lower(trim(coalesce(new.course_group,'')))
    and pf.is_active limit 1;
  if v_faculty is null then
    raise exception 'The student programme is not linked to an active faculty. Contact the Academic Registrar before submitting this request.';
  end if;

  select u.auth_id into v_student_auth from public.users u where u.reg_no=new.reg_no limit 1;

  if new.type in ('resit','retake') then
    v_stages:=array['hod','dean','academic_registrar'];
    v_roles:=array['hod','dean','academic_registrar'];
    v_labels:=array['Head of Department','Faculty Dean','Academic Registrar'];
  elsif new.type='intake_change' then
    v_stages:=array['admissions_officer','academic_registrar'];
    v_roles:=array['admissions_officer','academic_registrar'];
    v_labels:=array['Admissions Officer','Academic Registrar'];
  elsif new.type='session_change' then
    v_stages:=array['hod','dean','academic_registrar'];
    v_roles:=array['hod','dean','academic_registrar'];
    v_labels:=array['Head of Department','Faculty Dean','Academic Registrar'];
  else
    v_stages:=array['hod','faculty_registrar','librarian','academic_registrar'];
    v_roles:=array['hod','faculty_registrar','librarian','academic_registrar'];
    v_labels:=array['Head of Department','Faculty Registrar','Librarian','Academic Registrar'];
  end if;

  for v_i in 1..array_length(v_stages,1) loop
    if v_roles[v_i]='hod' then
      v_assignee:=public.mclass_request_stage_assignee(v_roles[v_i],v_faculty,v_department);
    else
      v_assignee:=public.mclass_request_stage_assignee(v_roles[v_i],v_faculty,null);
    end if;
    if v_assignee is null then
      if v_roles[v_i]='hod' then
        raise exception 'The programme must be mapped to a department with exactly one active HOD assigned before this request can be submitted.';
      end if;
      raise exception 'No unique active % is assigned for this request route. Contact the Main Admin to complete official assignments.',v_labels[v_i];
    end if;
    insert into public.request_stage_approvals
      (request_id,stage_key,role_key,sequence_no,faculty_id,department_id,assigned_auth_id,status)
    values
      (new.id,v_stages[v_i],v_roles[v_i],v_i,v_faculty,
       case when v_roles[v_i]='hod' then v_department else null end,
       v_assignee,case when v_i=1 then 'pending' else 'queued' end);
    if v_i=1 and v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(new.id,v_student_auth,'Request submitted',
        'Your '||replace(new.type,'_',' ')||' request has entered the official approval process.');
    end if;
    if v_i=1 then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(new.id,v_assignee,'Request requires your review',
        'A '||replace(new.type,'_',' ')||' request is awaiting your action. Request reference: '||new.id::text);
    end if;
  end loop;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.mclass_decide_request_stage(p_stage_approval_id uuid, p_decision text, p_decision_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_stage public.request_stage_approvals%rowtype;
  v_request public.requests%rowtype;
  v_next public.request_stage_approvals%rowtype;
  v_student_auth uuid;
  v_staff_reg text;
  v_fee numeric;
begin
  if p_decision is null or p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  if p_decision='rejected' and length(trim(coalesce(p_decision_note,'')))<3 then raise exception 'A rejection reason of at least 3 characters is required'; end if;
  select * into v_stage from public.request_stage_approvals where id=p_stage_approval_id for update;
  if not found or v_stage.assigned_auth_id is distinct from auth.uid() then raise exception 'This approval is not assigned to your account'; end if;
  if v_stage.status<>'pending' then raise exception 'This approval has already been decided'; end if;
  if not exists (
    select 1 from public.user_role_assignments a join public.users u on u.id=a.user_id
    where u.auth_id=auth.uid() and a.role_key=v_stage.role_key and a.status='active'
      and (
        (v_stage.role_key in ('academic_registrar','admissions_officer','librarian')
          and a.faculty_id is null and a.department_id is null)
        or
        (a.faculty_id=v_stage.faculty_id
          and (v_stage.role_key<>'hod' or a.department_id=v_stage.department_id))
      )
  ) then raise exception 'An active assignment for this approval stage and scope is required'; end if;
  if exists (
    select 1 from public.request_stage_approvals prior
    where prior.request_id=v_stage.request_id and prior.sequence_no<v_stage.sequence_no and prior.status<>'approved'
  ) then raise exception 'The previous approval stage must be completed first'; end if;
  select * into v_request from public.requests where id=v_stage.request_id for update;
  if not found or v_request.status<>'pending' then raise exception 'The student request is no longer pending'; end if;
  select reg_no into v_staff_reg from public.users where auth_id=auth.uid() limit 1;
  select auth_id into v_student_auth from public.users where reg_no=v_request.reg_no limit 1;
  update public.request_stage_approvals set status=p_decision,
    decision_note=nullif(trim(coalesce(p_decision_note,'')),''),
    decided_at=now() where id=v_stage.id;

  if p_decision='rejected' then
    update public.requests set status='rejected',
      reject_reason=coalesce(nullif(trim(coalesce(p_decision_note,'')),''),'Rejected by the responsible official'),
      decided_by=v_staff_reg,decided_at=now() where id=v_request.id;
    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(v_request.id,v_student_auth,'Request not approved',
        'Your '||replace(v_request.type,'_',' ')||' request was not approved at the '||replace(v_stage.stage_key,'_',' ')||' stage. Reason: '||
        coalesce(nullif(trim(coalesce(p_decision_note,'')),''),'Please contact the responsible office.'));
    end if;
    return 'rejected';
  end if;

  select * into v_next from public.request_stage_approvals
  where request_id=v_stage.request_id and sequence_no>v_stage.sequence_no and status='queued'
  order by sequence_no limit 1;
  if found then
    if v_next.assigned_auth_id is null then raise exception 'The next approval stage has no active assigned official'; end if;
    update public.request_stage_approvals set status='pending' where id=v_next.id;
    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(v_request.id,v_student_auth,'Approval stage completed',
        'Your request passed the '||replace(v_stage.stage_key,'_',' ')||' stage and has moved to the next office.');
    end if;
    insert into public.request_notifications(request_id,recipient_auth_id,title,message)
    values(v_request.id,v_next.assigned_auth_id,'Request requires your review',
      'A '||replace(v_request.type,'_',' ')||' request has reached your approval stage. Request reference: '||v_request.id::text);
    return 'forwarded';
  end if;

  select coalesce(amount,0) into v_fee from public.request_fees where type=v_request.type;
  update public.requests set status='approved',fee=coalesce(v_fee,0),
    decided_by=v_staff_reg,decided_at=now() where id=v_request.id;
  if v_student_auth is not null then
    insert into public.request_notifications(request_id,recipient_auth_id,title,message)
    values(v_request.id,v_student_auth,'Academic approval completed',
      'Your '||replace(v_request.type,'_',' ')||' request has completed all required official approval stages. Any applicable fee will be handled separately by the Bursar.');
  end if;
  if coalesce(v_fee,0)>0 then
    insert into public.request_notifications(request_id,recipient_auth_id,title,message)
    select distinct v_request.id,u.auth_id,'Approved request requires fee processing',
      'An academically approved '||replace(v_request.type,'_',' ')||' request requires Bursar fee processing. Amount: UGX '||
      to_char(v_fee,'FM999,999,999,990.00')||'. Request reference: '||v_request.id::text
    from public.user_role_assignments a join public.users u on u.id=a.user_id
    where a.role_key='bursar' and a.status='active' and u.auth_id is not null;
  end if;
  return 'approved';
end;
$function$
;

revoke all on function public.mclass_request_stage_assignee(text,uuid,uuid) from anon,authenticated,public;
revoke all on function public.mclass_request_stage_assignee(text,uuid) from anon,authenticated,public;
revoke all on function public.mclass_request_dean_for_faculty(uuid) from anon,authenticated,public;
revoke all on function public.mclass_decide_request_stage(uuid,text,text) from anon,public;
grant execute on function public.mclass_decide_request_stage(uuid,text,text) to authenticated;
