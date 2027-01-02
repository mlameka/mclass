-- Persistent audit history for student requests.
create table if not exists public.request_history (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  event_type text not null check (event_type in ('status_changed','fee_changed','charge_changed')),
  old_status text,
  new_status text,
  old_fee numeric,
  new_fee numeric,
  old_charged boolean,
  new_charged boolean,
  changed_at timestamptz not null default now(),
  changed_by uuid
);
create index if not exists request_history_request_time_idx
  on public.request_history(request_id,changed_at);
alter table public.request_history enable row level security;
drop policy if exists request_history_read_related on public.request_history;
create policy request_history_read_related on public.request_history
for select to authenticated
using (
  exists (
    select 1 from public.requests r
    where r.id=request_history.request_id
      and (
        r.reg_no=public.mc_reg()
        or public.mc_has_role('vc')
        or (public.mc_has_role('bursar') and r.status='approved')
        or public.mclass_can_read_routed_request(r.id)
        or exists (
          select 1 from public.request_stage_approvals a
          where a.request_id=r.id and a.assigned_auth_id=auth.uid()
        )
      )
  )
);
revoke all on public.request_history from anon,public;
grant select on public.request_history to authenticated;
create or replace function public.mclass_log_request_history()
returns trigger
language plpgsql security definer
set search_path=public set row_security=off as $$
begin
  if new.status is distinct from old.status then
    insert into public.request_history(request_id,event_type,old_status,new_status,changed_by)
    values(new.id,'status_changed',old.status,new.status,auth.uid());
  end if;
  if new.fee is distinct from old.fee then
    insert into public.request_history(request_id,event_type,old_fee,new_fee,changed_by)
    values(new.id,'fee_changed',old.fee,new.fee,auth.uid());
  end if;
  if new.charged is distinct from old.charged then
    insert into public.request_history(request_id,event_type,old_charged,new_charged,changed_by)
    values(new.id,'charge_changed',old.charged,new.charged,auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists mclass_request_history_log on public.requests;
create trigger mclass_request_history_log
after update of status,fee,charged on public.requests
for each row execute function public.mclass_log_request_history();
revoke all on function public.mclass_log_request_history() from public,anon,authenticated;


-- Record initial submission as well as subsequent status, fee and charge changes.
alter table public.request_history drop constraint if exists request_history_event_type_check;
alter table public.request_history add constraint request_history_event_type_check
check (event_type in ('submitted','status_changed','fee_changed','charge_changed'));
create or replace function public.mclass_log_request_history()
returns trigger
language plpgsql security definer
set search_path=public set row_security=off as $$
begin
  if tg_op='INSERT' then
    insert into public.request_history(request_id,event_type,new_status,new_fee,new_charged,changed_by)
    values(new.id,'submitted',new.status,new.fee,new.charged,auth.uid());
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into public.request_history(request_id,event_type,old_status,new_status,changed_by)
    values(new.id,'status_changed',old.status,new.status,auth.uid());
  end if;
  if new.fee is distinct from old.fee then
    insert into public.request_history(request_id,event_type,old_fee,new_fee,changed_by)
    values(new.id,'fee_changed',old.fee,new.fee,auth.uid());
  end if;
  if new.charged is distinct from old.charged then
    insert into public.request_history(request_id,event_type,old_charged,new_charged,changed_by)
    values(new.id,'charge_changed',old.charged,new.charged,auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists mclass_request_history_log on public.requests;
create trigger mclass_request_history_log
after insert or update of status,fee,charged on public.requests
for each row execute function public.mclass_log_request_history();
revoke all on function public.mclass_log_request_history() from public,anon,authenticated;
