-- MCLASS admissions PRN-first payment workflow and full-fee enforcement
-- Applied to the live project; retained here for repeatable deployment.
alter table public.admissions_fee_payments drop constraint if exists admissions_fee_payments_status_check;
alter table public.admissions_fee_payments add constraint admissions_fee_payments_status_check
 check (status = any(array['prn_issued','pending','awaiting_verification','verified','failed','reversed','waived']));
drop index if exists public.admissions_one_open_claim_per_fee;
create unique index admissions_one_open_claim_per_fee on public.admissions_fee_payments(application_id,fee_type)
 where status in ('prn_issued','pending','awaiting_verification');
create unique index if not exists admissions_provider_transaction_unique
 on public.admissions_fee_payments(payment_method,lower(provider_transaction_id))
 where provider_transaction_id is not null and btrim(provider_transaction_id)<>'';
CREATE OR REPLACE FUNCTION public.admissions_submit_application(p_application_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_app public.admissions_applications%rowtype;
begin
 select * into v_app from public.admissions_applications where id=p_application_id and applicant_auth_id=auth.uid() for update;
 if not found then raise exception 'Application not found'; end if;
 if v_app.status<>'draft' then raise exception 'Application is not a draft'; end if;
 if not public.mclass_admissions_application_fee_paid(v_app.id) then raise exception 'The full application fee must be verified by the Bursar before submission'; end if;
 if jsonb_array_length(coalesce(v_app.programme_choices,'[]'::jsonb))=0 then raise exception 'Select at least one programme choice'; end if;
 update public.admissions_applications set status='submitted',submitted_at=now(),updated_at=now() where id=v_app.id;
 perform public.mclass_admissions_notify_role(array['admissions','admissions_officer']::text[],v_app.id,'New fully paid application submitted',
 'Application '||v_app.application_no||' from '||v_app.full_name||' is ready for review. The full application fee has been verified.');
end $function$
;

CREATE OR REPLACE FUNCTION public.admissions_submit_payment_claim(p_application_id uuid, p_fee_type text, p_method text, p_evidence_url text DEFAULT NULL::text, p_provider_reference text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_app public.admissions_applications%rowtype; v_amt numeric; v_ref text; v_pay_id uuid; v_programme text;
begin
 select * into v_app from public.admissions_applications where id=p_application_id and applicant_auth_id=auth.uid() for update;
 if not found then raise exception 'Application not found'; end if;
 if p_fee_type not in ('application','registration') then raise exception 'Invalid fee type'; end if;
 if p_method not in ('bank','mtn','airtel','card','other') then raise exception 'Select a valid payment method'; end if;
 if p_fee_type='registration' and not exists(select 1 from public.admissions_offers o where o.application_id=v_app.id and o.offer_status='accepted') then
   raise exception 'Accept your admission offer before generating the registration-fee PRN';
 end if;
 if exists(select 1 from public.admissions_fee_payments p where p.application_id=v_app.id and p.fee_type=p_fee_type and p.status='verified') then
   raise exception 'This fee has already been verified';
 end if;
 if exists(select 1 from public.admissions_fee_payments p where p.application_id=v_app.id and p.fee_type=p_fee_type and p.status in ('prn_issued','pending','awaiting_verification')) then
   raise exception 'An active PRN already exists for this fee. Use that PRN rather than generating another one.';
 end if;
 v_amt:=public.mclass_admissions_required_fee(v_app.id,p_fee_type);
 if v_amt is null or v_amt<=0 then raise exception 'No active fee schedule matches this application. Contact the Bursar or Admissions Office.';
 end if;
 v_ref:='MCL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.admissions_fee_payments(application_id,fee_type,payment_reference,amount,payment_method,provider_transaction_id,evidence_url,status)
 values(v_app.id,p_fee_type,v_ref,v_amt,p_method,nullif(trim(p_provider_reference),''),nullif(trim(p_evidence_url),''),'prn_issued')
 returning id into v_pay_id;
 if p_fee_type='application' then update public.admissions_applications set application_fee_status='pending',updated_at=now() where id=v_app.id; end if;
 insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
 values(v_app.applicant_auth_id,v_app.id,'Payment PRN generated',
 'Your '||p_fee_type||' fee PRN is '||v_ref||'. Amount due: UGX '||to_char(v_amt,'FM999,999,999,990.00')||'. Pay using an approved university channel, then return to MCLASS and submit the transaction reference for Bursar verification.');
 return v_pay_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.admissions_verify_payment(p_payment_id uuid, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pay public.admissions_fee_payments%rowtype; v_app public.admissions_applications%rowtype;
 v_offer public.admissions_offers%rowtype; v_queue uuid; v_due numeric; v_paid numeric; v_fully_paid boolean:=false;
begin
 if not public.mc_has_role('bursar') then raise exception 'Only the university Bursar can verify admissions payments'; end if;
 select * into v_pay from public.admissions_fee_payments where id=p_payment_id for update;
 if not found or v_pay.status<>'awaiting_verification' then raise exception 'Payment is not awaiting verification; a generated PRN alone is not proof of payment'; end if;
 select * into v_app from public.admissions_applications where id=v_pay.application_id for update;
 if v_pay.fee_type='registration' and p_approve then
   select * into v_offer from public.admissions_offers where application_id=v_app.id and offer_status='accepted' order by issued_at desc limit 1;
   if not found then raise exception 'An accepted admission offer is required before registration payment can be verified'; end if;
 end if;
 v_due:=public.mclass_admissions_required_fee(v_app.id,v_pay.fee_type);
 if p_approve and (v_due is null or v_pay.amount<>v_due) then
   raise exception 'Payment amount does not match the current approved fee schedule. Correct the fee claim before verification.';
 end if;
 update public.admissions_fee_payments set status=case when p_approve then 'verified' else 'failed' end,
   verified_by=auth.uid(),verified_at=now(),bursar_note=p_note where id=v_pay.id;
 if v_pay.fee_type='application' and p_approve then
   select coalesce(sum(amount),0) into v_paid from public.admissions_fee_payments
   where application_id=v_app.id and fee_type='application' and status='verified';
   v_fully_paid:=v_paid>=v_due;
   update public.admissions_applications set application_fee_status=case when v_fully_paid then 'paid' else 'pending' end,updated_at=now()
   where id=v_app.id;
 end if;
 if p_approve and v_pay.fee_type='registration' then
   insert into public.admissions_student_conversion_queue(application_id,offer_id,registration_payment_id,faculty,department,programme)
   values(v_app.id,v_offer.id,v_pay.id,v_offer.faculty,v_offer.department,v_offer.programme)
   on conflict(application_id) do update set registration_payment_id=excluded.registration_payment_id returning id into v_queue;
 end if;
 if v_app.applicant_auth_id is not null then
   insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
   values(v_app.applicant_auth_id,v_app.id,
    case when not p_approve then 'Payment claim rejected' when v_pay.fee_type='application' and not v_fully_paid then 'Partial application payment verified' else 'Payment verified' end,
    case when not p_approve then 'Payment claim '||v_pay.payment_reference||' was not verified. '||coalesce(p_note,'Please check the details and contact the Bursar.')
    when v_pay.fee_type='application' and not v_fully_paid then 'A payment against PRN '||v_pay.payment_reference||' was verified, but the full application fee is not yet paid. Remaining balance: UGX '||to_char(greatest(v_due-v_paid,0),'FM999,999,999,990.00')||'. Admissions review remains locked.'
    when v_pay.fee_type='registration' then 'Your registration fee has been verified. Your file has moved to faculty and Academic Registrar checks.'
    else 'Your full application fee has been verified. Your application can now proceed to Admissions review.' end);
 end if;
 if p_approve and v_pay.fee_type='application' and v_fully_paid then
   perform public.mclass_admissions_notify_role(array['admissions','admissions_officer']::text[],v_app.id,'Fully paid application ready for review',
   'Application '||v_app.application_no||' for '||v_app.full_name||' has a fully verified application fee and is now eligible for Admissions processing.');
 elsif p_approve and v_pay.fee_type='registration' then
   perform public.mclass_admissions_notify_role(array['faculty_registrar']::text[],v_app.id,'Registration awaiting faculty verification',
   'A registration fee has been verified. Open the faculty-scoped registration queue to assign the student registration number.');
 end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.admissions_record_review(p_application_id uuid, p_status text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_app public.admissions_applications%rowtype; v_user_id uuid; v_title text; v_message text;
begin
 if not (public.mc_has_role('admissions') or public.mc_has_role('admissions_officer') or public.mc_has_role('academic_registrar')) then
   raise exception 'Only Admissions or Academic Registrar can record application decisions';
 end if;
 if p_status not in ('under_review','selected','waiting_list','not_selected') then raise exception 'Invalid admissions review status'; end if;
 select * into v_app from public.admissions_applications where id=p_application_id for update;
 if not found then raise exception 'Application not found'; end if;
 if v_app.status not in ('submitted','under_review','selected','waiting_list') then raise exception 'Application is not open for review'; end if;
 if not public.mclass_admissions_application_fee_paid(v_app.id) then
   raise exception 'Admissions review is locked until the full application fee is verified by the Bursar';
 end if;
 select id into v_user_id from public.users where auth_id=auth.uid() limit 1;
 update public.admissions_applications set status=p_status,selection_notes=nullif(trim(coalesce(p_note,'')),''),reviewed_by=v_user_id,reviewed_at=now(),updated_at=now()
 where id=v_app.id;
 v_title:=case p_status when 'selected' then 'Application selected for admission' when 'waiting_list' then 'Application placed on waiting list'
 when 'not_selected' then 'Application not selected' else 'Application review updated' end;
 v_message:='Application '||v_app.application_no||' status: '||replace(p_status,'_',' ')||'. '||
 coalesce(nullif(trim(p_note),''),'Please check your applicant portal for the next step.');
 if v_app.applicant_auth_id is not null then
   insert into public.admissions_notifications(recipient_auth_id,application_id,title,message) values(v_app.applicant_auth_id,v_app.id,v_title,v_message);
 end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.mclass_admissions_required_fee(p_application_id uuid, p_fee_type text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
declare v_app public.admissions_applications%rowtype; v_programme text; v_amount numeric;
begin
 select * into v_app from public.admissions_applications where id=p_application_id;
 if not found then return null; end if;
 if p_fee_type='registration' then
   select o.programme into v_programme from public.admissions_offers o
   where o.application_id=v_app.id and o.offer_status='accepted' order by o.issued_at desc limit 1;
 elsif p_fee_type='application' and jsonb_typeof(v_app.programme_choices)='array' then
   select coalesce(x->>'programme',case when jsonb_typeof(x)='string' then trim(both '"' from x::text) end)
   into v_programme from jsonb_array_elements(v_app.programme_choices) x order by coalesce((x->>'preference')::int,999) limit 1;
 end if;
 select s.amount into v_amount from public.admissions_fee_schedules s
 where s.fee_type=p_fee_type and s.academic_year=v_app.academic_year and s.intake=v_app.intake
   and coalesce(s.applicant_category,'general')=coalesce(v_app.applicant_category,'general')
   and (s.programme is null or s.programme=coalesce(v_programme,''))
   and s.active=true and (s.effective_from is null or s.effective_from<=current_date)
   and (s.effective_to is null or s.effective_to>=current_date)
 order by (s.programme is not null) desc,s.created_at desc limit 1;
 return v_amount;
end $function$
;

CREATE OR REPLACE FUNCTION public.mclass_admissions_application_fee_paid(p_application_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
declare v_app public.admissions_applications%rowtype; v_due numeric; v_paid numeric;
begin
 select * into v_app from public.admissions_applications where id=p_application_id;
 if not found then return false; end if;
 if v_app.application_fee_status='waived' then return true; end if;
 v_due:=public.mclass_admissions_required_fee(v_app.id,'application');
 if v_due is null or v_due<=0 then return false; end if;
 select coalesce(sum(p.amount),0) into v_paid from public.admissions_fee_payments p
 where p.application_id=v_app.id and p.fee_type='application' and p.status='verified';
 return v_paid>=v_due;
end $function$
;

CREATE OR REPLACE FUNCTION public.admissions_record_prn_payment(p_payment_id uuid, p_method text, p_provider_reference text, p_evidence_url text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pay public.admissions_fee_payments%rowtype; v_app public.admissions_applications%rowtype;
begin
 if p_method not in ('bank','mtn','airtel','card','other') then raise exception 'Select a valid payment method'; end if;
 if nullif(trim(coalesce(p_provider_reference,'')),'') is null then raise exception 'Enter the bank or mobile-money transaction reference after paying'; end if;
 select * into v_pay from public.admissions_fee_payments where id=p_payment_id for update;
 if not found then raise exception 'PRN not found'; end if;
 select * into v_app from public.admissions_applications where id=v_pay.application_id;
 if v_app.applicant_auth_id<>auth.uid() then raise exception 'You cannot update another applicant payment'; end if;
 if v_pay.status<>'prn_issued' then raise exception 'This PRN is not awaiting payment details'; end if;
 update public.admissions_fee_payments set status='awaiting_verification',payment_method=p_method,
   provider_transaction_id=trim(p_provider_reference),evidence_url=nullif(trim(p_evidence_url),'')
 where id=v_pay.id;
 perform public.mclass_admissions_notify_role(array['bursar']::text[],v_app.id,'Payment awaiting Bursar verification',
 'Applicant '||v_app.full_name||' ('||v_app.application_no||') reports payment against PRN '||v_pay.payment_reference||
 '. Provider transaction reference: '||trim(p_provider_reference)||'. Verify against the actual university/provider records.');
 insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
 values(v_app.applicant_auth_id,v_app.id,'Payment details submitted',
 'Your payment details for PRN '||v_pay.payment_reference||' have been submitted. The Bursar must verify the payment against university records before you proceed.');
end $function$
;
revoke all on function public.mclass_admissions_required_fee(uuid,text) from public,anon,authenticated;
revoke all on function public.mclass_admissions_application_fee_paid(uuid) from public,anon,authenticated;
revoke all on function public.admissions_record_prn_payment(uuid,text,text,text) from public,anon;
grant execute on function public.admissions_record_prn_payment(uuid,text,text,text) to authenticated;
