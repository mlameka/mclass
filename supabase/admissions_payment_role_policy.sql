-- MCLASS admissions payment role-policy correction
-- Keep Bursar access compatible with explicit multi-role assignments.
-- Payment verification remains enforced by admissions_verify_payment().
alter policy admissions_payment_bursar
on public.admissions_fee_payments
to authenticated
using (public.mc_has_role('bursar'))
with check (public.mc_has_role('bursar'));

-- These RPCs require a signed-in applicant or an explicitly assigned Bursar.
-- Remove the default PUBLIC grant so anonymous callers cannot execute them.
revoke execute on function public.admissions_submit_payment_claim(uuid,text,text,text,text) from public;
revoke execute on function public.admissions_verify_payment(uuid,boolean,text) from public;
revoke execute on function public.finance_set_student_semester_fees(text,text,integer,numeric,numeric,numeric) from public;
grant execute on function public.admissions_submit_payment_claim(uuid,text,text,text,text) to authenticated;
grant execute on function public.admissions_verify_payment(uuid,boolean,text) to authenticated;
grant execute on function public.finance_set_student_semester_fees(text,text,integer,numeric,numeric,numeric) to authenticated;

-- Ledger and fee-charge tables are read-only to signed-in users.
-- Mutations must go through trusted SECURITY DEFINER RPCs or service-role integrations.
revoke all privileges on table public.finance_payment_transactions from anon, authenticated;
revoke all privileges on table public.finance_student_semester_charges from anon, authenticated;
revoke all privileges on table public.finance_annual_functional_fee_charges from anon, authenticated;
grant select on table public.finance_payment_transactions to authenticated;
grant select on table public.finance_student_semester_charges to authenticated;
grant select on table public.finance_annual_functional_fee_charges to authenticated;
