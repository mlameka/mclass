-- MCLASS automatic daily lecture creation
-- Run this file once in Supabase SQL Editor.
-- Supabase pg_cron uses UTC by default; 21:00 UTC = 00:00 Africa/Kampala.
-- The function is idempotent: it will not create a second lecture for the same
-- module, group, date and start time. Existing lectures and Meet links are preserved.

create extension if not exists pg_cron;

-- Store the assigned lecturer on each generated lecture.
alter table public.lectures add column if not exists lecturer text;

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
  v_deleted integer := 0;
  v_now_local timestamp := now() at time zone 'Africa/Kampala';
begin
  -- Serialize concurrent runs (for example, the scheduled job and an admin
  -- opening MCLASS at the same time).
  perform pg_advisory_xact_lock(hashtext('mclass_create_daily_lectures'));

  -- Remove only lectures whose scheduled end has passed. Keep attendance
  -- records and lecture_log history so past attendance remains available.
  -- Remove live-session/check-in/QR records tied to the ended lectures first.
  delete from public.online_lecture_checkins c
  where c.lecture_id in (
    select l.id from public.lectures l
    where l.scheduled_date is not null
      and l.scheduled_end is not null
      and (l.scheduled_date + l.scheduled_end) < v_now_local
  );

  delete from public.online_lecture_sessions s
  where s.lecture_id in (
    select l.id from public.lectures l
    where l.scheduled_date is not null
      and l.scheduled_end is not null
      and (l.scheduled_date + l.scheduled_end) < v_now_local
  );

  delete from public.physical_attendance_codes p
  where p.lecture_id in (
    select l.id from public.lectures l
    where l.scheduled_date is not null
      and l.scheduled_end is not null
      and (l.scheduled_date + l.scheduled_end) < v_now_local
  );

  delete from public.lectures l
  where l.scheduled_date is not null
    and l.scheduled_end is not null
    and (l.scheduled_date + l.scheduled_end) < v_now_local;
  get diagnostics v_deleted = row_count;

  raise log 'MCLASS deleted % ended lecture(s) before creating the new daily schedule', v_deleted;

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
      (title, module, lecturer, meet_link, room, course_group, university,
       scheduled_date, scheduled_start, scheduled_end, duration_minutes)
    select
      'Scheduled Lecture',
      tr.module_name,
      (
        select nullif(trim(m.lecturer), '')
        from public.modules m
        where lower(trim(coalesce(nullif(m.name, ''), nullif(m.title, ''), nullif(m.code, '')))) =
              lower(trim(tr.module_name))
           or lower(trim(coalesce(m.name, ''))) = lower(trim(tr.module_name))
           or lower(trim(coalesce(m.title, ''))) = lower(trim(tr.module_name))
           or lower(trim(coalesce(m.code, ''))) = lower(trim(tr.module_name))
           or lower(trim(coalesce(m.code, '') || ' ' || coalesce(nullif(m.name, ''), nullif(m.title, ''), ''))) =
              lower(trim(tr.module_name))
        order by
          case when coalesce(trim(m.course_group), '') = coalesce(tr.course_group, '') then 0 else 1 end,
          m.created_at desc nulls last
        limit 1
      ),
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

-- Fill lecturer names on lectures already created before this column existed.
update public.lectures l
set lecturer = (
  select nullif(trim(m.lecturer), '')
  from public.modules m
  where lower(trim(coalesce(nullif(m.name, ''), nullif(m.title, ''), nullif(m.code, '')))) =
        lower(trim(l.module))
     or lower(trim(coalesce(m.name, ''))) = lower(trim(l.module))
     or lower(trim(coalesce(m.title, ''))) = lower(trim(l.module))
     or lower(trim(coalesce(m.code, ''))) = lower(trim(l.module))
     or lower(trim(coalesce(m.code, '') || ' ' || coalesce(nullif(m.name, ''), nullif(m.title, ''), ''))) =
        lower(trim(l.module))
  order by
    case when coalesce(trim(m.course_group), '') = coalesce(trim(l.course_group), '') then 0 else 1 end,
    m.created_at desc nulls last
  limit 1
)
where l.lecturer is null or trim(l.lecturer) = '';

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
