-- MCLASS Help & Support ownership: Dean of Students.
-- This role is institution-wide and handles student help requests only.
insert into public.mclass_roles(role_key,display_name,role_category,is_active)
values('dean_of_students','Dean of Students','official',true)
on conflict(role_key) do update
set display_name=excluded.display_name,role_category='official',is_active=true;

-- Extend global request assignee resolution to the Dean of Students.
do $$
declare d text;
begin
 select pg_get_functiondef('public.mclass_request_stage_assignee(text,uuid,uuid)'::regprocedure) into d;
 d:=replace(d,
   'p_role_key not in (''academic_registrar'',''admissions_officer'',''librarian'')',
   'p_role_key not in (''academic_registrar'',''admissions_officer'',''librarian'',''dean_of_students'')');
 execute d;

 select pg_get_functiondef('public.mclass_decide_request_stage(uuid,text,text)'::regprocedure) into d;
 d:=replace(d,
   'v_stage.role_key in (''academic_registrar'',''admissions_officer'',''librarian'')',
   'v_stage.role_key in (''academic_registrar'',''admissions_officer'',''librarian'',''dean_of_students'')');
 execute d;
end $$;

-- Route Help & Support directly to one institution-wide Dean of Students.
create or replace function public.mclass_route_additional_request()
returns trigger
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_faculty uuid;
  v_department uuid;
  v_student_auth uuid;
  v_stages text[];
  v_roles text[];
  v_labels text[];
  v_assignee uuid;
  v_i integer;
begin
  if new.type='help' then
    select u.auth_id into v_student_auth
    from public.users u where u.reg_no=new.reg_no limit 1;
    v_assignee:=public.mclass_request_stage_assignee('dean_of_students',null,null);
    if v_assignee is null then
      raise exception 'No unique active Dean of Students is assigned. Contact the Main Admin to complete the official assignment.';
    end if;
    insert into public.request_stage_approvals
      (request_id,stage_key,role_key,sequence_no,faculty_id,department_id,assigned_auth_id,status)
    values(new.id,'dean_of_students','dean_of_students',1,null,null,v_assignee,'pending');
    if v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(new.id,v_student_auth,'Help & Support request submitted',
        'Your Help & Support request has been sent to the Dean of Students. Request reference: '||new.id::text);
    end if;
    insert into public.request_notifications(request_id,recipient_auth_id,title,message)
    values(new.id,v_assignee,'Help & Support request requires your attention',
      'A student has submitted a Help & Support request. Review and respond to request reference: '||new.id::text);
    return new;
  end if;

  if new.type not in ('resit','retake','intake_change','session_change','graduation') then return new; end if;
  select pf.faculty_id,pf.department_id into v_faculty,v_department
  from public.mclass_programme_faculties pf
  where lower(trim(pf.programme_name))=lower(trim(coalesce(new.course_group,'')))
    and pf.is_active limit 1;
  if v_faculty is null then
    raise exception 'The student programme is not linked to an active faculty. Contact the Academic Registrar before submitting this request.';
  end if;
  select u.auth_id into v_student_auth from public.users u where u.reg_no=new.reg_no limit 1;
  if new.type in ('resit','retake') then
    v_stages:=array['hod','dean','academic_registrar'];
    v_roles:=array['hod','dean','academic_registrar'];
    v_labels:=array['Head of Department','Faculty Dean','Academic Registrar'];
  elsif new.type='intake_change' then
    v_stages:=array['admissions_officer','academic_registrar'];
    v_roles:=array['admissions_officer','academic_registrar'];
    v_labels:=array['Admissions Officer','Academic Registrar'];
  elsif new.type='session_change' then
    v_stages:=array['hod','dean','academic_registrar'];
    v_roles:=array['hod','dean','academic_registrar'];
    v_labels:=array['Head of Department','Faculty Dean','Academic Registrar'];
  else
    v_stages:=array['hod','faculty_registrar','librarian','academic_registrar'];
    v_roles:=array['hod','faculty_registrar','librarian','academic_registrar'];
    v_labels:=array['Head of Department','Faculty Registrar','Librarian','Academic Registrar'];
  end if;
  for v_i in 1..array_length(v_stages,1) loop
    if v_roles[v_i]='hod' then
      v_assignee:=public.mclass_request_stage_assignee(v_roles[v_i],v_faculty,v_department);
    else
      v_assignee:=public.mclass_request_stage_assignee(v_roles[v_i],v_faculty,null);
    end if;
    if v_assignee is null then
      if v_roles[v_i]='hod' then
        raise exception 'The programme must be mapped to a department with exactly one active HOD assigned before this request can be submitted.';
      end if;
      raise exception 'No unique active % is assigned for this request route. Contact the Main Admin to complete official assignments.',v_labels[v_i];
    end if;
    insert into public.request_stage_approvals
      (request_id,stage_key,role_key,sequence_no,faculty_id,department_id,assigned_auth_id,status)
    values(new.id,v_stages[v_i],v_roles[v_i],v_i,v_faculty,
       case when v_roles[v_i]='hod' then v_department else null end,
       v_assignee,case when v_i=1 then 'pending' else 'queued' end);
    if v_i=1 and v_student_auth is not null then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(new.id,v_student_auth,'Request submitted',
        'Your '||replace(new.type,'_',' ')||' request has entered the official approval process.');
    end if;
    if v_i=1 then
      insert into public.request_notifications(request_id,recipient_auth_id,title,message)
      values(new.id,v_assignee,'Request requires your review',
        'A '||replace(new.type,'_',' ')||' request is awaiting your action. Request reference: '||new.id::text);
    end if;
  end loop;
  return new;
end;
$function$;

revoke all on function public.mclass_route_additional_request() from public,anon,authenticated;
