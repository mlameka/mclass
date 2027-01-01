-- MCLASS Finance Foundation
-- Additive migration: preserves the existing Bursar workspace and legacy payment_claims.
-- Run after the existing MCLASS core SQL that defines public.users and public.mc_role().
-- This creates a controlled financial ledger and the agreed bank-account approval workflow.
-- It does NOT activate real MTN, Airtel or bank collections; provider contracts and server-side
-- integrations are required before real payments can be confirmed automatically.

create extension if not exists pgcrypto;

create table if not exists public.finance_payment_transactions (
  id uuid primary key default gen_random_uuid(),
  student_user_id uuid not null references public.users(id) on delete restrict,
  reg_no text not null,
  payment_reference text not null,
  provider text not null check (provider in ('bank','mtn','airtel','flutterwave','pawapay','pesapal','other')),
  provider_transaction_id text,
  gross_amount numeric(14,2) not null check (gross_amount > 0),
  provider_fee numeric(14,2) not null default 0 check (provider_fee >= 0),
  net_amount numeric(14,2) generated always as (gross_amount - provider_fee) stored,
  currency text not null default 'UGX' check (currency = 'UGX'),
  status text not null default 'pending' check (status in ('pending','confirmed','failed','reversed')),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint finance_transaction_fee_not_exceed_amount check (provider_fee <= gross_amount)
);

create unique index if not exists finance_payment_provider_txn_unique
  on public.finance_payment_transactions(provider, provider_transaction_id)
  where provider_transaction_id is not null;
create index if not exists finance_payment_student_created_idx
  on public.finance_payment_transactions(student_user_id, created_at desc);
create index if not exists finance_payment_reference_idx
  on public.finance_payment_transactions(payment_reference);

create table if not exists public.finance_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null,
  account_name text not null,
  account_number text not null,
  branch text,
  is_active boolean not null default false,
  activated_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists finance_one_active_bank_account
  on public.finance_bank_accounts(is_active) where is_active = true;

create table if not exists public.finance_bank_change_requests (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null,
  account_name text not null,
  account_number text not null,
  branch text,
  reason text not null,
  status text not null default 'submitted'
    check (status in ('submitted','auditor_rejected','auditor_approved','vc_rejected','vc_recommended','chancellor_rejected','approved','implemented')),
  requested_by uuid not null references auth.users(id) on delete restrict,
  requested_at timestamptz not null default now(),
  auditor_reviewed_by uuid references auth.users(id),
  auditor_reviewed_at timestamptz,
  auditor_notes text,
  vc_decided_by uuid references auth.users(id),
  vc_decided_at timestamptz,
  vc_notes text,
  chancellor_decided_by uuid references auth.users(id),
  chancellor_decided_at timestamptz,
  chancellor_notes text,
  implemented_by uuid references auth.users(id),
  implemented_at timestamptz,
  implemented_bank_account_id uuid references public.finance_bank_accounts(id)
);
create index if not exists finance_bank_change_status_idx
  on public.finance_bank_change_requests(status, requested_at desc);

