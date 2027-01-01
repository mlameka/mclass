-- MCLASS VC account and subject-scoped official Mail
-- Run once in Supabase SQL Editor after the existing MCLASS packages.
create table if not exists public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid not null references public.users(id) on delete restrict,
  sender_name text not null,
  sender_role text not null,
  subject text not null,
  body text not null,
  document_type text not null default 'email' check (document_type in ('email','memorandum')),
  created_at timestamptz not null default now()
);
create table if not exists public.mail_recipients (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.mail_messages(id) on delete cascade,
  recipient_user_id uuid not null references public.users(id) on delete cascade,
  recipient_type text not null default 'to' check (recipient_type in ('to','cc','bcc')),
  read_at timestamptz,
  unique(message_id,recipient_user_id)
);
alter table public.mail_messages add column if not exists document_type text not null default 'email';
alter table public.mail_recipients add column if not exists recipient_type text not null default 'to';
create index if not exists mail_recipients_user_idx on public.mail_recipients(recipient_user_id, message_id);
create index if not exists mail_messages_sender_idx on public.mail_messages(sender_user_id, created_at desc);
alter table public.mail_messages enable row level security;
alter table public.mail_recipients enable row level security;
-- Avoid mutual RLS recursion between mail_messages and mail_recipients.
-- These SECURITY DEFINER helpers read the underlying tables with RLS bypassed,
-- then expose only the boolean needed by each policy.
create or replace function public.mclass_mail_can_read_message(p_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public
set row_security=off
as $$
  select exists (
    select 1
    from public.mail_messages m
    join public.users su on su.id=m.sender_user_id
    where m.id=p_message_id and su.auth_id=auth.uid()
  ) or exists (
    select 1
    from public.mail_recipients r
    join public.users ru on ru.id=r.recipient_user_id
    where r.message_id=p_message_id and ru.auth_id=auth.uid()
  );
$$;

create or replace function public.mclass_mail_can_read_recipient(p_message_id uuid,p_recipient_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public
set row_security=off
as $$
  select exists (
    select 1 from public.users u
    where u.id=p_recipient_user_id and u.auth_id=auth.uid()
  ) or exists (
    select 1
    from public.mail_messages m
    join public.users su on su.id=m.sender_user_id
    where m.id=p_message_id and su.auth_id=auth.uid()
  );
$$;

drop policy if exists mail_message_read on public.mail_messages;
create policy mail_message_read on public.mail_messages
for select to authenticated
using (public.mclass_mail_can_read_message(id));

drop policy if exists mail_message_send on public.mail_messages;
create policy mail_message_send on public.mail_messages
for insert to authenticated
with check (sender_user_id=(select id from public.users where auth_id=auth.uid() limit 1));

drop policy if exists mail_recipient_read on public.mail_recipients;
create policy mail_recipient_read on public.mail_recipients
for select to authenticated
using (public.mclass_mail_can_read_recipient(message_id,recipient_user_id));

drop policy if exists mail_recipient_add on public.mail_recipients;
create policy mail_recipient_add on public.mail_recipients
for insert to authenticated
with check (
 exists(select 1 from public.mail_messages m
   where m.id=mail_recipients.message_id
   and m.sender_user_id=(select id from public.users where auth_id=auth.uid() limit 1))
);
drop policy if exists mail_recipient_mark_read on public.mail_recipients;
create policy mail_recipient_mark_read on public.mail_recipients
for update to authenticated
using (recipient_user_id=(select id from public.users where auth_id=auth.uid() limit 1))
with check (recipient_user_id=(select id from public.users where auth_id=auth.uid() limit 1));

-- Enforce the student/staff recipient directory rules in the database too.
-- Students may message central administration and staff assigned to their group,
-- but may never message another student. Staff may message staff or student groups.
-- Enforce MCLASS mail rules using confirmed election winners.
-- All users may contact elected student leaders. Only elected leaders and staff
-- may send to student groups; elected leaders may address every registered student group.
create or replace function public.mclass_check_mail_recipient()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare
 sender public.users%rowtype;
 recipient public.users%rowtype;
 sender_is_elected_leader boolean := false;
 recipient_is_elected_leader boolean := false;
begin
 select u.* into sender
 from public.mail_messages m
 join public.users u on u.id=m.sender_user_id
 where m.id=new.message_id;

 select * into recipient from public.users where id=new.recipient_user_id;

 if sender.id is null or recipient.id is null then
   raise exception 'Mail sender or recipient account was not found';
 end if;

 if lower(coalesce(sender.role,''))='student' then
   select exists(
     select 1 from public.election_winners w
     join public.election_candidates c on c.id=w.winner_candidate_id
     where w.result_status='winner' and w.leader_active=true and c.candidate_user_id=sender.id
   ) into sender_is_elected_leader;

   select exists(
     select 1 from public.election_winners w
     join public.election_candidates c on c.id=w.winner_candidate_id
     where w.result_status='winner' and w.leader_active=true and c.candidate_user_id=recipient.id
   ) into recipient_is_elected_leader;

   if lower(coalesce(recipient.role,''))='student' then
     if not sender_is_elected_leader and not recipient_is_elected_leader then
       raise exception 'Students may message only officially elected student leaders';
     end if;
   elsif lower(coalesce(recipient.role,'')) not in ('admin','vc')
     and not exists (
       select 1 from unnest(string_to_array(coalesce(sender.course_group,''),',')) sg
       join unnest(string_to_array(coalesce(recipient.course_group,''),',')) rg
         on lower(trim(sg))=lower(trim(rg))
       where trim(sg)<>''
     ) then
     raise exception 'Students may contact only central administration or staff assigned to their group';
   end if;
 end if;

 return new;
end;
$$;

drop trigger if exists mclass_check_mail_recipient on public.mail_recipients;
create trigger mclass_check_mail_recipient
before insert on public.mail_recipients
for each row execute function public.mclass_check_mail_recipient();

-- VC and Chancellor are senior university officials: read access to core
-- institutional records without granting write privileges or requiring padmin approval.
do $
declare t text;
begin
 foreach t in array array['users','modules','module_files','timetable','lectures','attendance','student_marks','marks','coursework','coursework_answers','requests','banned','elections','election_candidates','election_votes','payment_claims','tuition_payments','blocks','programme_info','student_modules'] loop
  if to_regclass('public.'||t) is not null then
   execute format('drop policy if exists vc_supervisor_read on public.%I',t);
   execute format('drop policy if exists senior_official_read on public.%I',t);
   execute format('create policy senior_official_read on public.%I for select to authenticated using ((public.mc_has_role(''vc'') or public.mc_has_role(''chancellor'')))',t);
  end if;
 end loop;
end $;
