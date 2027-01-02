-- Require a course group, year of study and semester on all new academic content writes.
-- Existing legacy rows with unknown cohort remain preserved but are not exposed to students.
DROP POLICY IF EXISTS modules_manage ON public.modules;
CREATE POLICY modules_manage ON public.modules FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));
DROP POLICY IF EXISTS modules_padmin ON public.modules;
CREATE POLICY modules_padmin ON public.modules FOR ALL TO authenticated
USING (public.mc_role() = 'padmin' AND course_group = public.mc_group())
WITH CHECK (public.mc_role() = 'padmin' AND course_group = public.mc_group()
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));

DROP POLICY IF EXISTS module_files_manage ON public.module_files;
CREATE POLICY module_files_manage ON public.module_files FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));
DROP POLICY IF EXISTS mfiles_padmin ON public.module_files;
CREATE POLICY mfiles_padmin ON public.module_files FOR ALL TO authenticated
USING (public.mc_role() = 'padmin' AND course_group = public.mc_group())
WITH CHECK (public.mc_role() = 'padmin' AND course_group = public.mc_group()
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));

DROP POLICY IF EXISTS timetable_manage ON public.timetable;
CREATE POLICY timetable_manage ON public.timetable FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));
DROP POLICY IF EXISTS tt_padmin ON public.timetable;
CREATE POLICY tt_padmin ON public.timetable FOR ALL TO authenticated
USING (public.mc_role() = 'padmin' AND course_group = public.mc_group())
WITH CHECK (public.mc_role() = 'padmin' AND course_group = public.mc_group()
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));

DROP POLICY IF EXISTS lectures_manage ON public.lectures;
CREATE POLICY lectures_manage ON public.lectures FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));

DROP POLICY IF EXISTS tutorials_manage ON public.tutorials;
CREATE POLICY tutorials_manage ON public.tutorials FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));

DROP POLICY IF EXISTS assignments_manage ON public.assignments;
CREATE POLICY assignments_manage ON public.assignments FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));

DROP POLICY IF EXISTS cw_staff ON public.coursework;
CREATE POLICY cw_staff ON public.coursework FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));

DROP POLICY IF EXISTS exams_manage ON public.exams;
CREATE POLICY exams_manage ON public.exams FOR ALL TO authenticated
USING (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
WITH CHECK (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups())
 AND year_of_study IS NOT NULL AND year_of_study > 0 AND semester IN (1,2));
