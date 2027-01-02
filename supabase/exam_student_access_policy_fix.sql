-- Exam access policy correction
-- Remove a permissive student SELECT policy that bypassed the tuition and
-- active exam-window checks already enforced by exams_read.
DROP POLICY IF EXISTS exams_students ON public.exams;
