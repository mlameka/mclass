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
