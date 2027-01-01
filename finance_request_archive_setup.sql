-- MCLASS finance request auto-archive migration
-- Run once in Supabase SQL Editor after finance_setup.sql.
-- Closed requests leave active approval queues but remain in the request table and audit trail.

alter table public.finance_bank_change_requests
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id) on delete set null;

create index if not exists finance_bank_change_active_idx
  on public.finance_bank_change_requests(status, requested_at desc)
  where archived_at is null;

create or replace function public.finance_auto_archive_closed_bank_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status
     and new.status in ('auditor_rejected','vc_rejected','chancellor_rejected','implemented') then
    update public.finance_bank_change_requests
       set archived_at = coalesce(archived_at, now()),
           archived_by = case when new.status = 'implemented' then new.implemented_by else coalesce(new.auditor_reviewed_by,new.vc_decided_by,new.chancellor_decided_by) end
     where id = new.id and archived_at is null;

    insert into public.finance_audit_events(entity_type,entity_id,action,actor_user_id,notes,details)
    values ('bank_change_request',new.id,'automatically_archived',
      coalesce(new.auditor_reviewed_by,new.vc_decided_by,new.chancellor_decided_by,new.implemented_by),
      'Request automatically removed from active approval queues; original request and decisions retained.',
      jsonb_build_object('final_status',new.status));
  end if;
  return new;
end;
$$;

drop trigger if exists finance_auto_archive_bank_request on public.finance_bank_change_requests;
create trigger finance_auto_archive_bank_request
after update of status on public.finance_bank_change_requests
for each row execute function public.finance_auto_archive_closed_bank_request();

-- Allows Main Admin to close a completed fictional test request that cannot be
-- implemented because its details are intentionally non-operational.
create or replace function public.finance_archive_test_bank_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_req public.finance_bank_change_requests%rowtype;
begin
  if auth.uid() is null or public.mc_role() <> 'admin' then
    raise exception 'Only the Main Administrator can close a test request';
  end if;

  select * into v_req
    from public.finance_bank_change_requests
   where id = p_request_id
   for update;

  if not found then raise exception 'Request not found'; end if;
  if v_req.status <> 'approved' then raise exception 'Only a fully approved test request can be closed here'; end if;
  if not (
    upper(coalesce(v_req.bank_name,'')) like '%TEST%'
    or upper(coalesce(v_req.account_name,'')) like '%NOT REAL%'
    or upper(coalesce(v_req.account_number,'')) like 'TEST%'
    or upper(coalesce(v_req.branch,'')) like '%NON-OPERATING%'
  ) then
    raise exception 'This action is only for clearly fictional test requests';
  end if;

  update public.finance_bank_change_requests
     set archived_at = coalesce(archived_at,now()), archived_by = auth.uid()
   where id = p_request_id;

  perform public.finance_add_audit_event(
    'bank_change_request',p_request_id,'test_request_archived',
    'Main Administrator closed a fully approved fictional test request. No bank account was activated.',
    jsonb_build_object('status',v_req.status,'fictional',true)
  );
end;
$$;

revoke all on function public.finance_auto_archive_closed_bank_request() from public;
revoke all on function public.finance_archive_test_bank_request(uuid) from public;
grant execute on function public.finance_archive_test_bank_request(uuid) to authenticated;

-- Backfill previously rejected or implemented requests into the archive.
update public.finance_bank_change_requests
   set archived_at = coalesce(archived_at, now())
 where status in ('auditor_rejected','vc_rejected','chancellor_rejected','implemented')
   and archived_at is null;
