-- MCLASS admission-to-registration queue notifications.
-- Apply after admissions_setup.sql and the faculty-scope admissions migrations.
-- Notifies the applicant and the Academic Registrar / assigned Faculty Registrar
-- when a registration item enters the queue or its status changes.

create or replace function public.admissions_notify_registration_queue()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_applicant_auth uuid;
  v_title text;
  v_message text;
  v_is_insert boolean := (tg_op = 'INSERT');
begin
  if v_is_insert then
    v_title := 'Student registration submitted for processing';
    v_message := 'Your accepted admission has entered the student-registration queue. The responsible registration officials will process the account. Application reference: ' || new.application_id::text;
  else
    if new.status is not distinct from old.status then
      return new;
    end if;
    v_title := case new.status
      when 'awaiting_faculty_verification' then 'Registration awaiting faculty verification'
      when 'awaiting_academic_registrar' then 'Registration awaiting Academic Registrar'
      when 'ready_for_account' then 'Registration ready for student account creation'
      when 'completed' then 'Student registration completed'
      when 'returned' then 'Registration returned for attention'
      else 'Student registration status updated'
    end;
    v_message := 'Your student-registration request status is now ' ||
      replace(new.status, '_', ' ') || '. Application reference: ' || new.application_id::text;
  end if;

  select a.applicant_auth_id into v_applicant_auth
  from public.admissions_applications a
  where a.id = new.application_id;

  if v_applicant_auth is not null then
    insert into public.admissions_notifications(recipient_auth_id, application_id, title, message)
    values (v_applicant_auth, new.application_id, v_title, v_message);
  end if;

  -- Academic Registrar has institution-wide registration oversight.
  -- Faculty Registrar notices are limited to the matching active faculty assignment.
  insert into public.admissions_notifications(recipient_auth_id, application_id, title, message)
  select distinct u.auth_id, new.application_id,
    case when v_is_insert then 'New student registration requires processing' else v_title end,
    case when v_is_insert
      then 'An accepted applicant with a verified registration fee has entered the student-registration queue. Application reference: ' || new.application_id::text
      else 'A student-registration queue item changed to ' || replace(new.status, '_', ' ') || '. Application reference: ' || new.application_id::text
    end
  from public.user_role_assignments ura
  join public.users u on u.id = ura.user_id
  where ura.status = 'active'
    and u.auth_id is not null
    and (
      ura.role_key = 'academic_registrar'
      or (
        ura.role_key = 'faculty_registrar'
        and exists (
          select 1
          from public.mclass_faculties mf
          where mf.id = ura.faculty_id
            and lower(trim(mf.name)) = lower(trim(coalesce(new.faculty, '')))
        )
      )
    );

  return new;
end;
$$;

drop trigger if exists admissions_registration_queue_notify on public.admissions_student_conversion_queue;
create trigger admissions_registration_queue_notify
after insert or update of status on public.admissions_student_conversion_queue
for each row execute function public.admissions_notify_registration_queue();

revoke all on function public.admissions_notify_registration_queue() from public;
