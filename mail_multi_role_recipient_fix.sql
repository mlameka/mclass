-- MCLASS official Mail: respect active multi-role assignments when enforcing
-- student/staff recipient rules. Run after officials_management_setup.sql and
-- vc_mail_setup.sql. This changes only recipient validation, not mail access.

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
 sender_is_staff boolean := false;
 recipient_is_staff boolean := false;
 recipient_is_central boolean := false;
begin
 select u.* into sender
 from public.mail_messages m
 join public.users u on u.id=m.sender_user_id
 where m.id=new.message_id;

 select * into recipient from public.users where id=new.recipient_user_id;

 if sender.id is null or recipient.id is null then
   raise exception 'Mail sender or recipient account was not found';
 end if;

 -- An active official assignment takes precedence over the legacy primary
 -- users.role value. This prevents a staff member with student as their
 -- primary role from being treated as an ordinary student in Mail.
 select exists(
   select 1 from public.user_role_assignments a
   where a.user_id=sender.id and a.status='active'
     and a.role_key not in ('student')
 ) into sender_is_staff;

 select exists(
   select 1 from public.user_role_assignments a
   where a.user_id=recipient.id and a.status='active'
     and a.role_key not in ('student')
 ) into recipient_is_staff;

 if lower(coalesce(sender.role,''))='student' and not sender_is_staff then
   select exists(
     select 1 from public.election_winners w
     join public.election_candidates c on c.id=w.winner_candidate_id
     where w.result_status='winner' and w.leader_active=true
       and c.candidate_user_id=sender.id
   ) into sender_is_elected_leader;

   select exists(
     select 1 from public.election_winners w
     join public.election_candidates c on c.id=w.winner_candidate_id
     where w.result_status='winner' and w.leader_active=true
       and c.candidate_user_id=recipient.id
   ) into recipient_is_elected_leader;

   if lower(coalesce(recipient.role,''))='student' and not recipient_is_staff then
     if not sender_is_elected_leader and not recipient_is_elected_leader then
       raise exception 'Students may message only officially elected student leaders';
     end if;
   else
     -- Central administration may be contacted institution-wide. Other
     -- assigned staff remain subject to the sender/recipient group match.
     recipient_is_central :=
       lower(coalesce(recipient.role,'')) in
         ('admin','vc','chancellor','dvc_academic','dvc_finance_admin',
          'academic_registrar','bursar','internal_auditor')
       or exists(
         select 1 from public.user_role_assignments a
         where a.user_id=recipient.id and a.status='active'
           and a.role_key not in ('student')
           and a.faculty_id is null and a.department_id is null
       );

     if not recipient_is_central and not exists (
       select 1
       from unnest(string_to_array(coalesce(sender.course_group,''),',')) sg
       join unnest(string_to_array(coalesce(recipient.course_group,''),',')) rg
         on lower(trim(sg))=lower(trim(rg))
       where trim(sg)<>''
     ) then
       raise exception 'Students may contact central administration or staff assigned to their group';
     end if;
   end if;
 end if;

 return new;
end;
$$;
