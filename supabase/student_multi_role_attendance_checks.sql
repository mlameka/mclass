-- Make student-only attendance and exam checks work with explicit multi-role
-- assignments instead of relying on the user's single primary role.
DO $$
DECLARE r record; d text;
BEGIN
  FOR r IN
    SELECT p.oid
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f'
      AND p.proname IN ('end_online_lecture_session','record_online_lecture_ping',
        'start_online_lecture_session','my_exam_times','redeem_tuition_code')
  LOOP
    d := pg_get_functiondef(r.oid);
    d := replace(d, 'public.me_role()<>''student''', 'NOT public.mc_has_role(''student'')');
    d := replace(d, 'public.me_role() <> ''student''', 'NOT public.mc_has_role(''student'')');
    d := replace(d, 'public.me_role() is distinct from ''student''', 'NOT public.mc_has_role(''student'')');
    d := replace(d, 'public.me_role() = ''student''', 'public.mc_has_role(''student'')');
    EXECUTE d;
  END LOOP;
END $$;
