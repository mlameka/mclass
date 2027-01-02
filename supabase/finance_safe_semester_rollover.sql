-- Safe legacy semester rollover.
-- Carries unpaid balances once, marks old charge rows as carried, and clears the old current invoice
-- so a later rollover cannot carry the same semester tuition again.
create or replace function public.reset_semester_tuition()
returns integer language plpgsql security definer set search_path=public as $$
declare n integer;
begin
 if auth.uid() is null or not public.mc_has_role('bursar') then raise exception 'Only the Bursar can perform the semester tuition rollover'; end if;
 if exists(select 1 from public.tuition_resets where reset_at>now()-interval '150 days') then raise exception 'A reset was already done in the last 150 days. Balances were already saved.'; end if;
 update public.finance_student_semester_charges set carried_forward_at=now() where carried_forward_at is null;
 update public.users set
  prev_balance=coalesce(prev_balance,0)+greatest(coalesce(tuition_amount,0)-coalesce(amount_paid,0),0),
  prev_unpaid_pct=case when coalesce(tuition_amount,0)=0 and coalesce(tuition_pct,0)<100
   then greatest(coalesce(prev_unpaid_pct,0),100-coalesce(tuition_pct,0)) else coalesce(prev_unpaid_pct,0) end,
  amount_paid=0,tuition_pct=0,fees_unlocked=false,tuition_amount=0
 where role='student';
 get diagnostics n=row_count;
 update public.tuition_codes set used=true where coalesce(used,false)=false;
 insert into public.tuition_resets(students,reset_by) values(n,public.me_reg());
 return n;
end $$;
revoke all on function public.reset_semester_tuition() from public,anon;
grant execute on function public.reset_semester_tuition() to authenticated;