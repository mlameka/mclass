-- MCLASS: scope admissions application and offer reads to assigned faculties.
-- Also enforce Faculty Registrar scope inside the SECURITY DEFINER registration queue function.
-- Run after officials_management_setup.sql and admissions_setup.sql.

begin;

create or replace function public.admissions_user_has_faculty_role(
  p_role text,
  p_faculty text
)
returns boolean
language sql
stable
security definer
set search_path=public
as $function$
  select exists (
    select 1
    from public.users u
    join public.user_role_assignments ura on ura.user_id=u.id
    join public.mclass_faculties mf on mf.id=ura.faculty_id
    where u.auth_id=auth.uid()
      and ura.role_key=lower(trim(coalesce(p_role,'')))
      and ura.status='active'
      and mf.is_active=true
      and lower(trim(mf.name))=lower(trim(coalesce(p_faculty,'')))
  );
$function$;

create or replace function public.admissions_user_can_view_application(
  p_application_id uuid
)
returns boolean
language sql
stable
security definer
set search_path=public
as $function$
  select exists (
    select 1
    from public.admissions_applications a
    where a.id=p_application_id
      and (
        a.applicant_auth_id=auth.uid()
        or public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar','bursar'])
        or exists (
          select 1
          from public.admissions_offers o
          where o.application_id=a.id
            and (
              public.admissions_user_has_faculty_role('faculty_registrar',o.faculty)
              or public.admissions_user_has_faculty_role('dean',o.faculty)
              or public.admissions_user_has_faculty_role('hod',o.faculty)
            )
        )
      )
  );
$function$;

create or replace function public.admissions_user_can_view_offer(
  p_offer_id uuid
)
returns boolean
language sql
stable
security definer
set search_path=public
as $function$
  select exists (
    select 1
    from public.admissions_offers o
    join public.admissions_applications a on a.id=o.application_id
    where o.id=p_offer_id
      and (
        a.applicant_auth_id=auth.uid()
        or public.admissions_has_any_role(array['admissions','admissions_officer','academic_registrar','bursar'])
        or public.admissions_user_has_faculty_role('faculty_registrar',o.faculty)
        or public.admissions_user_has_faculty_role('dean',o.faculty)
        or public.admissions_user_has_faculty_role('hod',o.faculty)
      )
  );
$function$;

revoke all on function public.admissions_user_has_faculty_role(text,text) from public;
revoke all on function public.admissions_user_can_view_application(uuid) from public;
revoke all on function public.admissions_user_can_view_offer(uuid) from public;
grant execute on function public.admissions_user_has_faculty_role(text,text) to authenticated;
grant execute on function public.admissions_user_can_view_application(uuid) to authenticated;
grant execute on function public.admissions_user_can_view_offer(uuid) to authenticated;

drop policy if exists admissions_application_read on public.admissions_applications;
create policy admissions_application_read on public.admissions_applications
 for select to authenticated
 using(public.admissions_user_can_view_application(id));

drop policy if exists admissions_offer_read on public.admissions_offers;
create policy admissions_offer_read on public.admissions_offers
 for select to authenticated
 using(public.admissions_user_can_view_offer(id));

create or replace function public.admissions_queue_student_registration(p_application_id uuid)
returns uuid
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_app public.admissions_applications%rowtype;
  v_offer public.admissions_offers%rowtype;
  v_pay uuid;
  v_id uuid;
begin
  select * into v_app
  from public.admissions_applications
  where id=p_application_id
  for update;

  if not found or v_app.status<>'offer_accepted' then
    raise exception 'Applicant must accept the admission offer first';
  end if;

  select * into v_offer
  from public.admissions_offers
  where application_id=v_app.id and offer_status='accepted';

  if not found then
    raise exception 'Accepted offer not found';
  end if;

  if public.mc_has_role('academic_registrar') then
    null;
  elsif not public.admissions_user_has_faculty_role('faculty_registrar',v_offer.faculty) then
    raise exception 'Faculty Registrar is not assigned to the applicant faculty';
  end if;

  select id into v_pay
  from public.admissions_fee_payments
  where application_id=v_app.id
    and fee_type='registration'
    and status='verified';

  if v_pay is null then
    raise exception 'Registration fee must be verified before registration';
  end if;

  insert into public.admissions_student_conversion_queue
    (application_id,offer_id,registration_payment_id,faculty,department,programme)
  values
    (v_app.id,v_offer.id,v_pay,v_offer.faculty,v_offer.department,v_offer.programme)
  on conflict(application_id)
  do update set registration_payment_id=excluded.registration_payment_id
  returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.admissions_queue_student_registration(uuid) from public;
grant execute on function public.admissions_queue_student_registration(uuid) to authenticated;

commit;
