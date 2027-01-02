-- MCLASS secure official mail: individual and group conversations.
-- Individual threads are readable only by their sender and selected recipient.
-- Group threads are readable only by the sender and explicitly addressed group members.
alter table public.mail_messages
  add column if not exists sender_reg_no text,
  add column if not exists mail_type text not null default 'individual',
  add column if not exists thread_id uuid,
  add column if not exists reply_to uuid references public.mail_messages(id) on delete set null;
alter table public.mail_messages drop constraint if exists mail_messages_mail_type_check;
alter table public.mail_messages add constraint mail_messages_mail_type_check check(mail_type in ('individual','group'));
create index if not exists mail_messages_thread_idx on public.mail_messages(thread_id,created_at);
create index if not exists mail_recipients_message_idx on public.mail_recipients(message_id,recipient_user_id);

create or replace function public.mclass_mail_send(p_subject text,p_body text,p_recipient_user_ids uuid[],p_mail_type text default 'individual',p_reply_to uuid default null)
returns uuid language plpgsql security definer set search_path=public set row_security=off as $$
declare v_sender public.users%rowtype; v_root public.mail_messages%rowtype; v_message_id uuid; v_thread_id uuid; v_recipients uuid[]; v_is_student boolean;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into v_sender from public.users where auth_id=auth.uid() limit 1;
 if v_sender.id is null then raise exception 'Your MCLASS profile was not found'; end if;
 v_is_student:=lower(coalesce(v_sender.role,''))='student' or exists(select 1 from public.user_role_assignments ura where ura.user_id=v_sender.id and ura.role_key='student' and ura.is_active=true);
 if v_is_student and nullif(trim(coalesce(v_sender.reg_no,'')),'') is null then raise exception 'A registered student account with a registration number is required to send official mail'; end if;
 if nullif(trim(coalesce(p_subject,'')),'') is null or nullif(trim(coalesce(p_body,'')),'') is null then raise exception 'Subject and message are required'; end if;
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
  v_thread_id:=null;
 end if;
 insert into public.mail_messages(sender_user_id,sender_name,sender_role,subject,body,document_type,sender_reg_no,mail_type,thread_id,reply_to)
 values(v_sender.id,coalesce(v_sender.name,'MCLASS User'),coalesce(v_sender.role,'user'),trim(p_subject),trim(p_body),'email',case when v_is_student then v_sender.reg_no else null end,coalesce(p_mail_type,'individual'),v_thread_id,p_reply_to)
 returning id into v_message_id;
 if v_thread_id is null then update public.mail_messages set thread_id=v_message_id where id=v_message_id; end if;
 insert into public.mail_recipients(message_id,recipient_user_id,recipient_type) select v_message_id,x,'to' from unnest(v_recipients) x;
 return v_message_id;
end; $$;
revoke all on function public.mclass_mail_send(text,text,uuid[],text,uuid) from public,anon;
grant execute on function public.mclass_mail_send(text,text,uuid[],text,uuid) to authenticated;

create or replace function public.mclass_check_mail_recipient()
returns trigger language plpgsql security definer set search_path=public as $$
declare s public.users%rowtype; r public.users%rowtype; s_student boolean:=false; r_student boolean:=false; s_leader boolean:=false; r_leader boolean:=false;
begin
 select u.* into s from public.mail_messages m join public.users u on u.id=m.sender_user_id where m.id=new.message_id;
 select * into r from public.users where id=new.recipient_user_id;
 if s.id is null or r.id is null then raise exception 'Mail sender or recipient account was not found'; end if;
 s_student:=lower(coalesce(s.role,''))='student' or exists(select 1 from public.user_role_assignments a where a.user_id=s.id and a.role_key='student' and a.is_active=true);
 r_student:=lower(coalesce(r.role,''))='student' or exists(select 1 from public.user_role_assignments a where a.user_id=r.id and a.role_key='student' and a.is_active=true);
 select exists(select 1 from public.election_winners w join public.election_candidates c on c.id=w.winner_candidate_id where w.result_status='winner' and w.leader_active=true and c.candidate_user_id=s.id) into s_leader;
 select exists(select 1 from public.election_winners w join public.election_candidates c on c.id=w.winner_candidate_id where w.result_status='winner' and w.leader_active=true and c.candidate_user_id=r.id) into r_leader;
 if s_student then
  if r_student then
   if not s_leader and not r_leader then raise exception 'Students may message only officially elected student leaders'; end if;
  elsif lower(coalesce(r.role,'')) not in ('admin','vc','chancellor')
   and not exists(select 1 from unnest(string_to_array(coalesce(s.course_group,''),',')) sg join unnest(string_to_array(coalesce(r.course_group,''),',')) rg on lower(trim(sg))=lower(trim(rg)) where trim(sg)<>'') then
   raise exception 'Students may contact only central administration or staff assigned to their group';
  end if;
 end if;
 return new;
end; $$;

-- Frontend sends only through the authenticated, validating RPC.
revoke insert on public.mail_messages from authenticated;
revoke insert on public.mail_recipients from authenticated;
grant select on public.mail_messages to authenticated;
grant select,update on public.mail_recipients to authenticated;
