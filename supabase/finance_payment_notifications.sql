-- MCLASS payment reconciliation and student notification
-- Payment recording RPC and trigger are installed separately via Supabase SQL.
create or replace function public.finance_notify_student_payment()
returns trigger
language plpgsql
security definer
set search_path=public
set row_security=off
as $$
declare v_auth_id uuid;
begin
 if new.status='confirmed'
    and (tg_op='INSERT' or old.status is distinct from 'confirmed') then
  select auth_id into v_auth_id from public.users where id=new.student_user_id;
  if v_auth_id is not null then
   insert into public.admissions_notifications(recipient_auth_id,application_id,title,message)
   values(v_auth_id,null,'Student payment confirmed',
    'Your payment of UGX '||to_char(new.gross_amount,'FM999G999G999G990D00')||
    ' has been recorded. Reference: '||new.payment_reference||
    '. Check your MCLASS fee statement for the updated balance.');
  end if;
 end if;
 return new;
end $$;
drop trigger if exists finance_student_payment_notification on public.finance_payment_transactions;
create trigger finance_student_payment_notification
after insert or update of status on public.finance_payment_transactions
for each row execute function public.finance_notify_student_payment();
revoke all on function public.finance_notify_student_payment() from public,anon,authenticated;
