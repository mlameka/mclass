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
drop policy if exists mail_message_read on public.mail_messages;
create policy mail_message_read on public.mail_messages for select to authenticated
using (sender_user_id = (select id from public.users where auth_id=auth.uid() limit 1)
 or exists(select 1 from public.mail_recipients r join public.users u on u.id=r.recipient_user_id
   where r.message_id=mail_messages.id and u.auth_id=auth.uid()));
drop policy if exists mail_message_send on public.mail_messages;
create policy mail_message_send on public.mail_messages for insert to authenticated
with check (
 sender_user_id = (select id from public.users where auth_id=auth.uid() limit 1)
 and true
);
drop policy if exists mail_recipient_read on public.mail_recipients;
create policy mail_recipient_read on public.mail_recipients for select to authenticated
using (recipient_user_id = (select id from public.users where auth_id=auth.uid() limit 1)
 or exists(select 1 from public.mail_messages m join public.users u on u.id=m.sender_user_id
   where m.id=mail_recipients.message_id and u.auth_id=auth.uid()));
drop policy if exists mail_recipient_add on public.mail_recipients;
create policy mail_recipient_add on public.mail_recipients for insert to authenticated
with check (
 exists(select 1 from public.mail_messages m
   where m.id=mail_recipients.message_id
   and m.sender_user_id=(select id from public.users where auth_id=auth.uid() limit 1)
   and true)
);
drop policy if exists mail_recipient_mark_read on public.mail_recipients;
create policy mail_recipient_mark_read on public.mail_recipients for update to authenticated
using (recipient_user_id=(select id from public.users where auth_id=auth.uid() limit 1))
with check (recipient_user_id=(select id from public.users where auth_id=auth.uid() limit 1));

-- VC is supervisory: read access to core institutional records, without granting
-- write privileges on marks, tuition, user accounts, or academic records.
do $$
declare t text;
begin
 foreach t in array array['users','modules','module_files','timetable','lectures','attendance','student_marks','marks','coursework','coursework_answers','requests','banned','elections','election_candidates','election_votes','payment_claims','tuition_payments','blocks','programme_info','student_modules'] loop
  if to_regclass('public.'||t) is not null then
   execute format('drop policy if exists vc_supervisor_read on public.%I',t);
   execute format('create policy vc_supervisor_read on public.%I for select to authenticated using (public.mc_role() = ''vc'')',t);
  end if;
 end loop;
end $$;
