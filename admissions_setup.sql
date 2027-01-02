-- MCLASS Uganda Admissions, Selection and Fee Workflow
-- Additive migration. Run after the core schema and supabase/officials_management_setup.sql role helpers.
-- This creates the admissions data model and secure workflow primitives.
-- Real MTN/Airtel/card collections require a contracted provider and server-side webhook.

create extension if not exists pgcrypto;

-- Role-aware admissions checks support multiple active assignments.
create or replace function public.admissions_has_any_role(p_roles text[])
returns boolean language sql stable security definer set search_path=public as $mclass$
 select exists(select 1 from unnest(coalesce(p_roles,'{}'::text[])) as role_list(role_key) where public.mc_has_role(role_key));
$mclass$;
grant execute on function public.admissions_has_any_role(text[]) to authenticated;

create table if not exists public.admissions_fee_schedules (
  id uuid primary key default gen_random_uuid(),
  fee_type text not null check (fee_type in ('application','registration')),
  academic_year text not null,
  intake text not null,
  programme text,
  applicant_category text not null default 'general',
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null default 'UGX' check (currency='UGX'),
  active boolean not null default true,
  effective_from date,
  effective_to date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists admissions_fee_lookup_idx
  on public.admissions_fee_schedules(fee_type,academic_year,intake,active);

create table if not exists public.admissions_applications (
  id uuid primary key default gen_random_uuid(),
  application_no text not null unique,
  applicant_auth_id uuid references auth.users(id) on delete restrict,
  full_name text not null,
  email text not null,
  phone text,
  date_of_birth date,
  gender text,
  nationality text default 'Ugandan',
  previous_school text,
  uneb_index_number text,
  uneb_exam_year int,
  alevel_subjects jsonb not null default '[]'::jsonb,
  alevel_results jsonb not null default '{}'::jsonb,
  calculated_points numeric(8,2),
  programme_choices jsonb not null default '[]'::jsonb,
  academic_year text not null,
  intake text not null,
  applicant_category text not null default 'general',
  status text not null default 'draft'
    check(status in ('draft','submitted','under_review','selected','waiting_list','not_selected','offer_issued','offer_accepted','offer_declined','converted','withdrawn')),
  application_fee_status text not null default 'unpaid'
    check(application_fee_status in ('unpaid','pending','paid','waived')),
  selection_notes text,
  submitted_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists admissions_applicant_auth_idx on public.admissions_applications(applicant_auth_id);
create index if not exists admissions_application_status_idx on public.admissions_applications(status,created_at desc);

create table if not exists public.admissions_programme_criteria (
  id uuid primary key default gen_random_uuid(),
  programme text not null,
  academic_year text not null,
  intake text not null,
  required_subjects jsonb not null default '[]'::jsonb,
  minimum_subject_grades jsonb not null default '{}'::jsonb,
  selection_formula jsonb not null default '{}'::jsonb,
  minimum_points numeric(8,2),
  available_places int check(available_places is null or available_places >= 0),
  notes text,
  active boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique(programme,academic_year,intake)
);

create table if not exists public.admissions_offers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.admissions_applications(id) on delete restrict,
  programme text not null,
  faculty text,
  department text,
  academic_year text not null,
  intake text not null,
  offer_status text not null default 'issued'
    check(offer_status in ('issued','accepted','declined','expired','cancelled')),
  offer_reference text not null unique,
  issued_by uuid references auth.users(id) on delete set null,
  issued_at timestamptz not null default now(),
  response_at timestamptz,
  expires_at timestamptz,
  unique(application_id)
);

create table if not exists public.admissions_fee_payments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.admissions_applications(id) on delete restrict,
  offer_id uuid references public.admissions_offers(id) on delete restrict,
  fee_type text not null check(fee_type in ('application','registration')),
  payment_reference text not null unique,
  amount numeric(14,2) not null check(amount > 0),
  currency text not null default 'UGX' check(currency='UGX'),
  payment_method text check(payment_method in ('bank','mtn','airtel','card','other')),
  provider_transaction_id text,
  evidence_url text,
  status text not null default 'pending'
    check(status in ('pending','awaiting_verification','verified','failed','reversed','waived')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  bursar_note text,
  created_at timestamptz not null default now(),
  unique(application_id,fee_type)
);
create index if not exists admissions_payment_status_idx on public.admissions_fee_payments(status,fee_type,created_at desc);

create table if not exists public.admissions_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_auth_id uuid references auth.users(id) on delete cascade,
  application_id uuid references public.admissions_applications(id) on delete cascade,
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.admissions_student_conversion_queue (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.admissions_applications(id) on delete restrict,
  offer_id uuid not null references public.admissions_offers(id) on delete restrict,
  registration_payment_id uuid references public.admissions_fee_payments(id) on delete restrict,
  status text not null default 'awaiting_faculty_verification'
    check(status in ('awaiting_faculty_verification','awaiting_academic_registrar','ready_for_account','completed','returned')),
  faculty text,
  department text,
  programme text not null,
  assigned_reg_no text,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.admissions_fee_schedules enable row level security;
alter table public.admissions_applications enable row level security;
alter table public.admissions_programme_criteria enable row level security;
alter table public.admissions_offers enable row level security;
alter table public.admissions_fee_payments enable row level security;
alter table public.admissions_notifications enable row level security;
alter table public.admissions_student_conversion_queue enable row level security;

-- Publicly readable active fee schedules and programme criteria; writes remain restricted.
drop policy if exists admissions_fee_read on public.admissions_fee_schedules;
create policy admissions_fee_read on public.admissions_fee_schedules
 for select to anon,authenticated
 using(active=true or public.admissions_has_any_role(array['bursar']));
drop policy if exists admissions_fee_admin on public.admissions_fee_schedules;
create policy admissions_fee_admin on public.admissions_fee_schedules
 for all to authenticated
 using(public.mc_has_role('bursar'))
 with check(public.mc_has_role('bursar'));

drop policy if exists admissions_criteria_read on public.admissions_programme_criteria;
create policy admissions_criteria_read on public.admissions_programme_criteria
 for select to anon,authenticated
 using(active=true or public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']));
drop policy if exists admissions_criteria_manage on public.admissions_programme_criteria;
create policy admissions_criteria_manage on public.admissions_programme_criteria
 for all to authenticated
 using(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']))
 with check(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']));

drop policy if exists admissions_application_read on public.admissions_applications;
create policy admissions_application_read on public.admissions_applications
 for select to authenticated
 using(applicant_auth_id=auth.uid() or public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar','bursar','faculty_registrar','dean','hod']));
drop policy if exists admissions_application_insert on public.admissions_applications;
create policy admissions_application_insert on public.admissions_applications
 for insert to authenticated
 with check(applicant_auth_id=auth.uid() and status='draft' and application_fee_status='unpaid');
drop policy if exists admissions_application_update_applicant on public.admissions_applications;
create policy admissions_application_update_applicant on public.admissions_applications
 for update to authenticated
 using(applicant_auth_id=auth.uid() and status='draft')
 with check(applicant_auth_id=auth.uid() and status='draft');
drop policy if exists admissions_application_staff_update on public.admissions_applications;
create policy admissions_application_staff_update on public.admissions_applications
 for update to authenticated
 using(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']))
 with check(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']));

drop policy if exists admissions_offer_read on public.admissions_offers;
create policy admissions_offer_read on public.admissions_offers
 for select to authenticated
 using(exists(select 1 from public.admissions_applications a where a.id=application_id and a.applicant_auth_id=auth.uid())
   or public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar','faculty_registrar','dean','hod']));
drop policy if exists admissions_offer_staff on public.admissions_offers;
create policy admissions_offer_staff on public.admissions_offers
 for all to authenticated
 using(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']))
 with check(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']));

drop policy if exists admissions_payment_read on public.admissions_fee_payments;
create policy admissions_payment_read on public.admissions_fee_payments
 for select to authenticated
 using(exists(select 1 from public.admissions_applications a where a.id=application_id and a.applicant_auth_id=auth.uid())
   or public.admissions_has_any_role(array['bursar','admissions','admissions_officer','academic_registrar']));
drop policy if exists admissions_payment_claim on public.admissions_fee_payments;
create policy admissions_payment_claim on public.admissions_fee_payments
 for update to authenticated
 using(exists(select 1 from public.admissions_applications a where a.id=application_id and a.applicant_auth_id=auth.uid()) and status='pending')
 with check(status in ('awaiting_verification','pending'));
drop policy if exists admissions_payment_bursar on public.admissions_fee_payments;
create policy admissions_payment_bursar on public.admissions_fee_payments
 for update to authenticated
 using(public.mc_has_role('bursar'))
 with check(public.mc_has_role('bursar'));

drop policy if exists admissions_notifications_read on public.admissions_notifications;
create policy admissions_notifications_read on public.admissions_notifications
 for select to authenticated using(recipient_auth_id=auth.uid());
drop policy if exists admissions_notifications_update on public.admissions_notifications;
create policy admissions_notifications_update on public.admissions_notifications
 for update to authenticated using(recipient_auth_id=auth.uid()) with check(recipient_auth_id=auth.uid());

drop policy if exists admissions_conversion_read on public.admissions_student_conversion_queue;
create policy admissions_conversion_read on public.admissions_student_conversion_queue
 for select to authenticated
 using(
   public.mc_has_role('academic_registrar')
   or public.mc_has_role('bursar')
   or (
     public.mc_has_role('faculty_registrar')
     and exists(
       select 1
       from public.users u
       join public.user_role_assignments ura on ura.user_id=u.id
       join public.mclass_faculties mf on mf.id=ura.faculty_id
       where u.auth_id=auth.uid()
         and ura.role_key='faculty_registrar'
         and ura.status='active'
         and lower(trim(mf.name))=lower(trim(admissions_student_conversion_queue.faculty))
     )
   )
 );
drop policy if exists admissions_conversion_staff on public.admissions_student_conversion_queue;
create policy admissions_conversion_staff on public.admissions_student_conversion_queue
 for update to authenticated
 using(
   public.mc_has_role('academic_registrar')
   or (
     public.mc_has_role('faculty_registrar')
     and exists(
       select 1
       from public.users u
       join public.user_role_assignments ura on ura.user_id=u.id
       join public.mclass_faculties mf on mf.id=ura.faculty_id
       where u.auth_id=auth.uid()
         and ura.role_key='faculty_registrar'
         and ura.status='active'
         and lower(trim(mf.name))=lower(trim(admissions_student_conversion_queue.faculty))
     )
   )
 )
 with check(
   public.mc_has_role('academic_registrar')
   or (
     public.mc_has_role('faculty_registrar')
     and exists(
       select 1
       from public.users u
       join public.user_role_assignments ura on ura.user_id=u.id
       join public.mclass_faculties mf on mf.id=ura.faculty_id
       where u.auth_id=auth.uid()
         and ura.role_key='faculty_registrar'
         and ura.status='active'
         and lower(trim(mf.name))=lower(trim(admissions_student_conversion_queue.faculty))
     )
   )
 );

grant select on public.admissions_fee_schedules,public.admissions_programme_criteria to anon,authenticated;
grant select,insert,update on public.admissions_applications to authenticated;
grant select,insert,update on public.admissions_offers,public.admissions_fee_payments,public.admissions_notifications,public.admissions_student_conversion_queue to authenticated;
grant select,insert,update,delete on public.admissions_fee_schedules,public.admissions_programme_criteria to authenticated;

-- A draft may be submitted only after its application fee has been verified.
create or replace function public.admissions_submit_application(p_application_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_app public.admissions_applications%rowtype; v_paid boolean;
begin
 select * into v_app from public.admissions_applications where id=p_application_id for update;
 if not found or v_app.applicant_auth_id<>auth.uid() then raise exception 'Application not found'; end if;
 if v_app.status<>'draft' then raise exception 'Application is not a draft'; end if;
 select (v_app.application_fee_status='waived' or exists(
  select 1 from public.admissions_fee_payments p where p.application_id=v_app.id and p.fee_type='application' and p.status='verified'
 )) into v_paid;
 if not v_paid then raise exception 'Application fee must be verified before submission'; end if;
 if jsonb_array_length(v_app.programme_choices)=0 then raise exception 'Select at least one programme choice'; end if;
 update public.admissions_applications set status='submitted',submitted_at=now(),updated_at=now() where id=v_app.id;
end $$;

-- Applicant records payment details; this does NOT verify the payment.
create or replace function public.admissions_submit_payment_claim(
 p_application_id uuid,p_fee_type text,p_method text,p_evidence_url text default null,p_provider_reference text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_app public.admissions_applications%rowtype; v_pay public.admissions_fee_payments%rowtype; v_amt numeric; v_ref text;
begin
 select * into v_app from public.admissions_applications where id=p_application_id and applicant_auth_id=auth.uid() for update;
 if not found then raise exception 'Application not found'; end if;
 if p_fee_type not in ('application','registration') then raise exception 'Invalid fee type'; end if;
 if p_fee_type='registration' and not exists(select 1 from public.admissions_offers o where o.application_id=v_app.id and o.offer_status in ('accepted')) then
  raise exception 'Accept your admission offer before paying the registration fee';
 end if;
 select amount into v_amt from public.admissions_fee_schedules
 where fee_type=p_fee_type and academic_year=v_app.academic_year and intake=v_app.intake
 and (programme is null or programme=coalesce((select o.programme from public.admissions_offers o where o.application_id=v_app.id),''))
 and applicant_category=v_app.applicant_category and active=true
 and (effective_from is null or effective_from<=current_date) and (effective_to is null or effective_to>=current_date)
 order by (programme is not null) desc,created_at desc limit 1;
 if v_amt is null or v_amt<=0 then raise exception 'No active fee schedule is configured for this fee'; end if;
 if exists(select 1 from public.admissions_fee_payments where application_id=v_app.id and fee_type=p_fee_type and status='verified') then
  raise exception 'This fee has already been verified';
 end if;
 v_ref:='MCL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.admissions_fee_payments(application_id,fee_type,payment_reference,amount,payment_method,provider_transaction_id,evidence_url,status)
 values(v_app.id,p_fee_type,v_ref,v_amt,p_method,nullif(trim(p_provider_reference),''),nullif(trim(p_evidence_url),''),'awaiting_verification')
 returning * into v_pay;
 if p_fee_type='application' then update public.admissions_applications set application_fee_status='pending' where id=v_app.id; end if;
 return v_pay.id;
end $$;

create or replace function public.admissions_verify_payment(p_payment_id uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_pay public.admissions_fee_payments%rowtype; v_auth uuid;
begin
 if not public.mc_has_role('bursar') then raise exception 'Only the Bursar can verify admissions payments'; end if;
 select * into v_pay from public.admissions_fee_payments where id=p_payment_id for update;
 if not found or v_pay.status<>'awaiting_verification' then raise exception 'Payment is not awaiting verification'; end if;
 update public.admissions_fee_payments set status=case when p_approve then 'verified' else 'failed' end,
 verified_by=auth.uid(),verified_at=now(),bursar_note=p_note where id=v_pay.id;
 select applicant_auth_id into v_auth from public.admissions_applications where id=v_pay.application_id;
 if v_pay.fee_type='application' and p_approve then update public.admissions_applications set application_fee_status='paid' where id=v_pay.application_id; end if;
 if v_auth is not null then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(v_auth,v_pay.application_id,case when p_approve then 'Payment verified' else 'Payment requires attention' end,
   case when p_approve then v_pay.fee_type||' fee payment '||v_pay.payment_reference||' has been verified.' else 'Your payment claim needs attention. '||coalesce(p_note,'Please contact the Bursar.') end);
 end if;
end $$;

create or replace function public.admissions_issue_offer(
 p_application_id uuid,p_programme text,p_faculty text,p_department text,p_expires_at timestamptz default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_app public.admissions_applications%rowtype; v_offer uuid; v_auth uuid; v_ref text;
begin
 if not public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']) then raise exception 'Not authorised to issue admission offers'; end if;
 select * into v_app from public.admissions_applications where id=p_application_id for update;
 if not found or v_app.status not in ('submitted','under_review','selected','waiting_list') then raise exception 'Application is not eligible for an offer'; end if;
 if v_app.application_fee_status not in ('paid','waived') then raise exception 'Application fee must be verified or waived'; end if;
 v_ref:='OFF-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 insert into public.admissions_offers(application_id,programme,faculty,department,academic_year,intake,offer_reference,issued_by,expires_at)
 values(v_app.id,p_programme,p_faculty,p_department,v_app.academic_year,v_app.intake,v_ref,auth.uid(),p_expires_at)
 returning id into v_offer;
 update public.admissions_applications set status='offer_issued' where id=v_app.id;
 select applicant_auth_id into v_auth from public.admissions_applications where id=v_app.id;
 if v_auth is not null then insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
 values(v_auth,v_app.id,'Admission offer issued','Your offer for '||p_programme||' is ready. Reference: '||v_ref); end if;
 return v_offer;
end $$;

create or replace function public.admissions_respond_offer(p_offer_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_offer public.admissions_offers%rowtype; v_app public.admissions_applications%rowtype; v_paid boolean;
begin
 select * into v_offer from public.admissions_offers where id=p_offer_id for update;
 if not found then raise exception 'Offer not found'; end if;
 select * into v_app from public.admissions_applications where id=v_offer.application_id;
 if v_app.applicant_auth_id<>auth.uid() then raise exception 'Offer not found'; end if;
 if v_offer.offer_status<>'issued' then raise exception 'Offer is no longer awaiting a response'; end if;
 update public.admissions_offers set offer_status=case when p_accept then 'accepted' else 'declined' end,response_at=now() where id=v_offer.id;
 update public.admissions_applications set status=case when p_accept then 'offer_accepted' else 'offer_declined' end where id=v_app.id;
 if p_accept then
  select exists(select 1 from public.admissions_fee_payments where application_id=v_app.id and fee_type='registration' and status='verified') into v_paid;
  if not v_paid then
   insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
   values(auth.uid(),v_app.id,'Registration fee required','Your offer is accepted. Please pay the registration fee to continue student registration.');
  end if;
 end if;
end $$;

create or replace function public.admissions_queue_student_registration(p_application_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_app public.admissions_applications%rowtype; v_offer public.admissions_offers%rowtype; v_pay uuid; v_id uuid;
begin
 if not public.admissions_has_any_role(array['academic_registrar','faculty_registrar']) then raise exception 'Only authorised academic registration staff can queue student registration'; end if;
 select * into v_app from public.admissions_applications where id=p_application_id for update;
 if not found or v_app.status<>'offer_accepted' then raise exception 'Applicant must accept the admission offer first'; end if;
 select * into v_offer from public.admissions_offers where application_id=v_app.id and offer_status='accepted';
 if not found then raise exception 'Accepted offer not found'; end if;
 select id into v_pay from public.admissions_fee_payments where application_id=v_app.id and fee_type='registration' and status='verified';
 if v_pay is null then raise exception 'Registration fee must be verified before registration'; end if;
 insert into public.admissions_student_conversion_queue(application_id,offer_id,registration_payment_id,faculty,department,programme)
 values(v_app.id,v_offer.id,v_pay,v_offer.faculty,v_offer.department,v_offer.programme)
 on conflict(application_id) do update set registration_payment_id=excluded.registration_payment_id
 returning id into v_id;
 return v_id;
end $$;

grant execute on function public.admissions_submit_application(uuid) to authenticated;
grant execute on function public.admissions_submit_payment_claim(uuid,text,text,text,text) to authenticated;
grant execute on function public.admissions_verify_payment(uuid,boolean,text) to authenticated;
grant execute on function public.admissions_issue_offer(uuid,text,text,text,timestamptz) to authenticated;
grant execute on function public.admissions_respond_offer(uuid,boolean) to authenticated;
grant execute on function public.admissions_queue_student_registration(uuid) to authenticated;

-- Final role-separation hardening: Main Admin manages system accounts only.
-- Admissions decisions, payment verification and student registration belong
-- to the designated Admissions, Bursar and Registrar offices.
drop policy if exists admissions_application_read on public.admissions_applications;
create policy admissions_application_read on public.admissions_applications
 for select to authenticated
 using(applicant_auth_id=auth.uid()
   or public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar','bursar','faculty_registrar','dean','hod']));

drop policy if exists admissions_application_staff_update on public.admissions_applications;
create policy admissions_application_staff_update on public.admissions_applications
 for update to authenticated
 using(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']))
 with check(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']));

drop policy if exists admissions_offer_read on public.admissions_offers;
create policy admissions_offer_read on public.admissions_offers
 for select to authenticated
 using(exists(select 1 from public.admissions_applications a where a.id=application_id and a.applicant_auth_id=auth.uid())
   or public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar','faculty_registrar','dean','hod']));
drop policy if exists admissions_offer_staff on public.admissions_offers;
create policy admissions_offer_staff on public.admissions_offers
 for all to authenticated
 using(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']))
 with check(public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']));

drop policy if exists admissions_payment_read on public.admissions_fee_payments;
create policy admissions_payment_read on public.admissions_fee_payments
 for select to authenticated
 using(exists(select 1 from public.admissions_applications a where a.id=application_id and a.applicant_auth_id=auth.uid())
   or public.admissions_has_any_role(array['bursar','admissions','admissions_officer','academic_registrar']));
drop policy if exists admissions_payment_bursar on public.admissions_fee_payments;
create policy admissions_payment_bursar on public.admissions_fee_payments
 for update to authenticated
 using(public.admissions_has_any_role(array['bursar']))
 with check(public.admissions_has_any_role(array['bursar']));

drop policy if exists admissions_conversion_read on public.admissions_student_conversion_queue;
create policy admissions_conversion_read on public.admissions_student_conversion_queue
 for select to authenticated
 using(public.admissions_has_any_role(array['academic_registrar','faculty_registrar','bursar']));
drop policy if exists admissions_conversion_staff on public.admissions_student_conversion_queue;
create policy admissions_conversion_staff on public.admissions_student_conversion_queue
 for update to authenticated
 using(public.admissions_has_any_role(array['academic_registrar','faculty_registrar']))
 with check(public.admissions_has_any_role(array['academic_registrar','faculty_registrar']));

-- Admissions review decisions are recorded through a role-checked function
-- and the applicant is notified at every decision stage.
create or replace function public.admissions_record_review(
 p_application_id uuid,p_status text,p_note text default null
) returns void language plpgsql security definer set search_path=public as $$
declare v_app public.admissions_applications%rowtype; v_user_id uuid; v_title text; v_message text;
begin
 if not public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar']) then
  raise exception 'Only Admissions or Academic Registrar can record application decisions';
 end if;
 if p_status not in ('under_review','selected','waiting_list','not_selected') then
  raise exception 'Invalid admissions review status';
 end if;
 select * into v_app from public.admissions_applications where id=p_application_id for update;
 if not found then raise exception 'Application not found'; end if;
 if v_app.status not in ('submitted','under_review','selected','waiting_list') then
  raise exception 'Application is not open for review';
 end if;
 select id into v_user_id from public.users where auth_id=auth.uid() limit 1;
 update public.admissions_applications set status=p_status,
  selection_notes=nullif(trim(coalesce(p_note,'')),''),
  reviewed_by=v_user_id,reviewed_at=now(),updated_at=now()
 where id=v_app.id;
 v_title:=case p_status when 'selected' then 'Application selected for admission'
  when 'waiting_list' then 'Application placed on waiting list'
  when 'not_selected' then 'Application not selected'
  else 'Application review updated' end;
 v_message:='Application '||v_app.application_no||' status: '||replace(p_status,'_',' ')||'. '||
  coalesce(nullif(trim(p_note),''),'Please check your applicant portal for the next step.');
 if v_app.applicant_auth_id is not null then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(v_app.applicant_auth_id,v_app.id,v_title,v_message);
 end if;
end $$;
grant execute on function public.admissions_record_review(uuid,text,text) to authenticated;

-- Registration routing: after the Bursar verifies the registration fee, the
-- queue is created automatically and the scoped Faculty Registrar is notified.
create or replace function public.admissions_verify_payment(p_payment_id uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare
 v_pay public.admissions_fee_payments%rowtype;
 v_app public.admissions_applications%rowtype;
 v_offer public.admissions_offers%rowtype;
 v_queue uuid;
begin
 if not public.admissions_has_any_role(array['bursar']) then
  raise exception 'Only the university Bursar can verify admissions payments';
 end if;
 select * into v_pay from public.admissions_fee_payments where id=p_payment_id for update;
 if not found or v_pay.status<>'awaiting_verification' then raise exception 'Payment is not awaiting verification'; end if;
 select * into v_app from public.admissions_applications where id=v_pay.application_id;
 if v_pay.fee_type='registration' and p_approve then
  select * into v_offer from public.admissions_offers where application_id=v_app.id and offer_status='accepted' limit 1;
  if not found then raise exception 'An accepted admission offer is required before registration payment can be verified'; end if;
 end if;
 update public.admissions_fee_payments set status=case when p_approve then 'verified' else 'failed' end,
  verified_by=auth.uid(),verified_at=now(),bursar_note=p_note where id=v_pay.id;
 if v_pay.fee_type='application' and p_approve then
  update public.admissions_applications set application_fee_status='paid',updated_at=now() where id=v_app.id;
 end if;
 if p_approve and v_pay.fee_type='registration' then
  insert into public.admissions_student_conversion_queue(application_id,offer_id,registration_payment_id,faculty,department,programme)
  values(v_app.id,v_offer.id,v_pay.id,v_offer.faculty,v_offer.department,v_offer.programme)
  on conflict(application_id) do update set registration_payment_id=excluded.registration_payment_id
  returning id into v_queue;
 end if;
 if v_app.applicant_auth_id is not null then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(v_app.applicant_auth_id,v_app.id,
   case when p_approve then 'Payment verified' else 'Payment claim rejected' end,
   case when p_approve and v_pay.fee_type='registration'
    then 'Your registration fee has been verified. Your file has automatically moved to faculty and Academic Registrar checks.'
    when p_approve then v_pay.fee_type||' fee payment '||v_pay.payment_reference||' has been verified. You may continue to the next step.'
    else 'Payment claim '||v_pay.payment_reference||' was not verified. '||coalesce(p_note,'Please check the details and submit a new claim if appropriate.') end);
 end if;
 if p_approve and v_pay.fee_type='application' then
  perform public.mclass_admissions_notify_role(array['admissions','admissions_officer']::text[],v_app.id,
   'Application fee verified','Application '||v_app.application_no||' for '||v_app.full_name||' has a verified application fee and is ready for admissions processing.');
 elsif p_approve and v_pay.fee_type='registration' then
  perform public.mclass_admissions_notify_role(array['faculty_registrar']::text[],v_app.id,
   'Registration awaiting faculty verification','A paid registration file is ready in your faculty-scoped MCLASS registration queue. Open the queue to review the applicant and assign the student registration number.');
 end if;
end $$;

create or replace function public.admissions_faculty_verify_registration(p_queue_id uuid,p_assigned_reg_no text)
returns void language plpgsql security definer set search_path=public as $$
declare v_q public.admissions_student_conversion_queue%rowtype; v_app public.admissions_applications%rowtype;
begin
 if not public.admissions_has_any_role(array['faculty_registrar']) then raise exception 'Only a Faculty Registrar can perform faculty registration verification'; end if;
 if nullif(trim(p_assigned_reg_no),'') is null then raise exception 'Enter the approved student registration number'; end if;
 select * into v_q from public.admissions_student_conversion_queue where id=p_queue_id for update;
 if not found or v_q.status<>'awaiting_faculty_verification' then raise exception 'This registration is not awaiting faculty verification'; end if;
 if not exists(select 1 from public.users u join public.user_role_assignments a on a.user_id=u.id
  join public.mclass_faculties f on f.id=a.faculty_id
  where u.auth_id=auth.uid() and a.role_key='faculty_registrar' and a.status='active'
   and lower(trim(f.name))=lower(trim(v_q.faculty))) then raise exception 'This registration belongs to another faculty'; end if;
 if exists(select 1 from public.users where lower(trim(reg_no))=lower(trim(p_assigned_reg_no))) then raise exception 'That student registration number is already in use'; end if;
 select * into v_app from public.admissions_applications where id=v_q.application_id;
 update public.admissions_student_conversion_queue set status='awaiting_academic_registrar',
  assigned_reg_no=trim(p_assigned_reg_no),verified_by=auth.uid(),verified_at=now() where id=v_q.id;
 perform public.mclass_admissions_notify_role(array['academic_registrar']::text[],v_app.id,
  'Registration awaiting Academic Registrar approval','Faculty verification is complete for '||v_app.application_no||
  ' ('||v_app.full_name||'). Proposed student number: '||trim(p_assigned_reg_no)||'. Review and complete registration.');
 if v_app.applicant_auth_id is not null then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(v_app.applicant_auth_id,v_app.id,'Faculty registration check completed',
   'Your faculty registration checks are complete. Your file is now with the Academic Registrar for final registration.');
 end if;
end $$;

create or replace function public.admissions_academic_approve_registration(p_queue_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_q public.admissions_student_conversion_queue%rowtype; v_app public.admissions_applications%rowtype;
begin
 if not public.admissions_has_any_role(array['academic_registrar']) then raise exception 'Only the Academic Registrar can approve final student registration'; end if;
 select * into v_q from public.admissions_student_conversion_queue where id=p_queue_id for update;
 if not found or v_q.status<>'awaiting_academic_registrar' or nullif(trim(v_q.assigned_reg_no),'') is null then
  raise exception 'Faculty verification and an assigned registration number are required first';
 end if;
 select * into v_app from public.admissions_applications where id=v_q.application_id;
 if not exists(select 1 from public.admissions_fee_payments where id=v_q.registration_payment_id and status='verified' and fee_type='registration') then
  raise exception 'Verified registration payment is required';
 end if;
 update public.admissions_student_conversion_queue set status='ready_for_account',verified_by=auth.uid(),verified_at=now() where id=v_q.id;
 if v_app.applicant_auth_id is not null then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(v_app.applicant_auth_id,v_app.id,'Final registration approved',
   'Your academic registration has been approved. MCLASS is preparing your student account.');
 end if;
end $$;

grant execute on function public.admissions_faculty_verify_registration(uuid,text) to authenticated;
grant execute on function public.admissions_academic_approve_registration(uuid) to authenticated;

-- The Academic Registrar records the approved programme cohort/course group.
alter table public.admissions_student_conversion_queue add column if not exists course_group text;
drop function if exists public.admissions_academic_approve_registration(uuid);
create or replace function public.admissions_academic_approve_registration(p_queue_id uuid,p_course_group text)
returns void language plpgsql security definer set search_path=public as $$
declare v_q public.admissions_student_conversion_queue%rowtype; v_app public.admissions_applications%rowtype;
begin
 if not public.admissions_has_any_role(array['academic_registrar']) then raise exception 'Only the Academic Registrar can approve final student registration'; end if;
 if nullif(trim(p_course_group),'') is null or not exists(select 1 from public.course_groups where name=trim(p_course_group)) then
  raise exception 'Select a valid course group for the student';
 end if;
 select * into v_q from public.admissions_student_conversion_queue where id=p_queue_id for update;
 if not found or v_q.status<>'awaiting_academic_registrar' or nullif(trim(v_q.assigned_reg_no),'') is null then
  raise exception 'Faculty verification and an assigned registration number are required first';
 end if;
 select * into v_app from public.admissions_applications where id=v_q.application_id;
 if not exists(select 1 from public.admissions_fee_payments where id=v_q.registration_payment_id and status='verified' and fee_type='registration') then
  raise exception 'Verified registration payment is required';
 end if;
 update public.admissions_student_conversion_queue set status='ready_for_account',course_group=trim(p_course_group),
  verified_by=auth.uid(),verified_at=now() where id=v_q.id;
 if v_app.applicant_auth_id is not null then
  insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
  values(v_app.applicant_auth_id,v_app.id,'Final registration approved',
   'Your academic registration has been approved for course group '||trim(p_course_group)||'. MCLASS is preparing your student account.');
 end if;
end $$;
grant execute on function public.admissions_academic_approve_registration(uuid,text) to authenticated;

-- Route admissions notifications to every active explicit role assignment,
-- not only the legacy primary role stored in public.users.role.
create or replace function public.mclass_admissions_notify_role(
 p_roles text[],p_application_id uuid,p_title text,p_message text
) returns void language plpgsql security definer set search_path=public as $$
begin
 insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
 select distinct u.auth_id,p_application_id,p_title,p_message
 from public.users u join public.user_role_assignments a on a.user_id=u.id
 where a.status='active' and a.role_key=any(p_roles) and u.auth_id is not null;
end $$;
