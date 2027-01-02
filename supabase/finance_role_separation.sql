-- MCLASS Finance role-separation hardening
-- Apply after finance_setup.sql and officials_management_setup.sql.
-- Main Admin is deliberately excluded from financial operations and bank approvals.

create or replace function public.finance_implement_bank_change(p_request_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_req public.finance_bank_change_requests%rowtype; v_bank_id uuid;
begin
 if auth.uid() is null or not public.mc_has_role('bursar') then
  raise exception 'Only the Bursar can implement a Chancellor-approved bank account change';
 end if;
 select * into v_req from public.finance_bank_change_requests where id=p_request_id for update;
 if not found or v_req.status<>'approved' then raise exception 'Only a Chancellor-approved request can be implemented'; end if;
 if upper(coalesce(v_req.bank_name,'')) like '%TEST%' or upper(coalesce(v_req.account_name,'')) like '%NOT REAL%'
  or upper(coalesce(v_req.account_number,'')) like 'TEST-%' or upper(coalesce(v_req.branch,'')) like '%NON-OPERATING%' then
  raise exception 'TEST bank details are fictional and cannot be activated as a real university bank account';
 end if;
 update public.finance_bank_accounts set is_active=false where is_active=true;
 insert into public.finance_bank_accounts(bank_name,account_name,account_number,branch,is_active,activated_at,created_by)
 values(v_req.bank_name,v_req.account_name,v_req.account_number,v_req.branch,true,now(),auth.uid())
 returning id into v_bank_id;
 update public.finance_bank_change_requests set status='implemented',implemented_by=auth.uid(),
  implemented_at=now(),implemented_bank_account_id=v_bank_id where id=p_request_id;
 perform public.finance_add_audit_event('bank_change_request',p_request_id,'implemented',
  'Bursar implemented the fully approved bank account change',jsonb_build_object('bank_account_id',v_bank_id));
 perform public.finance_add_audit_event('bank_account',v_bank_id,'activated',
  'New university bank account activated through approved workflow',
  jsonb_build_object('bank_name',v_req.bank_name,'account_name',v_req.account_name));
 return v_bank_id;
end $$;

create or replace function public.finance_archive_test_bank_request(p_request_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_req public.finance_bank_change_requests%rowtype;
begin
 if auth.uid() is null or not public.mc_has_role('bursar') then raise exception 'Only the Bursar can close a fictional test request'; end if;
 select * into v_req from public.finance_bank_change_requests where id=p_request_id for update;
 if not found or v_req.status<>'approved' then raise exception 'Only a fully approved test request can be closed here'; end if;
 if not (upper(coalesce(v_req.bank_name,'')) like '%TEST%' or upper(coalesce(v_req.account_name,'')) like '%NOT REAL%'
  or upper(coalesce(v_req.account_number,'')) like 'TEST%' or upper(coalesce(v_req.branch,'')) like '%NON-OPERATING%') then
  raise exception 'This action is only for clearly fictional test requests';
 end if;
 update public.finance_bank_change_requests set archived_at=coalesce(archived_at,now()),archived_by=auth.uid() where id=p_request_id;
 perform public.finance_add_audit_event('bank_change_request',p_request_id,'test_request_archived',
  'Bursar closed a fully approved fictional test request. No bank account was activated.',
  jsonb_build_object('status',v_req.status,'fictional',true));
end $$;

create or replace function public.finance_submit_bank_change_request(
 p_bank_name text,p_account_name text,p_account_number text,p_branch text,p_reason text
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null or not public.mc_has_role('bursar') then raise exception 'Only the Bursar can submit a bank account change request'; end if;
 if nullif(trim(p_bank_name),'') is null or nullif(trim(p_account_name),'') is null
  or nullif(trim(p_account_number),'') is null or nullif(trim(p_reason),'') is null then
  raise exception 'Bank, account name, account number and reason are required';
 end if;
 insert into public.finance_bank_change_requests(bank_name,account_name,account_number,branch,reason,requested_by)
 values(trim(p_bank_name),trim(p_account_name),trim(p_account_number),nullif(trim(p_branch),''),trim(p_reason),auth.uid())
 returning id into v_id;
 perform public.finance_add_audit_event('bank_change_request',v_id,'submitted','Bursar submitted a proposed university bank account change');
 return v_id;
end $$;

create or replace function public.finance_auditor_review_bank_change(p_request_id uuid,p_approved boolean,p_notes text)
returns void language plpgsql security definer set search_path=public as $$
declare v_status text;
begin
 if auth.uid() is null or not (public.mc_has_role('internal_auditor') or public.mc_has_role('auditor')) then
  raise exception 'Only the Internal Auditor can review this request';
 end if;
 if nullif(trim(p_notes),'') is null then raise exception 'Review notes are required'; end if;
 select status into v_status from public.finance_bank_change_requests where id=p_request_id for update;
 if not found or v_status<>'submitted' then raise exception 'Request is not awaiting audit review'; end if;
 update public.finance_bank_change_requests set status=case when p_approved then 'auditor_approved' else 'auditor_rejected' end,
  auditor_reviewed_by=auth.uid(),auditor_reviewed_at=now(),auditor_notes=trim(p_notes) where id=p_request_id;
 perform public.finance_add_audit_event('bank_change_request',p_request_id,
  case when p_approved then 'auditor_approved' else 'auditor_rejected' end,trim(p_notes));
end $$;

create or replace function public.finance_vc_recommend_bank_change(p_request_id uuid,p_recommend boolean,p_notes text)
returns void language plpgsql security definer set search_path=public as $$
declare v_status text;
begin
 if auth.uid() is null or not public.mc_has_role('vc') then raise exception 'Only the Vice Chancellor can make this decision'; end if;
 if nullif(trim(p_notes),'') is null then raise exception 'Decision notes are required'; end if;
 select status into v_status from public.finance_bank_change_requests where id=p_request_id for update;
 if not found or v_status<>'auditor_approved' then raise exception 'Request must pass Internal Audit review first'; end if;
 update public.finance_bank_change_requests set status=case when p_recommend then 'vc_recommended' else 'vc_rejected' end,
  vc_decided_by=auth.uid(),vc_decided_at=now(),vc_notes=trim(p_notes) where id=p_request_id;
 perform public.finance_add_audit_event('bank_change_request',p_request_id,
  case when p_recommend then 'vc_recommended' else 'vc_rejected' end,trim(p_notes));
end $$;

create or replace function public.finance_chancellor_decide_bank_change(p_request_id uuid,p_approve boolean,p_notes text)
returns void language plpgsql security definer set search_path=public as $$
declare v_status text;
begin
 if auth.uid() is null or not public.mc_has_role('chancellor') then raise exception 'Only the Chancellor can give final institutional approval'; end if;
 if nullif(trim(p_notes),'') is null then raise exception 'Decision notes are required'; end if;
 select status into v_status from public.finance_bank_change_requests where id=p_request_id for update;
 if not found or v_status<>'vc_recommended' then raise exception 'Request must be recommended by the Vice Chancellor first'; end if;
 update public.finance_bank_change_requests set status=case when p_approve then 'approved' else 'chancellor_rejected' end,
  chancellor_decided_by=auth.uid(),chancellor_decided_at=now(),chancellor_notes=trim(p_notes) where id=p_request_id;
 perform public.finance_add_audit_event('bank_change_request',p_request_id,
  case when p_approve then 'chancellor_approved' else 'chancellor_rejected' end,trim(p_notes));
end $$;

create or replace function public.finance_notify_bank_change_stage()
returns trigger language plpgsql security definer set search_path=public set row_security=off as $$
declare target_role text; notification_title text; notification_message text; target_user_id uuid;
begin
 if tg_op='INSERT' then
  target_role:='internal_auditor'; notification_title:='Bank account change requires audit review';
  notification_message:='A Bursar has submitted a proposed bank account change. Please review it in Finance & Audit.';
 elsif new.status is distinct from old.status then
  if new.status='auditor_approved' then
   target_role:='vc'; notification_title:='Bank change awaits your recommendation';
   notification_message:='The Internal Auditor has approved the proposed bank account change. Please review and recommend or reject it.';
  elsif new.status='vc_recommended' then
   target_role:='chancellor'; notification_title:='Bank change awaits final approval';
   notification_message:='The Vice Chancellor has recommended the proposed bank account change. Please give final approval or reject it.';
  elsif new.status='approved' then
   target_role:='bursar'; notification_title:='Bank change approved for implementation';
   notification_message:='The Chancellor has given final approval. The Bursar can now implement the bank account change.';
  elsif new.status in ('auditor_rejected','vc_rejected','chancellor_rejected') then
   notification_title:='Bank account change rejected';
   notification_message:='The proposed bank account change was rejected. Please review the decision and notes.';
   for target_user_id in select distinct u.id from public.users u join public.user_role_assignments a on a.user_id=u.id
    where a.role_key='bursar' and a.status='active'
   loop
    insert into public.finance_notifications(recipient_user_id,request_id,title,message)
    values(target_user_id,new.id,notification_title,notification_message);
   end loop;
   return new;
  else return new; end if;
 else return new; end if;
 for target_user_id in select distinct u.id from public.users u join public.user_role_assignments a on a.user_id=u.id
  where a.role_key=target_role and a.status='active'
 loop
  insert into public.finance_notifications(recipient_user_id,request_id,title,message)
  values(target_user_id,new.id,notification_title,notification_message);
 end loop;
 return new;
end $$;

create or replace function public.set_tuition_fees(p_reg text,p_paid numeric,p_fee numeric default null,p_prev numeric default null)
returns void language plpgsql security definer set search_path=public as $$
declare v record; v_fee numeric;
begin
 if not public.mc_has_role('bursar') then raise exception 'Only the university Bursar can update student tuition records'; end if;
 if p_paid<0 or coalesce(p_fee,0)<0 or coalesce(p_prev,0)<0 then raise exception 'Amounts cannot be negative'; end if;
 select * into v from public.users where reg_no=p_reg and role='student';
 if not found then raise exception 'Student not found'; end if;
 v_fee:=coalesce(p_fee,v.tuition_amount,0);
 insert into public.tuition_log(reg_no,old_paid,new_paid,old_prev,new_prev,entered_by)
 values(p_reg,coalesce(v.amount_paid,0),p_paid,coalesce(v.prev_balance,0),coalesce(p_prev,v.prev_balance,0),public.me_reg());
 update public.users set amount_paid=p_paid,tuition_amount=v_fee,prev_balance=coalesce(p_prev,prev_balance),
  prev_unpaid_pct=case when p_prev is not null and p_prev=0 then 0 else prev_unpaid_pct end,
  tuition_pct=case when v_fee>0 then least(100,round(p_paid/v_fee*100))::int else tuition_pct end where id=v.id;
end $$;

create or replace function public.reset_semester_tuition()
returns integer language plpgsql security definer set search_path=public as $$
declare n int;
begin
 if not public.mc_has_role('bursar') then raise exception 'Only the Bursar can perform the semester tuition rollover'; end if;
 if exists(select 1 from public.tuition_resets where reset_at>now()-interval '150 days') then
  raise exception 'A reset was already done in the last 150 days. Balances were already saved.';
 end if;
 update public.users set prev_balance=coalesce(prev_balance,0)+greatest(coalesce(tuition_amount,0)-coalesce(amount_paid,0),0),
  prev_unpaid_pct=case when coalesce(tuition_amount,0)=0 and coalesce(tuition_pct,0)<100
   then greatest(coalesce(prev_unpaid_pct,0),100-coalesce(tuition_pct,0)) else coalesce(prev_unpaid_pct,0) end,
  amount_paid=0,tuition_pct=0,fees_unlocked=false where role='student';
 get diagnostics n=row_count;
 update public.tuition_codes set used=true where coalesce(used,false)=false;
 insert into public.tuition_resets(students,reset_by) values(n,public.me_reg());
 return n;
end $$;

revoke all on function public.finance_add_audit_event(text,uuid,text,text,jsonb) from public,authenticated;

drop policy if exists finance_audit_events_read on public.finance_audit_events;
create policy finance_audit_events_read on public.finance_audit_events for select to authenticated
 using(public.mc_has_role('vc') or public.mc_has_role('internal_auditor') or public.mc_has_role('chancellor'));
drop policy if exists finance_audit_findings_read on public.finance_audit_findings;
create policy finance_audit_findings_read on public.finance_audit_findings for select to authenticated
 using(public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
drop policy if exists finance_bank_accounts_read on public.finance_bank_accounts;
create policy finance_bank_accounts_read on public.finance_bank_accounts for select to authenticated
 using(is_active=true or public.mc_has_role('bursar') or public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
drop policy if exists finance_bank_requests_read on public.finance_bank_change_requests;
create policy finance_bank_requests_read on public.finance_bank_change_requests for select to authenticated
 using(public.mc_has_role('bursar') or public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
drop policy if exists finance_transactions_read on public.finance_payment_transactions;
create policy finance_transactions_read on public.finance_payment_transactions for select to authenticated
 using(student_user_id=public.finance_current_user_id() or public.mc_has_role('bursar') or public.mc_has_role('internal_auditor')
  or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
drop policy if exists finance_tuition_audit_read on public.finance_tuition_audit_log;
create policy finance_tuition_audit_read on public.finance_tuition_audit_log for select to authenticated
 using(public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
drop policy if exists codes_staff on public.tuition_codes;
create policy codes_staff on public.tuition_codes for all to authenticated
 using(public.mc_has_role('bursar')) with check(public.mc_has_role('bursar'));
drop policy if exists tuition_log_read on public.tuition_log;
create policy tuition_log_read on public.tuition_log for select to authenticated
 using(public.mc_has_role('bursar') or public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
drop policy if exists tuition_resets_read on public.tuition_resets;
create policy tuition_resets_read on public.tuition_resets for select to authenticated
 using(public.mc_has_role('bursar') or public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
