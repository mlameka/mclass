-- GBE-DAY is a university-wide course group. Student access must also match year and semester.
-- Add cohort dimensions to every academic content table that previously lacked them.
ALTER TABLE public.lectures ADD COLUMN IF NOT EXISTS year_of_study integer;
ALTER TABLE public.lectures ADD COLUMN IF NOT EXISTS semester integer;
ALTER TABLE public.tutorials ADD COLUMN IF NOT EXISTS year_of_study integer;
ALTER TABLE public.tutorials ADD COLUMN IF NOT EXISTS semester integer;
ALTER TABLE public.module_files ADD COLUMN IF NOT EXISTS year_of_study integer;
ALTER TABLE public.module_files ADD COLUMN IF NOT EXISTS semester integer;
ALTER TABLE public.assignments ADD COLUMN IF NOT EXISTS year_of_study integer;
ALTER TABLE public.assignments ADD COLUMN IF NOT EXISTS semester integer;
ALTER TABLE public.coursework ADD COLUMN IF NOT EXISTS year_of_study integer;
ALTER TABLE public.coursework ADD COLUMN IF NOT EXISTS semester integer;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS year_of_study integer;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS semester integer;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['modules','lectures','tutorials','module_files','assignments','coursework','exams'] LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',t,t||'_year_of_study_check');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (year_of_study IS NULL OR year_of_study > 0)',t,t||'_year_of_study_check');
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',t,t||'_semester_check');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (semester IS NULL OR semester IN (1,2))',t,t||'_semester_check');
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.me_year_of_study()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT year_of_study FROM public.users WHERE auth_id = auth.uid() LIMIT 1 $$;
CREATE OR REPLACE FUNCTION public.me_semester()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT semester FROM public.users WHERE auth_id = auth.uid() LIMIT 1 $$;
REVOKE ALL ON FUNCTION public.me_year_of_study() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.me_semester() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.me_year_of_study() TO authenticated;
GRANT EXECUTE ON FUNCTION public.me_semester() TO authenticated;

DROP POLICY IF EXISTS modules_read ON public.modules;
CREATE POLICY modules_read ON public.modules FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester())
);
DROP POLICY IF EXISTS modules_manage ON public.modules;
CREATE POLICY modules_manage ON public.modules FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()));

DROP POLICY IF EXISTS module_files_read ON public.module_files;
CREATE POLICY module_files_read ON public.module_files FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester())
);
DROP POLICY IF EXISTS module_files_manage ON public.module_files;
CREATE POLICY module_files_manage ON public.module_files FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()));

DROP POLICY IF EXISTS timetable_read ON public.timetable;
CREATE POLICY timetable_read ON public.timetable FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester())
);
DROP POLICY IF EXISTS timetable_manage ON public.timetable;
CREATE POLICY timetable_manage ON public.timetable FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()));

DROP POLICY IF EXISTS lectures_read ON public.lectures;
CREATE POLICY lectures_read ON public.lectures FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester())
);
DROP POLICY IF EXISTS lectures_manage ON public.lectures;
CREATE POLICY lectures_manage ON public.lectures FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()));

DROP POLICY IF EXISTS tutorials_read ON public.tutorials;
CREATE POLICY tutorials_read ON public.tutorials FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester())
);
DROP POLICY IF EXISTS tutorials_manage ON public.tutorials;
CREATE POLICY tutorials_manage ON public.tutorials FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()));

DROP POLICY IF EXISTS assignments_read ON public.assignments;
CREATE POLICY assignments_read ON public.assignments FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester())
);
DROP POLICY IF EXISTS assignments_manage ON public.assignments;
CREATE POLICY assignments_manage ON public.assignments FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()));

DROP POLICY IF EXISTS cw_read ON public.coursework;
CREATE POLICY cw_read ON public.coursework FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester())
);
DROP POLICY IF EXISTS cw_staff ON public.coursework;
CREATE POLICY cw_staff ON public.coursework FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()));

DROP POLICY IF EXISTS exams_read ON public.exams;
CREATE POLICY exams_read ON public.exams FOR SELECT TO authenticated USING (
 (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_has_role('student') AND public.me_tuition() >= 100
 AND course_group = ANY(public.me_groups())
 AND year_of_study = public.me_year_of_study() AND semester = public.me_semester()
 AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()))
);
