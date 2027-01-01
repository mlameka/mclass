-- MCLASS bank-change in-app notifications
-- Run once in Supabase SQL Editor after finance_setup.sql.

create table if not exists public.finance_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.users(id) on delete cascade,
  request_id uuid references public.finance_bank_change_requests(id) on delete cascade,
  title text not null,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists finance_notifications_recipient_idx
  on public.finance_notifications(recipient_user_id, created_at desc);

alter table public.finance_notifications enable row level security;

drop policy if exists finance_notifications_read_own on public.finance_notifications;
create policy finance_notifications_read_own
on public.finance_notifications for select to authenticated
using (recipient_user_id = public.finance_current_user_id());

drop policy if exists finance_notifications_mark_own on public.finance_notifications;
create policy finance_notifications_mark_own
on public.finance_notifications for update to authenticated
using (recipient_user_id = public.finance_current_user_id())
with check (recipient_user_id = public.finance_current_user_id());

grant select, update on public.finance_notifications to authenticated;

create or replace function public.finance_notify_bank_change_stage()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  target_role text;
  notification_title text;
  notification_message text;
  target_user_id uuid;
begin
  if tg_op = 'INSERT' then
    target_role := 'internal_auditor';
    notification_title := 'Bank account change requires audit review';
    notification_message := 'A Bursar has submitted a proposed bank account change. Please review it in Finance & Audit.';
  elsif new.status is distinct from old.status then
    if new.status = 'auditor_approved' then
      target_role := 'vc';
      notification_title := 'Bank change awaits your recommendation';
      notification_message := 'The Internal Auditor has approved the proposed bank account change. Please review and recommend or reject it.';
    elsif new.status = 'vc_recommended' then
      target_role := 'chancellor';
      notification_title := 'Bank change awaits final approval';
      notification_message := 'The Vice Chancellor has recommended the proposed bank account change. Please give final approval or reject it.';
    elsif new.status = 'approved' then
      target_role := 'bursar';
      notification_title := 'Bank change approved for implementation';
      notification_message := 'The Chancellor has given final approval. The Bursar can now implement the approved bank account change.';
    elsif new.status in ('auditor_rejected','vc_rejected','chancellor_rejected') then
      notification_title := 'Bank account change rejected';
      notification_message := 'The proposed bank account change was rejected at the ' ||
        case new.status
          when 'auditor_rejected' then 'Internal Auditor'
          when 'vc_rejected' then 'Vice Chancellor'
          else 'Chancellor'
        end || ' stage. Please review the decision and notes.';
      -- Only the Bursar receives implementation/rejection notices. Main Admin
      -- manages accounts and role assignments; it is not a finance operator.
      for target_user_id in
        select distinct u.id
        from public.users u
        where (
          (u.role = 'bursar' and not exists (
            select 1 from public.user_role_assignments a
            where a.user_id = u.id and a.role_key = 'bursar'
          ))
          or exists (
            select 1 from public.user_role_assignments a
            where a.user_id = u.id and a.role_key = 'bursar' and a.status = 'active'
          )
        )
      loop
        insert into public.finance_notifications(recipient_user_id,request_id,title,message)
        values (target_user_id,new.id,notification_title,notification_message);
      end loop;
      return new;
    else
      return new;
    end if;
  else
    return new;
  end if;

  for target_user_id in
    select distinct u.id
    from public.users u
    where (
      (u.role = target_role and not exists (
        select 1 from public.user_role_assignments a
        where a.user_id = u.id and a.role_key = target_role
      ))
      or exists (
        select 1 from public.user_role_assignments a
        where a.user_id = u.id and a.role_key = target_role and a.status = 'active'
      )
    )
  loop
    insert into public.finance_notifications(recipient_user_id,request_id,title,message)
    values (target_user_id,new.id,notification_title,notification_message);
  end loop;

  return new;
end;
$$;

drop trigger if exists finance_bank_change_notify on public.finance_bank_change_requests;
create trigger finance_bank_change_notify
after insert or update of status on public.finance_bank_change_requests
for each row execute function public.finance_notify_bank_change_stage();

revoke all on function public.finance_notify_bank_change_stage() from public;
