-- MCLASS automatic daily lecture creation
-- Run this file once in Supabase SQL Editor.
-- Supabase pg_cron uses UTC by default; 21:00 UTC = 00:00 Africa/Kampala.
-- The function is idempotent: it will not create a second lecture for the same
-- module, group, date and start time. Existing lectures and Meet links are preserved.

create extension if not exists pg_cron;

create or replace function public.mclass_create_daily_lectures()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_date date := (now() at time zone 'Africa/Kampala')::date;
  v_day text := trim(to_char((now() at time zone 'Africa/Kampala')::date, 'Day'));
  v_created integer := 0;
begin
  -- Serialize concurrent runs (for example, the scheduled job and an admin
  -- opening MCLASS at the same time).
  perform pg_advisory_xact_lock(hashtext('mclass_create_daily_lectures'));

  with today_rows as (
    select distinct on (
      lower(trim(t.module)),
      coalesce(trim(t.course_group), ''),
      coalesce(nullif(t.start_time::text, ''), nullif(t.time::text, ''))
    )
      trim(t.module) as module_name,
      nullif(trim(t.course_group), '') as course_group,
      nullif(t.room, '') as room,
      coalesce(nullif(t.start_time::text, ''), nullif(t.time::text, ''))::time as start_at,
      nullif(t.end_time::text, '')::time as end_at,
      coalesce(nullif(t.university, ''), 'Gulu') as university
    from public.timetable t
    where lower(trim(t.day)) = lower(v_day)
      and coalesce(nullif(t.start_time::text, ''), nullif(t.time::text, '')) is not null
      and nullif(t.end_time::text, '') is not null
      and nullif(t.end_time::text, '')::time >
          coalesce(nullif(t.start_time::text, ''), nullif(t.time::text, ''))::time
    order by
      lower(trim(t.module)),
      coalesce(trim(t.course_group), ''),
      coalesce(nullif(t.start_time::text, ''), nullif(t.time::text, '')),
      t.id
  ),
  inserted as (
    insert into public.lectures
      (title, module, room, lecturer_name, course_group, university,
       scheduled_date, scheduled_start, scheduled_end, duration_minutes)
    select
      'Scheduled Lecture',
      tr.module_name,
      tr.room,
      (
        select m.lecturer
        from public.modules m
        where lower(trim(m.name)) = lower(tr.module_name)
          and (tr.course_group is null or m.course_group = tr.course_group or m.course_group is null)
        order by (m.course_group = tr.course_group) desc nulls last
        limit 1
      ),
      tr.course_group,
      tr.university,
      v_date,
      tr.start_at,
      tr.end_at,
      extract(epoch from (tr.end_at - tr.start_at))::integer / 60
    from today_rows tr
    where not exists (
      select 1
      from public.lectures l
      where l.scheduled_date = v_date
        and lower(trim(coalesce(l.module, ''))) = lower(tr.module_name)
        and coalesce(trim(l.course_group), '') = coalesce(tr.course_group, '')
        and l.scheduled_start = tr.start_at
    )
    returning id
  )
  select count(*) into v_created from inserted;

  raise log 'MCLASS created % lecture(s) for % (%)', v_created, v_date, v_day;
  return v_created;
end;
$$;

-- Replace the named job safely if this script is run again.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'mclass-create-daily-lectures'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'mclass-create-daily-lectures',
    '0 21 * * *',
    $job$select public.mclass_create_daily_lectures();$job$
  );
end;
$$;

-- Backfill today's timetable immediately when this setup is first applied.
select public.mclass_create_daily_lectures() as lectures_created_today;