create table if not exists public.finance_audit_events (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  notes text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists finance_audit_events_entity_idx
  on public.finance_audit_events(entity_type, entity_id, occurred_at desc);

create or replace function public.finance_current_user_id()
returns uuid
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select id from public.users where auth_id = auth.uid() limit 1
$$;

alter table public.finance_payment_transactions enable row level security;
alter table public.finance_bank_accounts enable row level security;
alter table public.finance_bank_change_requests enable row level security;
alter table public.finance_audit_events enable row level security;

drop policy if exists finance_transactions_read on public.finance_payment_transactions;
create policy finance_transactions_read on public.finance_payment_transactions
for select to authenticated using (
  student_user_id = public.finance_current_user_id()
  or (public.mc_has_role('vc') or public.mc_has_role('dvc_finance_admin') or public.mc_has_role('bursar') or public.mc_has_role('auditor') or public.mc_has_role('internal_auditor') or public.mc_has_role('chancellor'))
);

grant select on public.finance_payment_transactions, public.finance_bank_accounts, public.finance_bank_change_requests, public.finance_audit_events to authenticated;

-- Authenticated users cannot insert, edit or delete verified ledger entries.
-- The future payment-provider Edge Functions will write using the server-side service role.

drop policy if exists finance_bank_accounts_read on public.finance_bank_accounts;
create policy finance_bank_accounts_read on public.finance_bank_accounts
for select to authenticated using (
  is_active = true
  or (public.mc_has_role('vc') or public.mc_has_role('dvc_finance_admin') or public.mc_has_role('bursar') or public.mc_has_role('auditor') or public.mc_has_role('internal_auditor') or public.mc_has_role('chancellor'))
);

-- Bank account changes are made only by the approval RPC below.
drop policy if exists finance_bank_requests_read on public.finance_bank_change_requests;
create policy finance_bank_requests_read on public.finance_bank_change_requests
for select to authenticated using (
  (public.mc_has_role('vc') or public.mc_has_role('dvc_finance_admin') or public.mc_has_role('bursar') or public.mc_has_role('auditor') or public.mc_has_role('internal_auditor') or public.mc_has_role('chancellor'))
);

-- Audit evidence is read-only to authorised oversight roles. No client insert/update/delete policies.
drop policy if exists finance_audit_events_read on public.finance_audit_events;
create policy finance_audit_events_read on public.finance_audit_events
for select to authenticated using (
  (public.mc_has_role('vc') or public.mc_has_role('auditor') or public.mc_has_role('internal_auditor') or public.mc_has_role('chancellor'))
);

create or replace function public.finance_add_audit_event(
  p_entity_type text,
  p_entity_id uuid,
  p_action text,
  p_notes text default null,
  p_details jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.finance_audit_events(entity_type, entity_id, action, actor_user_id, notes, details)
  values (p_entity_type, p_entity_id, p_action, auth.uid(), p_notes, coalesce(p_details, '{}'::jsonb));
end;
$$;

create or replace function public.finance_log_transaction_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.finance_audit_events(entity_type, entity_id, action, actor_user_id, notes, details)
  values (
    'payment_transaction',
    coalesce(new.id, old.id),
    case when tg_op = 'INSERT' then 'transaction_recorded' else 'transaction_status_changed' end,
    auth.uid(),
    case when tg_op = 'INSERT' then 'Payment transaction recorded by trusted server process' else 'Payment transaction updated by trusted server process' end,
    jsonb_build_object(
      'status', case when tg_op = 'DELETE' then old.status else new.status end,
      'gross_amount', case when tg_op = 'DELETE' then old.gross_amount else new.gross_amount end,
      'provider', case when tg_op = 'DELETE' then old.provider else new.provider end
    )
  );
  return new;
end;
$$;

drop trigger if exists finance_payment_transaction_audit on public.finance_payment_transactions;
create trigger finance_payment_transaction_audit
after insert or update on public.finance_payment_transactions
for each row execute function public.finance_log_transaction_change();

create or replace function public.finance_submit_bank_change_request(
  p_bank_name text,
  p_account_name text,
  p_account_number text,
  p_branch text,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not public.mc_has_role('bursar') then
    raise exception 'Only the Bursar can submit a bank account change request';
  end if;
  if nullif(trim(p_bank_name),'') is null
     or nullif(trim(p_account_name),'') is null
     or nullif(trim(p_account_number),'') is null
     or nullif(trim(p_reason),'') is null then
    raise exception 'Bank, account name, account number and reason are required';
  end if;

  insert into public.finance_bank_change_requests(bank_name,account_name,account_number,branch,reason,requested_by)
  values (trim(p_bank_name),trim(p_account_name),trim(p_account_number),nullif(trim(p_branch),''),trim(p_reason),auth.uid())
  returning id into v_id;

  perform public.finance_add_audit_event('bank_change_request',v_id,'submitted','Bursar submitted a proposed university bank account change');
  return v_id;
end;
$$;

create or replace function public.finance_auditor_review_bank_change(
  p_request_id uuid,
  p_approved boolean,
  p_notes text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_status text;
begin
  if auth.uid() is null or not (public.mc_has_role('auditor') or public.mc_has_role('internal_auditor')) then
    raise exception 'Only the Internal Auditor can review this request';
  end if;
  if nullif(trim(p_notes),'') is null then raise exception 'Review notes are required'; end if;

  select status into v_status from public.finance_bank_change_requests where id=p_request_id for update;
  if not found or v_status <> 'submitted' then raise exception 'Request is not awaiting audit review'; end if;

  update public.finance_bank_change_requests
  set status=case when p_approved then 'auditor_approved' else 'auditor_rejected' end,
      auditor_reviewed_by=auth.uid(), auditor_reviewed_at=now(), auditor_notes=trim(p_notes)
  where id=p_request_id;
  perform public.finance_add_audit_event('bank_change_request',p_request_id,case when p_approved then 'auditor_approved' else 'auditor_rejected' end,trim(p_notes));
end;
$$;

create or replace function public.finance_vc_recommend_bank_change(
  p_request_id uuid,
  p_recommend boolean,
  p_notes text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_status text;
begin
  if auth.uid() is null or not public.mc_has_role('vc') then raise exception 'Only the Vice Chancellor can make this decision'; end if;
  if nullif(trim(p_notes),'') is null then raise exception 'Decision notes are required'; end if;

  select status into v_status from public.finance_bank_change_requests where id=p_request_id for update;
  if not found or v_status <> 'auditor_approved' then raise exception 'Request must pass Internal Audit review first'; end if;

  update public.finance_bank_change_requests
  set status=case when p_recommend then 'vc_recommended' else 'vc_rejected' end,
      vc_decided_by=auth.uid(), vc_decided_at=now(), vc_notes=trim(p_notes)
  where id=p_request_id;
  perform public.finance_add_audit_event('bank_change_request',p_request_id,case when p_recommend then 'vc_recommended' else 'vc_rejected' end,trim(p_notes));
end;
$$;

create or replace function public.finance_chancellor_decide_bank_change(
  p_request_id uuid,
  p_approve boolean,
  p_notes text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_status text;
begin
  if auth.uid() is null or not public.mc_has_role('chancellor') then raise exception 'Only the Chancellor can give final institutional approval'; end if;
  if nullif(trim(p_notes),'') is null then raise exception 'Decision notes are required'; end if;

  select status into v_status from public.finance_bank_change_requests where id=p_request_id for update;
  if not found or v_status <> 'vc_recommended' then raise exception 'Request must be recommended by the Vice Chancellor first'; end if;

  update public.finance_bank_change_requests
  set status=case when p_approve then 'approved' else 'chancellor_rejected' end,
      chancellor_decided_by=auth.uid(), chancellor_decided_at=now(), chancellor_notes=trim(p_notes)
  where id=p_request_id;
  perform public.finance_add_audit_event('bank_change_request',p_request_id,case when p_approve then 'chancellor_approved' else 'chancellor_rejected' end,trim(p_notes));
end;
$$;

create or replace function public.finance_implement_bank_change(p_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_req public.finance_bank_change_requests%rowtype; v_bank_id uuid;
begin
  if auth.uid() is null or not public.mc_has_role('bursar') then raise exception 'Only the Bursar can implement a Chancellor-approved bank account change'; end if;

  select * into v_req from public.finance_bank_change_requests where id=p_request_id for update;
  if not found or v_req.status <> 'approved' then raise exception 'Only a Chancellor-approved request can be implemented'; end if;

  update public.finance_bank_accounts set is_active=false where is_active=true;
  insert into public.finance_bank_accounts(bank_name,account_name,account_number,branch,is_active,activated_at,created_by)
  values (v_req.bank_name,v_req.account_name,v_req.account_number,v_req.branch,true,now(),auth.uid())
  returning id into v_bank_id;

  update public.finance_bank_change_requests
  set status='implemented', implemented_by=auth.uid(), implemented_at=now(), implemented_bank_account_id=v_bank_id
  where id=p_request_id;

  perform public.finance_add_audit_event('bank_change_request',p_request_id,'implemented','Bursar implemented the fully approved bank account change',jsonb_build_object('bank_account_id',v_bank_id));
  perform public.finance_add_audit_event('bank_account',v_bank_id,'activated','New university bank account activated through approved workflow',jsonb_build_object('bank_name',v_req.bank_name,'account_name',v_req.account_name));
  return v_bank_id;
end;
$$;

revoke all on function public.finance_add_audit_event(text,uuid,text,text,jsonb) from public;
revoke all on function public.finance_log_transaction_change() from public;
grant execute on function public.finance_submit_bank_change_request(text,text,text,text,text) to authenticated;
grant execute on function public.finance_auditor_review_bank_change(uuid,boolean,text) to authenticated;
grant execute on function public.finance_vc_recommend_bank_change(uuid,boolean,text) to authenticated;
grant execute on function public.finance_chancellor_decide_bank_change(uuid,boolean,text) to authenticated;
grant execute on function public.finance_implement_bank_change(uuid) to authenticated;

-- No payment gateway is activated by this migration. All transaction writes remain server-side only.
