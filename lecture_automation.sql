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

  with timetable_times as (
    select
      t.*,
      coalesce(
        t.start_time,
        case when position('-' in coalesce(t.time, '')) > 0
          then split_part(regexp_replace(t.time, '\\s+', '', 'g'), '-', 1)::time
        end
      ) as parsed_start,
      coalesce(
        t.end_time,
        case when position('-' in coalesce(t.time, '')) > 0
          then split_part(regexp_replace(t.time, '\\s+', '', 'g'), '-', 2)::time
        end
      ) as parsed_end
    from public.timetable t
  ),
  today_rows as (
    select distinct on (
      lower(coalesce(nullif(trim(t.module), ''), nullif(trim(t.subject), ''))),
      coalesce(trim(t.course_group), ''),
      t.parsed_start
    )
      coalesce(nullif(trim(t.module), ''), nullif(trim(t.subject), '')) as module_name,
      nullif(trim(t.course_group), '') as course_group,
      nullif(t.room, '') as room,
      t.parsed_start as start_at,
      t.parsed_end as end_at,
      coalesce(nullif(t.university, ''), 'Gulu') as university
    from timetable_times t
    where lower(trim(t.day)) = lower(trim(v_day))
      and t.parsed_start is not null
      and t.parsed_end is not null
      and t.parsed_end > t.parsed_start
      and coalesce(nullif(trim(t.module), ''), nullif(trim(t.subject), '')) is not null
    order by
      lower(coalesce(nullif(trim(t.module), ''), nullif(trim(t.subject), ''))),
      coalesce(trim(t.course_group), ''),
      t.parsed_start,
      t.id
  ),
  inserted as (
    insert into public.lectures
      (title, module, meet_link, room, course_group, university,
       scheduled_date, scheduled_start, scheduled_end, duration_minutes)
    select
      'Scheduled Lecture',
      tr.module_name,
      '',
      tr.room,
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
