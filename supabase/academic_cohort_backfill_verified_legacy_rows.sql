-- Backfill legacy academic rows only where their module relationship identifies one exact cohort.
UPDATE public.module_files f
SET course_group=m.course_group, year_of_study=m.year_of_study, semester=m.semester
FROM public.modules m
WHERE f.module_id=m.id
  AND m.course_group IS NOT NULL AND m.year_of_study IS NOT NULL AND m.semester IS NOT NULL
  AND (f.course_group IS NULL OR f.year_of_study IS NULL OR f.semester IS NULL);

UPDATE public.tutorials t
SET year_of_study=m.year_of_study, semester=m.semester
FROM public.modules m
WHERE lower(trim(m.name))=lower(trim(t.module))
  AND m.course_group=t.course_group
  AND m.year_of_study IS NOT NULL AND m.semester IS NOT NULL
  AND (SELECT count(*) FROM public.modules mx
       WHERE lower(trim(mx.name))=lower(trim(t.module))
         AND mx.course_group=t.course_group
         AND mx.year_of_study IS NOT NULL AND mx.semester IS NOT NULL)=1
  AND (t.year_of_study IS NULL OR t.semester IS NULL);
