-- MCLASS Elections setup
-- Run once in Supabase > SQL Editor. Uses the existing public.users,
-- public.mc_role(), and public.mc_reg() helpers from the MCLASS setup.

create table if not exists public.elections (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  announcement text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists public.election_candidates (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete cascade,
  name text not null,
  candidate_user_id uuid references public.users(id) on delete set null,
  position text not null,
  biography text,
  manifesto text,
  photo_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.election_messages (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now()
);

-- Keep the voter identity private. One vote per registered MCLASS account
-- in each election, regardless of whether the account is a student or lecturer.
create table if not exists public.election_votes (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete cascade,
  candidate_id uuid not null references public.election_candidates(id) on delete cascade,
  voter_reg_no text not null,
  created_at timestamptz not null default now(),
  unique (election_id, voter_reg_no)
);

create index if not exists election_candidates_election_idx
  on public.election_candidates(election_id);
create index if not exists election_messages_election_idx
  on public.election_messages(election_id);
create index if not exists election_votes_election_idx
  on public.election_votes(election_id);

alter table public.elections enable row level security;
alter table public.election_candidates enable row level security;
alter table public.election_messages enable row level security;
alter table public.election_votes enable row level security;

-- Normalize Programme Admin role labels for election permissions.
create or replace function public.mc_is_election_manager() returns boolean
language sql stable security definer set search_path=public
as $$
  select public.mc_has_role('admin')
      or public.mc_has_role('padmin')
      or public.mc_has_role('programme_admin')
      or public.mc_has_role('program_admin')
$$;

-- Both Main Admin and Programme Admin can manage elections.
drop policy if exists elections_read on public.elections;
create policy elections_read on public.elections for select to authenticated
  using (public.mc_is_election_manager() or now() between starts_at and ends_at);
drop policy if exists elections_admin on public.elections;
create policy elections_admin on public.elections for all to authenticated
  using (public.mc_is_election_manager()) with check (public.mc_is_election_manager());

drop policy if exists candidates_read on public.election_candidates;
create policy candidates_read on public.election_candidates for select to authenticated
  using (public.mc_is_election_manager() or exists (
    select 1 from public.elections e
    where e.id = election_id and now() between e.starts_at and e.ends_at
  ));
drop policy if exists candidates_admin on public.election_candidates;
create policy candidates_admin on public.election_candidates for all to authenticated
  using (public.mc_is_election_manager()) with check (public.mc_is_election_manager());

drop policy if exists election_messages_read on public.election_messages;
create policy election_messages_read on public.election_messages for select to authenticated
  using (public.mc_is_election_manager() or exists (
    select 1 from public.elections e
    where e.id = election_id and now() between e.starts_at and e.ends_at
  ));
drop policy if exists election_messages_admin on public.election_messages;
create policy election_messages_admin on public.election_messages for all to authenticated
  using (public.mc_is_election_manager()) with check (public.mc_is_election_manager());

-- Only election managers can inspect raw ballots. Remove every older
-- policy so no permissive policy can reopen direct ballot writes.
do $
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'election_votes'
  loop
    execute format('drop policy %I on public.election_votes', p.policyname);
  end loop;
end $;
create policy election_votes_admin_read on public.election_votes for select to authenticated
  using (public.mc_is_election_manager());
-- No direct insert/update/delete policy: ballot writes go through
-- cast_election_vote() only.

create or replace function public.cast_election_vote(
  p_election_id uuid,
  p_candidate_id uuid
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reg_no text;
begin
  select reg_no into v_reg_no
  from public.users
  where auth_id = auth.uid()
  limit 1;

  if v_reg_no is null then
    raise exception 'Only registered MCLASS users can vote';
  end if;

  if not exists (
    select 1 from public.elections
    where id = p_election_id and now() between starts_at and ends_at
  ) then
    raise exception 'This election is not currently open';
  end if;

  if not exists (
    select 1 from public.election_candidates
    where id = p_candidate_id and election_id = p_election_id
  ) then
    raise exception 'The selected candidate does not belong to this election';
  end if;

  insert into public.election_votes(election_id, candidate_id, voter_reg_no)
  values (p_election_id, p_candidate_id, v_reg_no)
  on conflict (election_id, voter_reg_no) do nothing;

  if not found then
    return 'already_voted';
  end if;

  return 'vote_recorded';
end;
$$;

revoke all on function public.cast_election_vote(uuid, uuid) from public;
grant execute on function public.cast_election_vote(uuid, uuid) to authenticated;

-- Let each signed-in registered MCLASS account check its own ballot status.
-- This reveals only a yes/no answer, never the selected candidate.
create or replace function public.mc_election_has_voted(p_election_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.election_votes v
    join public.users u on u.reg_no = v.voter_reg_no
    where v.election_id = p_election_id
      and u.auth_id = auth.uid()
  );
$$;

revoke all on function public.mc_election_has_voted(uuid) from public;
grant execute on function public.mc_election_has_voted(uuid) to authenticated;

-- Optional live result publication. Managers can always view totals; voters
-- can view aggregate totals only when the manager enables this setting.
alter table public.elections
  add column if not exists results_public boolean not null default false;

create or replace function public.mc_election_tally(p_election_id uuid)
returns table(candidate_id uuid, vote_count bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (
    public.mc_is_election_manager()
    or exists (
      select 1 from public.elections e
      where e.id = p_election_id and e.results_public = true
    )
  ) then
    raise exception 'Election results have not been published';
  end if;

  return query
    select v.candidate_id, count(*)::bigint
    from public.election_votes v
    where v.election_id = p_election_id
    group by v.candidate_id;
end;
$$;

revoke all on function public.mc_election_tally(uuid) from public;
grant execute on function public.mc_election_tally(uuid) to authenticated;

-- Permanent winner records and automatic finalization when an election closes.
alter table public.election_candidates add column if not exists honorific text;
alter table public.election_candidates add column if not exists candidate_user_id uuid references public.users(id) on delete set null;
create table if not exists public.election_winners (
 election_id uuid primary key references public.elections(id) on delete cascade,
 winner_candidate_id uuid references public.election_candidates(id) on delete set null,
 honorific text, winner_name text, winner_position text, winner_photo_url text,
 vote_count bigint not null default 0,
 result_status text not null check (result_status in ('winner','tied','no_votes')),
 finalized_at timestamptz not null default now(),
 leader_active boolean not null default true
);
alter table public.election_winners add column if not exists leader_active boolean not null default true;
alter table public.election_winners enable row level security;
drop policy if exists election_winners_read on public.election_winners;
create policy election_winners_read on public.election_winners for select to authenticated using (true);
drop policy if exists election_winners_manager_update on public.election_winners;
create policy election_winners_manager_update on public.election_winners for update to authenticated
 using (public.mc_is_election_manager()) with check (public.mc_is_election_manager());

drop policy if exists elections_read on public.elections;
create policy elections_read on public.elections for select to authenticated using (
 public.mc_is_election_manager() or now() between starts_at and ends_at
 or exists (select 1 from public.election_winners w where w.election_id = id)
);
drop policy if exists candidates_read on public.election_candidates;
create policy candidates_read on public.election_candidates for select to authenticated using (
 public.mc_is_election_manager() or exists (
  select 1 from public.elections e where e.id = election_id
  and (now() between e.starts_at and e.ends_at
   or exists (select 1 from public.election_winners w where w.election_id = e.id))
 )
);

create or replace function public.mc_finalize_due_elections()
returns integer language plpgsql security definer set search_path=public
as $$
declare
 e record; v_max_votes bigint; v_top_count integer; v_candidate record;
 v_finalized integer := 0; v_candidate_count integer;
begin
 for e in
  select x.id from public.elections x
  where x.ends_at <= now()
   and not exists (select 1 from public.election_winners w where w.election_id=x.id)
  order by x.ends_at
 loop
  select count(*) into v_candidate_count from public.election_candidates c where c.election_id=e.id;
  if v_candidate_count=0 then
   insert into public.election_winners(election_id,result_status,vote_count,finalized_at)
   values(e.id,'no_votes',0,now()) on conflict(election_id) do nothing;
  else
   select max(t.vote_count) into v_max_votes from (
    select c.id,count(v.id)::bigint vote_count from public.election_candidates c
    left join public.election_votes v on v.candidate_id=c.id and v.election_id=e.id
    where c.election_id=e.id group by c.id
   ) t;
   select count(*) into v_top_count from (
    select c.id,count(v.id)::bigint vote_count from public.election_candidates c
    left join public.election_votes v on v.candidate_id=c.id and v.election_id=e.id
    where c.election_id=e.id group by c.id
   ) t where t.vote_count=v_max_votes;
   if coalesce(v_max_votes,0)=0 then
    insert into public.election_winners(election_id,result_status,vote_count,finalized_at)
    values(e.id,'no_votes',0,now()) on conflict(election_id) do nothing;
   elsif v_top_count>1 then
    insert into public.election_winners(election_id,result_status,vote_count,finalized_at)
    values(e.id,'tied',v_max_votes,now()) on conflict(election_id) do nothing;
   else
    select c.id,c.honorific,c.name,c.position,c.photo_url into v_candidate
    from public.election_candidates c
    left join public.election_votes v on v.candidate_id=c.id and v.election_id=e.id
    where c.election_id=e.id group by c.id
    having count(v.id)=v_max_votes limit 1;
    insert into public.election_winners
     (election_id,winner_candidate_id,honorific,winner_name,winner_position,winner_photo_url,vote_count,result_status,finalized_at)
    values(e.id,v_candidate.id,v_candidate.honorific,v_candidate.name,v_candidate.position,v_candidate.photo_url,v_max_votes,'winner',now())
    on conflict(election_id) do nothing;
   end if;
  end if;
  v_finalized:=v_finalized+1;
 end loop;
 return v_finalized;
end;
$$;
revoke all on function public.mc_finalize_due_elections() from public;
grant execute on function public.mc_finalize_due_elections() to service_role;

-- Database scheduler runs even when no one has MCLASS open.
create extension if not exists pg_cron;
do $$
declare old_job bigint;
begin
 select jobid into old_job from cron.job where jobname='mclass-finalize-elections' limit 1;
 if old_job is not null then perform cron.unschedule(old_job); end if;
 perform cron.schedule('mclass-finalize-elections','* * * * *','select public.mc_finalize_due_elections();');
end;
$$;
