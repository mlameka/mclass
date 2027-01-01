-- ===== MClass Package 3: Requests and Applications =====
-- Run this whole file once in Supabase > SQL Editor (after package2.sql). Safe to run twice.

-- Bursar-managed request fee schedule; the fee is added to the student's tuition balance after approval.
create table if not exists public.request_fees(
  type text primary key, label text, amount numeric not null default 0);
insert into public.request_fees(type,label,amount) values
 ('resit','RESIT',0),('retake','RETAKE',0),('programme_change','PROGRAMME CHANGE',0),('intake_change','INTAKE CHANGE',0),
 ('session_change','SESSION CHANGE',0),('exemption','EXEMPTION / CREDIT TRANSFER',200000),('graduation','GRADUATION CLEARANCE',0),('help','HELP & SUPPORT',0)
on conflict (type) do nothing;

-- one row per request
create table if not exists public.requests(
  id uuid primary key default gen_random_uuid(),
  reg_no text not null, name text, course_group text,
  type text not null check (type in ('resit','retake','programme_change','intake_change','session_change','exemption','graduation','help')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  details jsonb not null default '{}'::jsonb,
  reason text, reject_reason text, attachment text,
  fee numeric not null default 0, charged boolean not null default false, charged_at timestamptz,
  decided_by text, decided_at timestamptz,
  created_at timestamptz not null default now());
-- a student cannot have two pending requests of the same kind (per module for resits and retakes); help requests are unlimited
create unique index if not exists requests_one_pending on public.requests (reg_no, type, coalesce(details->>'module_code',''))
  where status = 'pending' and type <> 'help';

alter table public.request_fees enable row level security;
alter table public.requests enable row level security;

drop policy if exists rf_read on public.request_fees;
create policy rf_read on public.request_fees for select to authenticated using (true);
drop policy if exists rf_admin on public.request_fees;
drop policy if exists rf_bursar on public.request_fees;
create policy rf_bursar on public.request_fees for all to authenticated using (mc_has_role('bursar')) with check (mc_has_role('bursar'));

-- students see only their own requests; the main admin sees all
drop policy if exists rq_read on public.requests;
create policy rq_read on public.requests for select to authenticated using (reg_no = mc_reg() or mc_has_role('admin'));
-- only students can create requests, always pending and never with a fee
drop policy if exists rq_student_insert on public.requests;
create policy rq_student_insert on public.requests for insert to authenticated with check (
  mc_has_role('student') and reg_no = mc_reg() and status='pending' and fee=0 and charged=false and decided_by is null);
-- only the main admin can approve, reject or mark a fee as added
drop policy if exists rq_admin_update on public.requests;
create policy rq_admin_update on public.requests for update to authenticated using (mc_has_role('admin')) with check (mc_has_role('admin'));
drop policy if exists rq_admin_delete on public.requests;
create policy rq_admin_delete on public.requests for delete to authenticated using (mc_has_role('admin'));
