-- Programme-change Dean routing.
-- A single Dean approval is required when both programmes belong to the same faculty.
CREATE OR REPLACE FUNCTION public.mclass_route_academic_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_current_faculty uuid;
  v_destination_faculty uuid;
  v_current_dean uuid;
  v_destination_dean uuid;
  v_student_auth uuid;
begin
  if new.type not in ('programme_change','exemption') then
    return new;
  end if;

  select u.auth_id into v_student_auth
  from public.users u
  where u.reg_no = new.reg_no
  limit 1;

  select pf.faculty_id into v_current_faculty
  from public.mclass_programme_faculties pf
  where lower(trim(pf.programme_name)) = lower(trim(coalesce(new.course_group,'')))
    and pf.is_active
  limit 1;

  if new.type = 'programme_change' then
    select pf.faculty_id into v_destination_faculty
    from public.mclass_programme_faculties pf
    where lower(trim(pf.programme_name)) = lower(trim(coalesce(new.details->>'new_programme','')))
      and pf.is_active
    limit 1;

    if v_current_faculty is null or v_destination_faculty is null then
      raise exception 'Programme-to-faculty mapping is incomplete. Contact the Academic Registrar before submitting this programme-change request.';
    end if;

    v_current_dean := public.mclass_request_dean_for_faculty(v_current_faculty);
    v_destination_dean := public.mclass_request_dean_for_faculty(v_destination_faculty);
    if v_current_dean is null or v_destination_dean is null then
      raise exception 'Both the current and destination faculties must have an active assigned Dean before this request can be submitted.';
    end if;

    if v_current_faculty = v_destination_faculty then
      insert into public.request_approvals
        (request_id,stage_key,faculty_id,assigned_auth_id)
      values (new.id,'faculty_dean',v_current_faculty,v_current_dean);
    else
      insert into public.request_approvals
        (request_id,stage_key,faculty_id,assigned_auth_id)
      values
        (new.id,'current_dean',v_current_faculty,v_current_dean),
        (new.id,'destination_dean',v_destination_faculty,v_destination_dean);
    end if;

    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_student_auth,'Programme change submitted',
        'Your programme-change request is awaiting approval by the Dean of your current faculty and the Dean of your requested faculty.');
    end if;

    if v_current_dean is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_current_dean,'Programme change requires your review',
        'A student programme-change request requires your faculty decision. Request reference: '||new.id::text);
    end if;
    if v_destination_dean is not null and v_destination_dean is distinct from v_current_dean then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_destination_dean,'Programme change requires your review',
        'A student is requesting transfer into your faculty. Your Dean approval is required. Request reference: '||new.id::text);
    end if;

  elsif new.type = 'exemption' then
    if v_current_faculty is null then
      raise exception 'The student programme is not linked to a faculty. Contact the Academic Registrar before submitting this exemption request.';
    end if;

    v_current_dean := public.mclass_request_dean_for_faculty(v_current_faculty);
    if v_current_dean is null then
      raise exception 'An active Dean must be assigned to the student faculty before an exemption request can be submitted.';
    end if;
    insert into public.request_approvals
      (request_id,stage_key,faculty_id,assigned_auth_id)
    values (new.id,'faculty_dean',v_current_faculty,v_current_dean);

    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_student_auth,'Exemption request submitted',
        'Your exemption request has been sent for evaluation by your Faculty Dean. The Academic Registrar office or Head of Department will communicate the outcome.');
    end if;
    if v_current_dean is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values (new.id,v_current_dean,'Exemption request requires evaluation',
        'A student exemption or credit-transfer request requires your faculty evaluation. Request reference: '||new.id::text);
    end if;
  end if;

  return new;
end;
$function$

