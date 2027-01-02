-- Keep attendance operations with explicitly assigned lecturers only.
-- Main Admin status alone must not grant lecturer/attendance duties.
DO $$
DECLARE r record; d text;
BEGIN
  FOR r IN
    SELECT p.oid
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f'
      AND p.proname IN ('create_physical_attendance_code','verify_online_lecture_attendance')
  LOOP
    d := pg_get_functiondef(r.oid);
    d := replace(d, 'public.me_role() NOT IN (''admin'',''lecturer'')', 'NOT public.mc_has_role(''lecturer'')');
    d := replace(d, 'public.me_role()=''lecturer''', 'public.mc_has_role(''lecturer'')');
    EXECUTE d;
  END LOOP;

  FOR r IN
    SELECT p.oid
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f'
      AND p.proname IN ('mark_all_present_today','staff_attendance_stats')
  LOOP
    d := pg_get_functiondef(r.oid);
    d := replace(d, 'v_role  text := public.me_role();',
                    'v_role  text := CASE WHEN public.mc_has_role(''lecturer'') THEN ''lecturer'' ELSE NULL END;');
    d := replace(d, 'if v_role not in (''admin'', ''lecturer'') then',
                    'if v_role is distinct from ''lecturer'' then');
    d := replace(d,
      'and (v_role = ''admin'' or (u.course_group = any (public.me_groups()) and (l.course_group is null or l.course_group = any (public.me_groups()))))',
      'and (u.course_group = any (public.me_groups()) and (l.course_group is null or l.course_group = any (public.me_groups())))');
    d := replace(d, 'and (v_role = ''admin'' or u.course_group = any (public.me_groups()))',
                    'and u.course_group = any (public.me_groups())');
    EXECUTE d;
  END LOOP;
END $$;
