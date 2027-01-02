-- MCLASS admissions payment role-policy correction
-- Keep Bursar access compatible with explicit multi-role assignments.
-- Payment verification remains enforced by admissions_verify_payment().
alter policy admissions_payment_bursar
on public.admissions_fee_payments
to authenticated
using (public.mc_has_role('bursar'))
with check (public.mc_has_role('bursar'));
