-- Pearlbridge University MCLASS scheduler and legacy branding hardening
-- Keep the newer daily lecture generator as the single scheduled job.
-- Remove the obsolete duplicate scheduler by job name (safe to rerun).
DO $$
DECLARE r record; v_def text;
BEGIN
  FOR r IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'generate_daily_timetable_lectures',
        'mclass_create_daily_lectures',
        'mark_all_present_today',
        'mclass_write_attendance'
      )
  LOOP
    v_def := pg_get_functiondef(r.oid);
    v_def := replace(v_def, '''Gulu''', '''Pearlbridge University''');
    IF v_def <> pg_get_functiondef(r.oid) THEN
      EXECUTE v_def;
    END IF;
  END LOOP;
END
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT jobid
    FROM cron.job
    WHERE jobname = 'mclass-daily-lecture-generation'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
END
$$;

-- These are cron-maintenance or unused legacy RPCs, not end-user RPCs.
REVOKE EXECUTE ON FUNCTION public.generate_daily_timetable_lectures() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mclass_create_daily_lectures() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mc_finalize_due_elections() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mclass_write_attendance(text,text,uuid,text) FROM PUBLIC, anon, authenticated;
