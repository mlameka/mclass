-- MCLASS admissions portal completion upgrade
-- Run once in Supabase SQL Editor AFTER admissions_setup.sql.
-- Preserves payment history while allowing a new claim after a failed claim.

alter table public.admissions_applications
  add column if not exists uce_exam_year integer,
  add column if not exists uce_index_number text,
  add column if not exists uce_results jsonb not null default '{}'::jsonb,
  add column if not exists uace_exam_year integer,
  add column if not exists uace_index_number text,
  add column if not exists date_of_birth date,
  add column if not exists gender text;

-- The original one-payment-per-fee constraint blocked retries. Keep every attempt.
alter table public.admissions_fee_payments
  drop constraint if exists admissions_fee_payments_application_id_fee_type_key;

-- Prevent duplicate active claims, but allow a new claim after a failed/reversed attempt.
create unique index if not exists admissions_one_open_claim_per_fee
  on public.admissions_fee_payments(application_id,fee_type)
  where status in ('pending','awaiting_verification');

create or replace function public.mclass_admissions_notify_role(
  p_roles text[], p_application_id uuid, p_title text, p_message text
) returns void language plpgsql security definer set search_path=public as $$
begin
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  select distinct u.auth_id,p_application_id,p_title,p_message
  from public.users u
  where lower(coalesce(u.role,''))=any(p_roles)
    and u.auth_id is not null;
end $$;

create or replace function public.admissions_submit_payment_claim(
 p_application_id uuid,p_fee_type text,p_method text,
 p_evidence_url text default null,p_provider_reference text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare
 v_app public.admissions_applications%rowtype;
 v_pay public.admissions_fee_payments%rowtype;
 v_amt numeric; v_ref text;
begin
 select * into v_app from public.admissions_applications
 where id=p_application_id and applicant_auth_id=auth.uid() for update;
 if not found then raise exception 'Application not found'; end if;
 if p_fee_type not in ('application','registration') then raise exception 'Invalid fee type'; end if;
 if p_method not in ('bank','mtn','airtel','card','other') then raise exception 'Select a valid payment method'; end if;
 if p_fee_type='registration' and not exists(
   select 1 from public.admissions_offers o where o.application_id=v_app.id and o.offer_status='accepted'
 ) then raise exception 'Accept your admission offer before paying the registration fee'; end if;
 if exists(select 1 from public.admissions_fee_payments
   where application_id=v_app.id and fee_type=p_fee_type and status='verified') then
   raise exception 'This fee has already been verified';
 end if;
 if exists(select 1 from public.admissions_fee_payments
   where application_id=v_app.id and fee_type=p_fee_type and status in ('pending','awaiting_verification')) then
   raise exception 'A payment claim is already awaiting Bursar verification';
 end if;
 select amount into v_amt from public.admissions_fee_schedules
 where fee_type=p_fee_type and academic_year=v_app.academic_year and intake=v_app.intake
 and (programme is null or programme=coalesce(
   (select o.programme from public.admissions_offers o where o.application_id=v_app.id and o.offer_status='accepted' limit 1),''))
 and applicant_category=v_app.applicant_category and active=true
 and (effective_from is null or effective_from<=current_date)
 and (effective_to is null or effective_to>=current_date)
 order by (programme is not null) desc,created_at desc limit 1;
 if v_amt is null or v_amt<=0 then raise exception 'No active fee schedule is configured for this fee'; end if;
 v_ref:='MCL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.admissions_fee_payments(
   application_id,fee_type,payment_reference,amount,payment_method,
   provider_transaction_id,evidence_url,status
 ) values(
   v_app.id,p_fee_type,v_ref,v_amt,p_method,
   nullif(trim(p_provider_reference),''),nullif(trim(p_evidence_url),''),'awaiting_verification'
 ) returning * into v_pay;
 if p_fee_type='application' then
   update public.admissions_applications set application_fee_status='pending' where id=v_app.id;
 end if;
 perform public.mclass_admissions_notify_role(
   array['bursar'],v_app.id,'Admissions payment awaiting verification',
   'Applicant '||v_app.full_name||' ('||v_app.application_no||') submitted a '||
   p_fee_type||' fee claim. Reference: '||v_ref||'. Verify against trusted university records.'
 );
 return v_pay.id;
