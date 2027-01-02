-- Coursework submission is limited to authenticated student-role holders and the exact assigned cohort.
DROP POLICY IF EXISTS cwa_insert ON public.coursework_answers;
CREATE POLICY cwa_insert ON public.coursework_answers FOR INSERT TO authenticated
WITH CHECK (public.mc_has_role('student') AND reg_no = public.me_reg()
 AND EXISTS (SELECT 1 FROM public.coursework c
   WHERE c.id = coursework_answers.coursework_id
     AND c.course_group = coursework_answers.course_group
     AND c.course_group = ANY(public.me_groups())
     AND c.year_of_study = public.me_year_of_study()
     AND c.semester = public.me_semester()
     AND now() >= COALESCE(c.start_at,'-infinity'::timestamptz)
     AND now() <= c.deadline));
