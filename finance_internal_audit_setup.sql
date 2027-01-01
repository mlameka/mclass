-- MCLASS Internal Audit upgrade
-- Run once in Supabase SQL Editor after finance_setup.sql.
-- Records changes to legacy student tuition fields and provides an audit findings register.

-- Allow the Internal Auditor to inspect student identity and fee fields only at query level.
-- Existing policies remain in place; this policy adds student-row visibility for audit review.
drop policy if exists finance_internal_auditor_read_students on public.users;
create policy finance_internal_auditor_read_students
on public.users for select to authenticated
using ((public.mc_has_role('internal_auditor') or public.mc_has_role('auditor')) and role = 'student');

create table if not exists public.finance_tuition_audit_log (
  id bigint generated always as identity primary key,
  student_user_id uuid not null references public.users(id) on delete restrict,
  reg_no text,
  actor_user_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  old_values jsonb not null,
  new_values jsonb not null
);
create index if not exists finance_tuition_audit_student_time_idx
  on public.finance_tuition_audit_log(student_user_id, occurred_at desc);
create index if not exists finance_tuition_audit_time_idx
  on public.finance_tuition_audit_log(occurred_at desc);

create or replace function public.finance_capture_tuition_changes()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  old_fin jsonb;
  new_fin jsonb;
begin
  old_fin := jsonb_build_object(
    'tuition_amount', to_jsonb(old)->'tuition_amount',
    'amount_paid', to_jsonb(old)->'amount_paid',
    'prev_balance', to_jsonb(old)->'prev_balance',
    'prev_unpaid_pct', to_jsonb(old)->'prev_unpaid_pct',
    'fees_unlocked', to_jsonb(old)->'fees_unlocked'
  );
  new_fin := jsonb_build_object(
    'tuition_amount', to_jsonb(new)->'tuition_amount',
    'amount_paid', to_jsonb(new)->'amount_paid',
    'prev_balance', to_jsonb(new)->'prev_balance',
    'prev_unpaid_pct', to_jsonb(new)->'prev_unpaid_pct',
    'fees_unlocked', to_jsonb(new)->'fees_unlocked'
  );
  if old_fin is distinct from new_fin then
    insert into public.finance_tuition_audit_log
      (student_user_id, reg_no, actor_user_id, old_values, new_values)
    values (new.id, new.reg_no, auth.uid(), old_fin, new_fin);
    insert into public.finance_audit_events
      (entity_type, entity_id, action, actor_user_id, notes, details)
    values (
      'student_tuition', new.id, 'tuition_record_changed', auth.uid(),
      'Student tuition fields changed',
      jsonb_build_object('reg_no',new.reg_no,'before',old_fin,'after',new_fin)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists finance_capture_tuition_changes_trigger on public.users;
create trigger finance_capture_tuition_changes_trigger
after update on public.users
for each row execute function public.finance_capture_tuition_changes();

alter table public.finance_tuition_audit_log enable row level security;
drop policy if exists finance_tuition_audit_read on public.finance_tuition_audit_log;
create policy finance_tuition_audit_read on public.finance_tuition_audit_log
for select to authenticated
using (public.mc_has_role('internal_auditor') or public.mc_has_role('auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
grant select on public.finance_tuition_audit_log to authenticated;

create table if not exists public.finance_audit_findings (
  id uuid primary key default gen_random_uuid(),
  student_user_id uuid references public.users(id) on delete set null,
  reg_no text,
  title text not null,
  finding text not null,
  recommendation text,
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','under_review','resolved')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolution_notes text
);
create index if not exists finance_audit_findings_status_idx
  on public.finance_audit_findings(status, created_at desc);

alter table public.finance_audit_findings enable row level security;
drop policy if exists finance_audit_findings_read on public.finance_audit_findings;
create policy finance_audit_findings_read on public.finance_audit_findings
for select to authenticated
using (public.mc_has_role('internal_auditor') or public.mc_has_role('auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));

create or replace function public.finance_create_audit_finding(
  p_student_user_id uuid,
  p_reg_no text,
  p_title text,
  p_finding text,
  p_recommendation text,
  p_severity text
) returns uuid
language plpgsql security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not (public.mc_has_role('internal_auditor') or public.mc_has_role('auditor')) then
    raise exception 'Only the Internal Auditor can record audit findings';
  end if;
  if nullif(trim(p_title),'') is null or nullif(trim(p_finding),'') is null then
    raise exception 'Finding title and details are required';
  end if;
  if p_severity not in ('low','medium','high','critical') then
    raise exception 'Invalid finding severity';
  end if;
  insert into public.finance_audit_findings
    (student_user_id,reg_no,title,finding,recommendation,severity,created_by)
  values
    (p_student_user_id,nullif(trim(p_reg_no),''),trim(p_title),trim(p_finding),
     nullif(trim(p_recommendation),''),p_severity,auth.uid())
  returning id into v_id;
  insert into public.finance_audit_events
    (entity_type,entity_id,action,actor_user_id,notes,details)
  values ('audit_finding',v_id,'finding_recorded',auth.uid(),trim(p_title),
          jsonb_build_object('reg_no',p_reg_no,'severity',p_severity));
  return v_id;
end;
$$;

create or replace function public.finance_update_audit_finding(
  p_finding_id uuid,
  p_status text,
  p_resolution_notes text default null
) returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not (public.mc_has_role('internal_auditor') or public.mc_has_role('auditor')) then
    raise exception 'Only the Internal Auditor can update audit findings';
  end if;
  if p_status not in ('open','under_review','resolved') then
    raise exception 'Invalid finding status';
  end if;
  update public.finance_audit_findings
  set status=p_status, resolution_notes=nullif(trim(p_resolution_notes),''),
      updated_at=now()
  where id=p_finding_id;
  if not found then raise exception 'Audit finding not found'; end if;
  insert into public.finance_audit_events
    (entity_type,entity_id,action,actor_user_id,notes,details)
  values ('audit_finding',p_finding_id,'finding_status_changed',auth.uid(),
          coalesce(nullif(trim(p_resolution_notes),''),'Status changed'),
          jsonb_build_object('status',p_status));
end;
$$;

grant execute on function public.finance_create_audit_finding(uuid,text,text,text,text,text) to authenticated;
grant execute on function public.finance_update_audit_finding(uuid,text,text) to authenticated;
revoke all on function public.finance_capture_tuition_changes() from public;
