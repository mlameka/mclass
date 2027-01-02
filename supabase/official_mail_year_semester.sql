-- Add student year and semester to the private official-mail sender profile.
-- Group mail must target an exact course group + year + semester combination.
alter table public.mail_messages
  add column if not exists sender_year_of_study integer,
  add column if not exists sender_semester integer;

create or replace function public.mclass_mail_send(
 p_subject text,p_body text,p_recipient_user_ids uuid[],
 p_mail_type text default 'individual',p_reply_to uuid default null
) returns uuid
language plpgsql security definer
set search_path=public set row_security=off
as $$
declare
 v_sender public.users%rowtype;
 v_root public.mail_messages%rowtype;
 v_message_id uuid;
 v_thread_id uuid;
 v_recipients uuid[];
 v_is_student boolean;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into v_sender from public.users where auth_id=auth.uid() limit 1;
 if v_sender.id is null then raise exception 'Your MCLASS profile was not found'; end if;
 v_is_student:=lower(coalesce(v_sender.role,''))='student'
  or exists(select 1 from public.user_role_assignments ura where ura.user_id=v_sender.id and ura.role_key='student' and ura.is_active=true);
 if v_is_student and nullif(trim(coalesce(v_sender.reg_no,'')),'') is null then
  raise exception 'A registered student account with a registration number is required to send official mail';
 end if;
 if nullif(trim(coalesce(p_subject,'')),'') is null or nullif(trim(coalesce(p_body,'')),'') is null then
  raise exception 'Subject and message are required';
 end if;
 if p_reply_to is not null then
  select * into v_root from public.mail_messages where id=p_reply_to;
  if v_root.id is null then raise exception 'The message being replied to was not found'; end if;
  v_thread_id:=coalesce(v_root.thread_id,v_root.id);
  if not public.mclass_mail_can_read_message(v_root.id) then raise exception 'You are not a participant in this mail conversation'; end if;
  select array_agg(distinct x) into v_recipients from (
   select m.sender_user_id x from public.mail_messages m where m.id=v_thread_id
   union select r.recipient_user_id from public.mail_recipients r where r.message_id=v_thread_id
  ) participants where x is not null and x<>v_sender.id;
  if coalesce(array_length(v_recipients,1),0)=0 then raise exception 'No other conversation participant is available'; end if;
  p_mail_type:=coalesce(v_root.mail_type,'individual');
  p_subject:=case when lower(left(coalesce(p_subject,''),4))='re: ' then p_subject else 'Re: '||v_root.subject end;
 else
  if p_mail_type not in ('individual','group') then raise exception 'Choose individual or group mail'; end if;
  select array_agg(distinct x) into v_recipients from unnest(coalesce(p_recipient_user_ids,'{}'::uuid[])) x where x is not null and x<>v_sender.id;
  if coalesce(array_length(v_recipients,1),0)=0 then raise exception 'Select at least one recipient'; end if;
  if p_mail_type='individual' and array_length(v_recipients,1)<>1 then raise exception 'Individual mail must have exactly one recipient'; end if;
  if p_mail_type='group' then
   if v_is_student and not public.mclass_is_active_student_leader() then
    raise exception 'Only active elected Student Leaders may send group mail';
   end if;
   if (select count(*) from public.users u where u.id=any(v_recipients)) <> array_length(v_recipients,1) then
    raise exception 'One or more group recipients could not be verified';
   end if;
   if exists (
    select 1 from public.users u where u.id=any(v_recipients)
     and not (lower(coalesce(u.role,''))='student' or exists (
      select 1 from public.user_role_assignments ura
      where ura.user_id=u.id and ura.role_key='student' and ura.is_active=true
     ))
   ) then raise exception 'Group mail recipients must all be registered students'; end if;
   if exists (
    select 1 from public.users u where u.id=any(v_recipients)
     and (nullif(trim(coalesce(u.course_group,'')),'') is null or u.year_of_study is null or u.semester is null)
   ) then raise exception 'Every group recipient must have a course group, year of study and semester'; end if;
   if (select count(distinct lower(trim(u.course_group)) || '|' || u.year_of_study::text || '|' || u.semester::text)
       from public.users u where u.id=any(v_recipients)) <> 1 then
    raise exception 'Group mail recipients must belong to one exact course group, year and semester cohort';
   end if;
  end if;
  v_thread_id:=null;
 end if;
 insert into public.mail_messages(
  sender_user_id,sender_name,sender_role,subject,body,document_type,
  sender_reg_no,sender_year_of_study,sender_semester,mail_type,thread_id,reply_to
 ) values(
  v_sender.id,coalesce(v_sender.name,'MCLASS User'),coalesce(v_sender.role,'user'),
  trim(p_subject),trim(p_body),'email',
  case when v_is_student then v_sender.reg_no end,
  case when v_is_student then v_sender.year_of_study end,
  case when v_is_student then v_sender.semester end,
  coalesce(p_mail_type,'individual'),v_thread_id,p_reply_to
 ) returning id into v_message_id;
 if v_thread_id is null then update public.mail_messages set thread_id=v_message_id where id=v_message_id; end if;
 insert into public.mail_recipients(message_id,recipient_user_id,recipient_type)
 select v_message_id,x,'to' from unnest(v_recipients) x;
 return v_message_id;
end;
$$;
revoke all on function public.mclass_mail_send(text,text,uuid[],text,uuid) from public,anon;
grant execute on function public.mclass_mail_send(text,text,uuid[],text,uuid) to authenticated;

-- Active elected student leaders may initiate individual mail to students.
-- Ordinary students remain unable to browse or message other students.
create or replace function public.mclass_is_active_student_leader()
returns boolean
language sql stable security definer
set search_path=public
set row_security=off
as $$
 select exists(
  select 1 from public.users u
  join public.election_candidates c on c.candidate_user_id=u.id
  join public.election_winners w on w.winner_candidate_id=c.id
  where u.auth_id=auth.uid()
   and w.result_status='winner'
   and w.leader_active=true
 );
$$;
revoke all on function public.mclass_is_active_student_leader() from public,anon;
grant execute on function public.mclass_is_active_student_leader() to authenticated;
