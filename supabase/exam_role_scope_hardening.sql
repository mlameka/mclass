-- Exam RLS: remove Main Admin operational access and close broad student access.
-- Lecturers may manage only exams assigned to one of their course groups.
-- Students may read only their own group's exams while fully paid and within the exam window.
DROP POLICY IF EXISTS exams_admin ON public.exams;
DROP POLICY IF EXISTS exams_lecturers ON public.exams;
DROP POLICY IF EXISTS exams_insert ON public.exams;
DROP POLICY IF EXISTS exams_update ON public.exams;
DROP POLICY IF EXISTS exams_students ON public.exams;

DROP POLICY IF EXISTS exams_manage ON public.exams;
CREATE POLICY exams_manage
ON public.exams
FOR ALL
TO authenticated
USING (
  public.mc_has_role('lecturer')
  AND course_group = ANY(public.me_groups())
)
WITH CHECK (
  public.mc_has_role('lecturer')
  AND course_group = ANY(public.me_groups())
);

DROP POLICY IF EXISTS exams_read ON public.exams;
CREATE POLICY exams_read
ON public.exams
FOR SELECT
TO authenticated
USING (
  (
    public.mc_has_role('lecturer')
    AND (course_group IS NULL OR course_group = ANY(public.me_groups()))
  )
  OR
  (
    public.mc_has_role('student')
    AND public.me_tuition() >= 100
    AND course_group = ANY(public.me_groups())
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at > now())
  )
);
