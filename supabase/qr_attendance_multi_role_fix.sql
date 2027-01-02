-- QR attendance role check must use explicit role assignments so multi-role
-- students are not rejected when another role is their primary users.role.
CREATE OR REPLACE FUNCTION public.mark_physical_attendance(p_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_reg text;
  v_user public.users%ROWTYPE;
  v_code public.physical_attendance_codes%ROWTYPE;
  v_l public.lectures%ROWTYPE;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  v_reg := public.me_reg();
  IF auth.uid() IS NULL OR v_reg IS NULL OR NOT public.mc_has_role('student') THEN
    RAISE EXCEPTION 'Student login required';
  END IF;
  SELECT * INTO v_user FROM public.users WHERE auth_id=auth.uid() LIMIT 1;
  SELECT * INTO v_code FROM public.physical_attendance_codes
   WHERE token=p_token AND revoked_at IS NULL AND expires_at>now()
   ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'QR code is invalid or expired'; END IF;
  SELECT * INTO v_l FROM public.lectures WHERE id=v_code.lecture_id;
  IF v_l.course_group IS NOT NULL
     AND NOT (v_l.course_group = ANY(public.me_groups())) THEN
    RAISE EXCEPTION 'You are not registered for this lecture group';
  END IF;
  v_start := (v_l.scheduled_date + v_l.scheduled_start) AT TIME ZONE 'Africa/Kampala';
  v_end := v_start + make_interval(mins=>v_l.duration_minutes);
  IF now() < v_end - interval '30 minutes' THEN
    RAISE EXCEPTION 'Physical attendance opens only during the final 30 minutes';
  END IF;
  IF now() > v_end THEN RAISE EXCEPTION 'The lecture attendance window has closed'; END IF;
  PERFORM public.mclass_write_attendance(v_reg,v_user.name,v_l.id,'Physical QR');
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_physical_attendance(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_physical_attendance(text) TO authenticated;
