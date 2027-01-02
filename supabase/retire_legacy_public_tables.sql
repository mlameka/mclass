-- Retire unused legacy tables with permissive public access.
-- Both tables were confirmed empty and no current frontend references were found.
DROP POLICY IF EXISTS "Allow all" ON public.banned_students;
DROP POLICY IF EXISTS "Allow all for app" ON public.classes;
REVOKE ALL PRIVILEGES ON TABLE public.banned_students, public.classes
  FROM PUBLIC, anon, authenticated;
