-- Election candidate identity and voter-safe profile information.
ALTER TABLE public.election_candidates
  ADD COLUMN IF NOT EXISTS candidate_year integer,
  ADD COLUMN IF NOT EXISTS programme_of_study text,
  ADD COLUMN IF NOT EXISTS candidate_block text,
  ADD COLUMN IF NOT EXISTS candidate_group text;

CREATE TABLE IF NOT EXISTS public.election_candidate_private (
  candidate_id uuid PRIMARY KEY REFERENCES public.election_candidates(id) ON DELETE CASCADE,
  candidate_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  registration_number text NOT NULL,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.election_candidate_private ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.election_candidate_private FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.election_candidate_private TO authenticated;
DROP POLICY IF EXISTS election_candidate_private_manager ON public.election_candidate_private;
CREATE POLICY election_candidate_private_manager ON public.election_candidate_private
  FOR ALL TO authenticated
  USING (public.mc_is_election_manager())
  WITH CHECK (public.mc_is_election_manager());

CREATE OR REPLACE FUNCTION public.mclass_register_election_candidate(
  p_election_id uuid,p_candidate_user_id uuid,p_honorific text,p_position text,p_photo_url text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE u public.users%ROWTYPE; v_block text; v_candidate_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.mc_is_election_manager() THEN
    RAISE EXCEPTION 'Only an authorized election manager can register candidates';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.elections WHERE id=p_election_id) THEN RAISE EXCEPTION 'Election not found'; END IF;
  SELECT * INTO u FROM public.users WHERE id=p_candidate_user_id LIMIT 1;
  IF NOT FOUND OR lower(coalesce(u.role,'')) <> 'student' THEN RAISE EXCEPTION 'Select a registered student account'; END IF;
  IF nullif(trim(u.reg_no),'') IS NULL OR nullif(trim(u.name),'') IS NULL THEN RAISE EXCEPTION 'Student account is missing a name or registration number'; END IF;
  IF EXISTS (SELECT 1 FROM public.election_candidates WHERE election_id=p_election_id AND candidate_user_id=p_candidate_user_id) THEN
    RAISE EXCEPTION 'This student is already registered as a candidate in this election';
  END IF;
  SELECT b.name INTO v_block FROM public.blocks b WHERE b.id=u.block_id LIMIT 1;
  INSERT INTO public.election_candidates
    (election_id,candidate_user_id,name,honorific,position,photo_url,candidate_year,programme_of_study,candidate_block,candidate_group)
  VALUES (p_election_id,p_candidate_user_id,u.name,nullif(trim(p_honorific),''),trim(p_position),p_photo_url,u.year_of_study,u.course,v_block,u.course_group)
  RETURNING id INTO v_candidate_id;
  INSERT INTO public.election_candidate_private(candidate_id,candidate_user_id,registration_number,recorded_by)
  VALUES(v_candidate_id,p_candidate_user_id,u.reg_no,auth.uid());
  RETURN v_candidate_id;
END; $$;

CREATE OR REPLACE FUNCTION public.mclass_link_election_candidate_account(p_candidate_id uuid,p_candidate_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE u public.users%ROWTYPE; v_block text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.mc_is_election_manager() THEN RAISE EXCEPTION 'Only an authorized election manager can link candidate accounts'; END IF;
  SELECT * INTO u FROM public.users WHERE id=p_candidate_user_id LIMIT 1;
  IF NOT FOUND OR lower(coalesce(u.role,'')) <> 'student' OR nullif(trim(u.reg_no),'') IS NULL THEN RAISE EXCEPTION 'Select a registered student account'; END IF;
  SELECT b.name INTO v_block FROM public.blocks b WHERE b.id=u.block_id LIMIT 1;
  UPDATE public.election_candidates SET candidate_user_id=p_candidate_user_id,name=u.name,candidate_year=u.year_of_study,
    programme_of_study=u.course,candidate_block=v_block,candidate_group=u.course_group WHERE id=p_candidate_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidate not found'; END IF;
  INSERT INTO public.election_candidate_private(candidate_id,candidate_user_id,registration_number,recorded_by)
  VALUES(p_candidate_id,p_candidate_user_id,u.reg_no,auth.uid())
  ON CONFLICT(candidate_id) DO UPDATE SET candidate_user_id=excluded.candidate_user_id,
    registration_number=excluded.registration_number,recorded_by=excluded.recorded_by;
END; $$;

REVOKE ALL ON FUNCTION public.mclass_register_election_candidate(uuid,uuid,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.mclass_link_election_candidate_account(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mclass_register_election_candidate(uuid,uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mclass_link_election_candidate_account(uuid,uuid) TO authenticated;

-- Refresh candidate functions to recognize explicitly assigned student roles and
-- resolve block/year from the linked block record when the profile field is absent.
CREATE OR REPLACE FUNCTION public.mclass_register_election_candidate(
 p_election_id uuid,p_candidate_user_id uuid,p_honorific text,p_position text,p_photo_url text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE u public.users%ROWTYPE; v_block text; v_year integer; v_candidate_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.mc_is_election_manager() THEN RAISE EXCEPTION 'Only an authorized election manager can register candidates'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.elections WHERE id=p_election_id) THEN RAISE EXCEPTION 'Election not found'; END IF;
 SELECT * INTO u FROM public.users WHERE id=p_candidate_user_id LIMIT 1;
 IF NOT FOUND OR NOT (lower(coalesce(u.role,''))='student' OR EXISTS(
   SELECT 1 FROM public.user_role_assignments a WHERE a.user_id=u.id AND a.role_key='student' AND a.status='active'
 )) THEN RAISE EXCEPTION 'Select a registered student account'; END IF;
 IF nullif(trim(u.reg_no),'') IS NULL OR nullif(trim(u.name),'') IS NULL THEN RAISE EXCEPTION 'Student account is missing a name or registration number'; END IF;
 IF EXISTS(SELECT 1 FROM public.election_candidates WHERE election_id=p_election_id AND candidate_user_id=p_candidate_user_id) THEN
  RAISE EXCEPTION 'This student is already registered as a candidate in this election';
 END IF;
 SELECT b.name,b.year_of_study INTO v_block,v_year FROM public.blocks b
 WHERE b.id=u.block_id OR (b.course_group=u.course_group AND b.year_of_study=u.year_of_study AND b.semester=u.semester)
 ORDER BY (b.id=u.block_id) DESC,b.start_date DESC NULLS LAST LIMIT 1;
 INSERT INTO public.election_candidates(election_id,candidate_user_id,name,honorific,position,photo_url,candidate_year,programme_of_study,candidate_block,candidate_group)
 VALUES(p_election_id,p_candidate_user_id,u.name,nullif(trim(p_honorific),''),trim(p_position),p_photo_url,coalesce(u.year_of_study,v_year),u.course,v_block,u.course_group)
 RETURNING id INTO v_candidate_id;
 INSERT INTO public.election_candidate_private(candidate_id,candidate_user_id,registration_number,recorded_by)
 VALUES(v_candidate_id,p_candidate_user_id,u.reg_no,auth.uid());
 RETURN v_candidate_id;
END; $$;

CREATE OR REPLACE FUNCTION public.mclass_link_election_candidate_account(p_candidate_id uuid,p_candidate_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE u public.users%ROWTYPE; v_block text; v_year integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.mc_is_election_manager() THEN RAISE EXCEPTION 'Only an authorized election manager can link candidate accounts'; END IF;
 SELECT * INTO u FROM public.users WHERE id=p_candidate_user_id LIMIT 1;
 IF NOT FOUND OR NOT (lower(coalesce(u.role,''))='student' OR EXISTS(
   SELECT 1 FROM public.user_role_assignments a WHERE a.user_id=u.id AND a.role_key='student' AND a.status='active'
 )) OR nullif(trim(u.reg_no),'') IS NULL THEN RAISE EXCEPTION 'Select a registered student account'; END IF;
 SELECT b.name,b.year_of_study INTO v_block,v_year FROM public.blocks b
 WHERE b.id=u.block_id OR (b.course_group=u.course_group AND b.year_of_study=u.year_of_study AND b.semester=u.semester)
 ORDER BY (b.id=u.block_id) DESC,b.start_date DESC NULLS LAST LIMIT 1;
 UPDATE public.election_candidates SET candidate_user_id=p_candidate_user_id,name=u.name,candidate_year=coalesce(u.year_of_study,v_year),
  programme_of_study=u.course,candidate_block=v_block,candidate_group=u.course_group WHERE id=p_candidate_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Candidate not found'; END IF;
 INSERT INTO public.election_candidate_private(candidate_id,candidate_user_id,registration_number,recorded_by)
 VALUES(p_candidate_id,p_candidate_user_id,u.reg_no,auth.uid())
 ON CONFLICT(candidate_id) DO UPDATE SET candidate_user_id=excluded.candidate_user_id,registration_number=excluded.registration_number,recorded_by=excluded.recorded_by;
END; $$;

-- Election managers are authorized through explicit role assignments.
CREATE OR REPLACE FUNCTION public.mc_is_election_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT public.mc_has_role('admin')
     OR public.mc_has_role('padmin')
     OR public.mc_has_role('programme_admin')
     OR public.mc_has_role('program_admin');
$$;

-- Election managers can select primary or explicitly assigned student accounts.
CREATE OR REPLACE FUNCTION public.mclass_list_election_student_candidates()
RETURNS TABLE(id uuid,reg_no text,name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.mc_is_election_manager() THEN
   RAISE EXCEPTION 'Only an authorized election manager can list candidate accounts';
 END IF;
 RETURN QUERY
 SELECT u.id,u.reg_no,u.name
 FROM public.users u
 WHERE (lower(coalesce(u.role,''))='student' OR EXISTS(
   SELECT 1 FROM public.user_role_assignments a
   WHERE a.user_id=u.id AND a.role_key='student' AND a.status='active'
 ))
 AND nullif(trim(u.reg_no),'') IS NOT NULL
 ORDER BY u.reg_no
 LIMIT 3000;
END; $$;
REVOKE ALL ON FUNCTION public.mclass_list_election_student_candidates() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mclass_list_election_student_candidates() TO authenticated;