end $$;

create or replace function public.admissions_verify_payment(
 p_payment_id uuid,p_approve boolean,p_note text default null
) returns void language plpgsql security definer set search_path=public as $$
declare
 v_pay public.admissions_fee_payments%rowtype;
 v_app public.admissions_applications%rowtype;
begin
 if public.mc_role() not in ('admin','bursar') then
   raise exception 'Only the Bursar or Main Admin can verify admissions payments';
 end if;
 select * into v_pay from public.admissions_fee_payments where id=p_payment_id for update;
 if not found or v_pay.status<>'awaiting_verification' then
   raise exception 'Payment is not awaiting verification';
 end if;
 select * into v_app from public.admissions_applications where id=v_pay.application_id;
 update public.admissions_fee_payments
 set status=case when p_approve then 'verified' else 'failed' end,
     verified_by=auth.uid(),verified_at=now(),bursar_note=p_note
 where id=v_pay.id;
 if v_pay.fee_type='application' and p_approve then
   update public.admissions_applications set application_fee_status='paid' where id=v_app.id;
 end if;
 if v_app.applicant_auth_id is not null then
   insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
   values(v_app.applicant_auth_id,v_app.id,
     case when p_approve then 'Payment verified' else 'Payment claim rejected' end,
     case when p_approve
       then v_pay.fee_type||' fee payment '||v_pay.payment_reference||
            ' has been verified. You may continue to the next step.'
       else 'Payment claim '||v_pay.payment_reference||' was not verified. '||
            coalesce(p_note,'Please check the details and submit a new claim if appropriate.') end);
 end if;
 if p_approve and v_pay.fee_type='application' then
   perform public.mclass_admissions_notify_role(
     array['admissions','admissions_officer'],v_app.id,
     'Application fee verified',
     'Application '||v_app.application_no||' for '||v_app.full_name||
     ' has a verified application fee and is ready for admissions processing.'
   );
 elsif p_approve and v_pay.fee_type='registration' then
   perform public.mclass_admissions_notify_role(
     array['faculty_registrar'],v_app.id,
     'Registration fee verified',
     'Registration fee verified for '||v_app.application_no||' ('||v_app.full_name||
     '). Faculty verification can proceed.'
   );
 end if;
end $$;

-- Keep notifications visible to the intended recipient only.
drop policy if exists admissions_notifications_read on public.admissions_notifications;
create policy admissions_notifications_read on public.admissions_notifications
 for select to authenticated using(recipient_auth_id=auth.uid());
drop policy if exists admissions_notifications_update on public.admissions_notifications;
create policy admissions_notifications_update on public.admissions_notifications
 for update to authenticated using(recipient_auth_id=auth.uid())
 with check(recipient_auth_id=auth.uid());

grant execute on function public.admissions_submit_payment_claim(uuid,text,text,text,text) to authenticated;
grant execute on function public.admissions_verify_payment(uuid,boolean,text) to authenticated;
revoke all on function public.mclass_admissions_notify_role(text[],uuid,text,text) from public,anon,authenticated;


