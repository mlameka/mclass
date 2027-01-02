-- Enforce cohort membership at submission time, not only when content is listed.
DROP POLICY IF EXISTS assignment_answers_submit ON public.assignment_answers;
CREATE POLICY assignment_answers_submit ON public.assignment_answers FOR INSERT TO authenticated
WITH CHECK (
 public.mc_has_role('student') AND reg_no = public.me_reg()
 AND EXISTS (SELECT 1 FROM public.assignments a
   WHERE a.id = assignment_answers.assignment_id
     AND a.course_group = assignment_answers.course_group
     AND a.course_group = ANY(public.me_groups())
     AND a.year_of_study = public.me_year_of_study()
     AND a.semester = public.me_semester())
);
DROP POLICY IF EXISTS assignment_answers_read ON public.assignment_answers;
CREATE POLICY assignment_answers_read ON public.assignment_answers FOR SELECT TO authenticated
USING ((public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_role() = 'padmin' AND course_group = public.mc_group()));
DROP POLICY IF EXISTS assignment_answers_delete ON public.assignment_answers;
CREATE POLICY assignment_answers_delete ON public.assignment_answers FOR DELETE TO authenticated
USING ((public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_role() = 'padmin' AND course_group = public.mc_group()));

DROP POLICY IF EXISTS cwa_insert ON public.coursework_answers;
CREATE POLICY cwa_insert ON public.coursework_answers FOR INSERT TO authenticated
WITH CHECK (reg_no = public.me_reg()
 AND EXISTS (SELECT 1 FROM public.coursework c
   WHERE c.id = coursework_answers.coursework_id
     AND c.course_group = coursework_answers.course_group
     AND c.course_group = ANY(public.me_groups())
     AND c.year_of_study = public.me_year_of_study()
     AND c.semester = public.me_semester()
     AND now() >= COALESCE(c.start_at,'-infinity'::timestamptz)
     AND now() <= c.deadline));
DROP POLICY IF EXISTS cwa_read ON public.coursework_answers;
CREATE POLICY cwa_read ON public.coursework_answers FOR SELECT TO authenticated
USING (reg_no = public.me_reg()
 OR (public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_role() = 'padmin' AND course_group = public.mc_group()));
DROP POLICY IF EXISTS cwa_delete ON public.coursework_answers;
CREATE POLICY cwa_delete ON public.coursework_answers FOR DELETE TO authenticated
USING ((public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_role() = 'padmin' AND course_group = public.mc_group()));

DROP POLICY IF EXISTS exam_answers_submit ON public.exam_answers;
CREATE POLICY exam_answers_submit ON public.exam_answers FOR INSERT TO authenticated
WITH CHECK (public.mc_has_role('student') AND reg_no = public.me_reg()
 AND EXISTS (SELECT 1 FROM public.exams e
   WHERE e.id::text = exam_answers.exam_id
     AND e.course_group = exam_answers.course_group
     AND e.course_group = ANY(public.me_groups())
     AND e.year_of_study = public.me_year_of_study()
     AND e.semester = public.me_semester()
     AND (e.starts_at IS NULL OR e.starts_at <= now())
     AND (e.ends_at IS NULL OR now() <= e.ends_at)));
DROP POLICY IF EXISTS exam_answers_read ON public.exam_answers;
CREATE POLICY exam_answers_read ON public.exam_answers FOR SELECT TO authenticated
USING ((public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_role() = 'padmin' AND course_group = public.mc_group()));
DROP POLICY IF EXISTS exam_answers_delete ON public.exam_answers;
CREATE POLICY exam_answers_delete ON public.exam_answers FOR DELETE TO authenticated
USING ((public.mc_has_role('lecturer') AND course_group = ANY(public.me_groups()))
 OR (public.mc_role() = 'padmin' AND course_group = public.mc_group()));

DROP POLICY IF EXISTS sm_insert ON public.student_modules;
CREATE POLICY sm_insert ON public.student_modules FOR INSERT TO authenticated
WITH CHECK (public.mc_has_role('student') AND reg_no = public.me_reg()
 AND EXISTS (SELECT 1 FROM public.modules m
   WHERE m.id::text = student_modules.module_id
     AND m.course_group = ANY(public.me_groups())
     AND m.year_of_study = public.me_year_of_study()
     AND m.semester = public.me_semester()));
DROP POLICY IF EXISTS sm_read ON public.student_modules;
CREATE POLICY sm_read ON public.student_modules FOR SELECT TO authenticated
USING (reg_no = public.me_reg()
 OR (public.mc_has_role('lecturer') AND EXISTS (
   SELECT 1 FROM public.users u WHERE u.reg_no = student_modules.reg_no
    AND u.course_group = ANY(public.me_groups())))
 OR (public.mc_role() = 'padmin' AND EXISTS (
   SELECT 1 FROM public.users u WHERE u.reg_no = student_modules.reg_no
    AND u.course_group = public.mc_group())));
