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
-- Append-only audit trail for every request submission and status/fee change.
-- This records actions without granting Main Admin or Bursar academic approval powers.
create table if not exists public.request_history(
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete restrict,
  event_type text not null check (event_type in ('submitted','status_changed','fee_changed','charge_changed','updated')),
  old_status text,
  new_status text,
  old_fee numeric,
  new_fee numeric,
  old_charged boolean,
  new_charged boolean,
  actor_auth_id uuid,
  changed_at timestamptz not null default now()
);
create index if not exists request_history_request_idx
  on public.request_history(request_id, changed_at desc);

create or replace function public.mc_log_request_change()
returns trigger
language plpgsql
security definer
set search_path=public
as $
declare
  v_event text;
begin
  if tg_op = 'INSERT' then
    insert into public.request_history
      (request_id,event_type,new_status,new_fee,new_charged,actor_auth_id)
    values
      (new.id,'submitted',new.status,new.fee,new.charged,auth.uid());
    return new;
  end if;

  if old.status is distinct from new.status then
    v_event := 'status_changed';
  elsif old.fee is distinct from new.fee then
    v_event := 'fee_changed';
  elsif old.charged is distinct from new.charged then
    v_event := 'charge_changed';
  else
    v_event := 'updated';
  end if;

  insert into public.request_history
    (request_id,event_type,old_status,new_status,old_fee,new_fee,
     old_charged,new_charged,actor_auth_id)
  values
    (new.id,v_event,old.status,new.status,old.fee,new.fee,
     old.charged,new.charged,auth.uid());
  return new;
end;
$;

drop trigger if exists requests_audit_change on public.requests;
create trigger requests_audit_change
  after insert or update on public.requests
  for each row execute function public.mc_log_request_change();

alter table public.request_history enable row level security;
drop policy if exists request_history_read_own on public.request_history;
create policy request_history_read_own
  on public.request_history for select to authenticated
  using (exists (
    select 1 from public.requests r
    where r.id = request_id and r.reg_no = mc_reg()
  ) or mc_has_role('admin'));

-- No direct insert/update/delete policy: history is written only by the trigger.

-- only the main admin can approve, reject or mark a fee as added
drop policy if exists rq_admin_update on public.requests;
create policy rq_admin_update on public.requests for update to authenticated using (mc_has_role('admin')) with check (mc_has_role('admin'));
drop policy if exists rq_admin_delete on public.requests;
create policy rq_admin_delete on public.requests for delete to authenticated using (mc_has_role('admin'));
