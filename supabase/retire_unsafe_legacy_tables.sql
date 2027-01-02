-- Retire unsafe legacy tables from the exposed application API.
-- Current MCLASS workflows use public.users, admissions tables, and the
-- finance ledger/RPCs; no current frontend query references these legacy
-- students, fees, or submissions tables.
DROP POLICY IF EXISTS "allow all" ON public.students;
DROP POLICY IF EXISTS "Allow all for app" ON public.fees;
DROP POLICY IF EXISTS "allow all" ON public.submissions;
REVOKE ALL PRIVILEGES ON TABLE public.students, public.fees, public.submissions FROM PUBLIC, anon, authenticated;