-- Workflow transition notifications: application submission, offer response and
-- hand-off into faculty/university registration.
create or replace function public.admissions_submit_application(p_application_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_app public.admissions_applications%rowtype; v_paid boolean;
begin
 select * into v_app from public.admissions_applications where id=p_application_id for update;
 if not found or v_app.applicant_auth_id<>auth.uid() then raise exception 'Application not found'; end if;
 if v_app.status<>'draft' then raise exception 'Application is not a draft'; end if;
 select (v_app.application_fee_status='waived' or exists(
  select 1 from public.admissions_fee_payments p
  where p.application_id=v_app.id and p.fee_type='application' and p.status='verified'
 )) into v_paid;
 if not v_paid then raise exception 'Application fee must be verified before submission'; end if;
 if jsonb_array_length(v_app.programme_choices)=0 then raise exception 'Select at least one programme choice'; end if;
 update public.admissions_applications set status='submitted',submitted_at=now(),updated_at=now() where id=v_app.id;
 perform public.mclass_admissions_notify_role(
  array['admissions','admissions_officer'],v_app.id,'New application submitted',
  'Application '||v_app.application_no||' from '||v_app.full_name||
  ' is ready for review. Open the Admissions desk to assess the UCE/UACE results and programme choices.'
 );
end $$;

create or replace function public.admissions_respond_offer(p_offer_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_offer public.admissions_offers%rowtype; v_app public.admissions_applications%rowtype;
begin
 select * into v_offer from public.admissions_offers where id=p_offer_id for update;
 if not found then raise exception 'Offer not found'; end if;
 select * into v_app from public.admissions_applications where id=v_offer.application_id;
 if v_app.applicant_auth_id<>auth.uid() then raise exception 'Offer not found'; end if;
 if v_offer.offer_status<>'issued' then raise exception 'Offer is no longer awaiting a response'; end if;
 update public.admissions_offers set offer_status=case when p_accept then 'accepted' else 'declined' end,response_at=now() where id=v_offer.id;
 update public.admissions_applications set status=case when p_accept then 'offer_accepted' else 'offer_declined' end where id=v_app.id;
 perform public.mclass_admissions_notify_role(
  array['admissions','admissions_officer'],v_app.id,
  case when p_accept then 'Admission offer accepted' else 'Admission offer declined' end,
  v_app.full_name||' ('||v_app.application_no||') has '||
  case when p_accept then 'accepted' else 'declined' end||
  ' the offer for '||v_offer.programme||'.'
 );
 if p_accept then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(auth.uid(),v_app.id,'Registration fee required',
   'Your offer is accepted. Please pay the registration fee. Your student registration proceeds after Bursar verification and faculty/university checks.');
 end if;
end $$;

create or replace function public.admissions_queue_student_registration(p_application_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_app public.admissions_applications%rowtype; v_offer public.admissions_offers%rowtype;
 v_pay uuid; v_id uuid;
begin
 if public.mc_role() not in ('admin','academic_registrar','faculty_registrar') then
  raise exception 'Only authorised academic registration staff can queue student registration';
 end if;
 select * into v_app from public.admissions_applications where id=p_application_id for update;
 if not found or v_app.status<>'offer_accepted' then raise exception 'Applicant must accept the admission offer first'; end if;
 select * into v_offer from public.admissions_offers where application_id=v_app.id and offer_status='accepted' limit 1;
 if not found then raise exception 'Accepted offer not found'; end if;
 select id into v_pay from public.admissions_fee_payments
 where application_id=v_app.id and fee_type='registration' and status='verified'
 order by verified_at desc limit 1;
 if v_pay is null then raise exception 'Registration fee must be verified before registration'; end if;
 insert into public.admissions_student_conversion_queue(
  application_id,offer_id,registration_payment_id,faculty,department,programme
 ) values(v_app.id,v_offer.id,v_pay,v_offer.faculty,v_offer.department,v_offer.programme)
 on conflict(application_id) do update set registration_payment_id=excluded.registration_payment_id
 returning id into v_id;
 perform public.mclass_admissions_notify_role(
  array['academic_registrar'],v_app.id,'Student registration awaiting university review',
  'Applicant '||v_app.full_name||' ('||v_app.application_no||
  ') has paid the registration fee and is in the registration queue for faculty verification.'
 );
 if v_app.applicant_auth_id is not null then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(v_app.applicant_auth_id,v_app.id,'Registration sent for verification',
   'Your registration fee is verified. Your details have been sent for faculty and Academic Registrar checks.');
 end if;
 return v_id;
end $$;

grant execute on function public.admissions_submit_application(uuid) to authenticated;
grant execute on function public.admissions_respond_offer(uuid,boolean) to authenticated;
grant execute on function public.admissions_queue_student_registration(uuid) to authenticated;
