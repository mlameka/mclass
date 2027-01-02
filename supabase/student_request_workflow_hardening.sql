-- MCLASS student-request workflow hardening installed on the live database.
-- Base schema and routing:
--   request_workflow_setup.sql
--   request_dean_routing_safety.sql
--   request_additional_workflows.sql
--   request_stage_routing_safety.sql
-- This file preserves the live fee-snapshot decision functions and access policy corrections.

drop policy if exists rq_admin_update on public.requests;
drop policy if exists rq_admin_delete on public.requests;
drop policy if exists rq_read on public.requests;
create policy rq_read on public.requests for select to authenticated
using (reg_no = public.mc_reg());

drop policy if exists rq_read_assigned_stage on public.requests;
create policy rq_read_assigned_stage on public.requests for select to authenticated
using (exists (
  select 1 from public.request_stage_approvals a
  where a.request_id = public.requests.id
    and a.assigned_auth_id = auth.uid()
));

CREATE OR REPLACE FUNCTION public.mclass_decide_request_approval(p_approval_id uuid, p_decision text, p_decision_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_approval public.request_approvals%rowtype;
  v_request public.requests%rowtype;
  v_staff_reg text;
  v_student_auth uuid;
  v_remaining integer;
  v_fee numeric;
begin
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;
  if p_decision = 'rejected' and length(trim(coalesce(p_decision_note,''))) < 3 then
    raise exception 'A rejection reason of at least 3 characters is required';
  end if;
  select * into v_approval from public.request_approvals where id=p_approval_id for update;
  if not found or v_approval.assigned_auth_id is distinct from auth.uid() then
    raise exception 'This approval is not assigned to your account';
  end if;
  if v_approval.status <> 'pending' then raise exception 'This approval has already been decided'; end if;
  if not exists (
    select 1 from public.user_role_assignments a
    join public.users u on u.id=a.user_id
    where u.auth_id=auth.uid() and a.role_key='dean' and a.status='active'
      and a.faculty_id=v_approval.faculty_id
  ) then raise exception 'An active Dean assignment for this faculty is required'; end if;
  select * into v_request from public.requests where id=v_approval.request_id for update;
  if not found or v_request.status <> 'pending' then raise exception 'The student request is no longer pending'; end if;
  select reg_no into v_staff_reg from public.users where auth_id=auth.uid() limit 1;
  update public.request_approvals set status=p_decision,
    decision_note=nullif(trim(coalesce(p_decision_note,'')),''),
    decided_at=now() where id=p_approval_id;
  select auth_id into v_student_auth from public.users where reg_no=v_request.reg_no limit 1;

  if p_decision='rejected' then
    update public.requests set status='rejected',
      reject_reason=coalesce(nullif(trim(coalesce(p_decision_note,'')),''),'Rejected by the responsible Faculty Dean'),
      decided_by=v_staff_reg,decided_at=now() where id=v_request.id;
    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(v_request.id,v_student_auth,'Request not approved',
        'Your '||replace(v_request.type,'_',' ')||' request was not approved. Reason: '||
        coalesce(nullif(trim(coalesce(p_decision_note,'')),''),'Please contact your Faculty Dean.'));
    end if;
    if v_request.type='exemption' then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      select distinct v_request.id,u.auth_id,'Exemption outcome communication required',
        'The Faculty Dean has decided this exemption request. Please communicate the outcome to the student within the required two-week period. Request reference: '||v_request.id::text
      from public.user_role_assignments a join public.users u on u.id=a.user_id
      where a.status='active' and a.role_key in ('academic_registrar','hod')
        and u.auth_id is not null
        and (a.role_key='academic_registrar' or a.faculty_id=v_approval.faculty_id);
    end if;
    return 'rejected';
  end if;

  select count(*) into v_remaining from public.request_approvals
  where request_id=v_request.id and status<>'approved';
  if v_remaining=0 then
    select coalesce(amount,0) into v_fee from public.request_fees where type=v_request.type;
    update public.requests set status='approved',fee=coalesce(v_fee,0),
      decided_by=v_staff_reg,decided_at=now() where id=v_request.id;
    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(v_request.id,v_student_auth,'Academic approval completed',
        'Your '||replace(v_request.type,'_',' ')||' request has received the required Dean approval. Any applicable fee will be handled separately by the Bursar.');
    end if;
    if coalesce(v_fee,0)>0 then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      select distinct v_request.id,u.auth_id,'Approved request requires fee processing',
        'An academically approved '||replace(v_request.type,'_',' ')||' request requires Bursar fee processing. Amount: UGX '||
        to_char(v_fee,'FM999,999,999,990.00')||'. Request reference: '||v_request.id::text
      from public.user_role_assignments a join public.users u on u.id=a.user_id
      where a.role_key='bursar' and a.status='active' and u.auth_id is not null;
    end if;
    if v_request.type='exemption' then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      select distinct v_request.id,u.auth_id,'Exemption outcome communication required',
        'The Faculty Dean has decided this exemption request. Please communicate the outcome to the student within the required two-week period. Request reference: '||v_request.id::text
      from public.user_role_assignments a join public.users u on u.id=a.user_id
      where a.status='active' and a.role_key in ('academic_registrar','hod')
        and u.auth_id is not null
        and (a.role_key='academic_registrar' or a.faculty_id=v_approval.faculty_id);
    end if;
    return 'approved';
  end if;
  if v_student_auth is not null then
    insert into public.request_notifications(request_id,recipient_auth_id,title,message)
    values(v_request.id,v_student_auth,'Faculty approval received',
      'One required Dean approval has been received. Your request is awaiting the remaining faculty decision.');
  end if;
  return 'awaiting_other_dean';
end;
$function$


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
      and ((v_stage.role_key in ('academic_registrar','admissions_officer','librarian') and a.faculty_id is null)
        or (v_stage.role_key not in ('academic_registrar','admissions_officer','librarian') and a.faculty_id=v_stage.faculty_id))
  ) then raise exception 'An active assignment for this approval stage is required'; end if;
  if exists (select 1 from public.request_stage_approvals prior
    where prior.request_id=v_stage.request_id and prior.sequence_no<v_stage.sequence_no and prior.status<>'approved') then
    raise exception 'The previous approval stage must be completed first';
  end if;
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


revoke all on function public.mclass_decide_request_approval(uuid,text,text) from anon,public;
grant execute on function public.mclass_decide_request_approval(uuid,text,text) to authenticated;
revoke all on function public.mclass_decide_request_stage(uuid,text,text) from public;
grant execute on function public.mclass_decide_request_stage(uuid,text,text) to authenticated;
