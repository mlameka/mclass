-- Notify students when a request's status changes.
create or replace function public.mclass_notify_student_request_status()
returns trigger
language plpgsql security definer
set search_path=public set row_security=off as $$
declare v_auth_id uuid; v_title text; v_message text;
begin
 if new.status is distinct from old.status then
  select auth_id into v_auth_id from public.users where reg_no=new.reg_no and auth_id is not null limit 1;
  if v_auth_id is not null then
   v_title:='Your MCLASS request has been updated';
   v_message:='Your request ('||coalesce(new.type,'general')||') is now '||replace(new.status,'_',' ')||'.';
   if nullif(new.reject_reason,'') is not null then v_message:=v_message||' Reason: '||new.reject_reason; end if;
   insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
   values(v_auth_id,null,v_title,v_message);
  end if;
 end if;
 return new;
end $$;
drop trigger if exists mclass_student_request_status_notification on public.requests;
create trigger mclass_student_request_status_notification
after update of status on public.requests
for each row execute function public.mclass_notify_student_request_status();
revoke all on function public.mclass_notify_student_request_status() from public,anon,authenticated;

drop policy if exists rq_student_insert on public.requests;
create policy rq_student_insert on public.requests for insert to authenticated
with check (public.mc_has_role('student') and reg_no=public.mc_reg()
 and status='pending' and fee=0 and charged=false and decided_by is null);


-- Keep the student's Requests screen in sync with request status changes.
-- Also retain the general admissions notification for the shared notification centre.
create or replace function public.mclass_notify_student_request_status()
returns trigger
language plpgsql security definer
set search_path=public set row_security=off as $$
declare
  v_auth_id uuid;
  v_title text;
  v_message text;
begin
  if new.status is distinct from old.status then
    select auth_id into v_auth_id
    from public.users
    where reg_no=new.reg_no and auth_id is not null
    limit 1;
    if v_auth_id is not null then
      v_title := 'Your MCLASS request has been updated';
      v_message := 'Request reference: '||new.id::text||'. Your '||
        replace(coalesce(new.type,'general'),'_',' ')||' request is now '||
        replace(new.status,'_',' ')||'.';
      if nullif(new.reject_reason,'') is not null then
        v_message := v_message||' Reason: '||new.reject_reason;
      elsif new.status='approved' and coalesce(new.fee,0)>0 then
        v_message := v_message||' Next step: wait for the Bursar fee-processing instructions; do not pay an unverified recipient.';
      elsif new.status='approved' then
        v_message := v_message||' No request fee is recorded. Check your request page for any further instructions.';
      elsif new.status='rejected' then
        v_message := v_message||' Next step: read the reason and contact the responsible office if clarification is needed.';
      end if;
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(new.id,v_auth_id,v_title,v_message);
      insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
      values(v_auth_id,null,v_title,v_message);
    end if;
  end if;
  return new;
end $$;

-- VC oversight must work for every explicitly assigned VC role, not only the primary role.
drop policy if exists vc_supervisor_read on public.requests;
create policy vc_supervisor_read on public.requests
for select to authenticated
using (public.mc_has_role('vc'));


-- Lock down request SECURITY DEFINER helpers and fee-processing RPCs.
-- Trigger functions are invoked by their table triggers, not by API callers.
revoke all on function public.mclass_bursar_process_request_fee(uuid) from public,anon;
grant execute on function public.mclass_bursar_process_request_fee(uuid) to authenticated;
revoke all on function public.mclass_can_read_routed_request(uuid) from public,anon;
grant execute on function public.mclass_can_read_routed_request(uuid) to authenticated;
revoke all on function public.mclass_route_academic_request() from public,anon,authenticated;
revoke all on function public.mclass_route_additional_request() from public,anon,authenticated;
revoke all on function public.mclass_request_dean_for_faculty(uuid) from public,anon,authenticated;
revoke all on function public.mclass_request_stage_assignee(text,uuid) from public,anon,authenticated;
revoke all on function public.mclass_request_stage_assignee(text,uuid,uuid) from public,anon,authenticated;


-- Terminal decisions already write a detailed request-screen notification in
-- the approval RPC. Avoid duplicating that entry while retaining the shared
-- notification-centre alert for every status transition.
create or replace function public.mclass_notify_student_request_status()
returns trigger
language plpgsql security definer
set search_path=public set row_security=off as $$
declare
  v_auth_id uuid;
  v_title text;
  v_message text;
begin
  if new.status is distinct from old.status then
    select auth_id into v_auth_id from public.users
    where reg_no=new.reg_no and auth_id is not null limit 1;
    if v_auth_id is not null then
      v_title := 'Your MCLASS request has been updated';
      v_message := 'Request reference: '||new.id::text||'. Your '||
        replace(coalesce(new.type,'general'),'_',' ')||' request is now '||
        replace(new.status,'_',' ')||'.';
      if nullif(new.reject_reason,'') is not null then
        v_message := v_message||' Reason: '||new.reject_reason;
      elsif new.status='approved' and coalesce(new.fee,0)>0 then
        v_message := v_message||' Next step: the Bursar will process the approved fee and it will appear in your tuition balance. Do not pay an unverified recipient.';
      elsif new.status='approved' then
        v_message := v_message||' No request fee is recorded. Check your request page for any further instructions.';
      elsif new.status='rejected' then
        v_message := v_message||' Next step: read the reason and contact the responsible office if clarification is needed.';
      end if;
      if new.status not in ('approved','rejected') then
        insert into public.request_notifications(request_id,recipient_auth_id,title,message)
        values(new.id,v_auth_id,v_title,v_message);
      end if;
      insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
      values(v_auth_id,null,v_title,v_message);
    end if;
  end if;
  return new;
end $$;
revoke all on function public.mclass_notify_student_request_status() from public,anon,authenticated;
