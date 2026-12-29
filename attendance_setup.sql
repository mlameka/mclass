-- MCLASS attendance v2 migration
-- Students must not be able to bypass the RPC attendance checks with direct table inserts.
DROP POLICY IF EXISTS attendance_student_insert ON public.attendance;
-- Run once in Supabase SQL Editor. Existing attendance and attendance_log rows are preserved.

ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS scheduled_date date,
  ADD COLUMN IF NOT EXISTS scheduled_start time,
  ADD COLUMN IF NOT EXISTS duration_minutes integer;

ALTER TABLE public.lecture_log ADD COLUMN IF NOT EXISTS scheduled_date date;
UPDATE public.lecture_log ll SET scheduled_date=l.scheduled_date, created_at=(l.scheduled_date::timestamp AT TIME ZONE 'Africa/Kampala') FROM public.lectures l WHERE ll.id=l.id::text AND l.scheduled_date IS NOT NULL;

CREATE OR REPLACE FUNCTION public.lecture_to_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.lecture_log(id,title,course_group,created_at,scheduled_date)
  VALUES(NEW.id::text,NEW.title,NEW.course_group,coalesce(NEW.scheduled_date::timestamp AT TIME ZONE 'Africa/Kampala',NEW.created_at,now()),NEW.scheduled_date)
  ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,course_group=EXCLUDED.course_group,scheduled_date=EXCLUDED.scheduled_date,created_at=EXCLUDED.created_at;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS lecture_schedule_to_log_trg ON public.lectures;
CREATE TRIGGER lecture_schedule_to_log_trg AFTER UPDATE OF scheduled_date ON public.lectures
FOR EACH ROW EXECUTE FUNCTION public.lecture_to_log();

CREATE UNIQUE INDEX IF NOT EXISTS online_lecture_one_active_session
  ON public.online_lecture_sessions(reg_no,lecture_id) WHERE ended_at IS NULL;

ALTER TABLE public.online_lecture_sessions
  ADD COLUMN IF NOT EXISTS checkin_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS qualified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'tracking'
    CHECK (verification_status IN ('tracking','qualified','verified','rejected'));

CREATE TABLE IF NOT EXISTS public.physical_attendance_codes (
  token text PRIMARY KEY,
  lecture_id uuid NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

ALTER TABLE public.physical_attendance_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS physical_codes_staff_read ON public.physical_attendance_codes;
CREATE POLICY physical_codes_staff_read ON public.physical_attendance_codes
FOR SELECT USING (
  public.me_role() = 'admin'
  OR (public.me_role() = 'lecturer' AND EXISTS (
    SELECT 1 FROM public.lectures l
    WHERE l.id = physical_attendance_codes.lecture_id
      AND (l.course_group IS NULL OR l.course_group = ANY(public.me_groups()))
  ))
);

CREATE OR REPLACE FUNCTION public.mclass_write_attendance(
  p_reg text, p_name text, p_lecture uuid, p_method text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_l public.lectures%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_reg || ':' || p_lecture::text));
  SELECT * INTO v_l FROM public.lectures WHERE id = p_lecture;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lecture not found'; END IF;
  IF EXISTS (SELECT 1 FROM public.attendance_log
             WHERE reg_no = p_reg AND lecture_id = p_lecture::text) THEN
    RAISE EXCEPTION 'Attendance already recorded for this lecture';
  END IF;
  INSERT INTO public.attendance
    (id, reg_no, name, date, time, method, university, created_at,
     course, course_group, lecture_id)
  VALUES
    (gen_random_uuid(), p_reg, p_name,
     (now() AT TIME ZONE 'Africa/Kampala')::date,
     to_char(now() AT TIME ZONE 'Africa/Kampala','HH24:MI:SS'),
     p_method, coalesce(v_l.university,'Gulu'), now(),
     v_l.course, v_l.course_group, p_lecture::text);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_physical_attendance_code(p_lecture_id uuid)
RETURNS TABLE(token text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_l public.lectures%ROWTYPE; v_token text; v_end timestamptz;
BEGIN
  IF auth.uid() IS NULL OR public.me_role() NOT IN ('admin','lecturer') THEN
    RAISE EXCEPTION 'Lecturer or admin login required';
  END IF;
  SELECT * INTO v_l FROM public.lectures WHERE id=p_lecture_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lecture not found'; END IF;
  IF public.me_role()='lecturer' AND v_l.course_group IS NOT NULL
     AND NOT (v_l.course_group = ANY(public.me_groups())) THEN
    RAISE EXCEPTION 'You cannot manage this lecture group';
  END IF;
  IF v_l.scheduled_date IS NULL OR v_l.scheduled_start IS NULL
     OR v_l.duration_minutes IS NULL OR v_l.duration_minutes < 30 THEN
    RAISE EXCEPTION 'Set the lecture date, start time and duration (at least 30 minutes) first';
  END IF;
  v_end := (v_l.scheduled_date + v_l.scheduled_start + make_interval(mins=>v_l.duration_minutes))
           AT TIME ZONE 'Africa/Kampala';
  IF now() >= v_end THEN RAISE EXCEPTION 'This lecture has ended'; END IF;
  v_token := encode(gen_random_bytes(24),'hex');
  INSERT INTO public.physical_attendance_codes(token,lecture_id,created_by,expires_at)
  VALUES(v_token,p_lecture_id,public.me_reg(),v_end);
  RETURN QUERY SELECT v_token,v_end;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_physical_attendance(p_token text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_reg text; v_user public.users%ROWTYPE; v_code public.physical_attendance_codes%ROWTYPE;
        v_l public.lectures%ROWTYPE; v_start timestamptz; v_end timestamptz;
BEGIN
  v_reg := public.me_reg();
  IF auth.uid() IS NULL OR v_reg IS NULL OR public.me_role() <> 'student' THEN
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
$$;

CREATE OR REPLACE FUNCTION public.start_online_lecture_session(p_lecture_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_reg text; v_l public.lectures%ROWTYPE; v_start timestamptz;
        v_end timestamptz; v_session uuid;
BEGIN
  v_reg := public.me_reg();
  IF auth.uid() IS NULL OR v_reg IS NULL OR public.me_role()<>'student' THEN
    RAISE EXCEPTION 'Only logged-in students can start attendance sessions';
  END IF;
  SELECT * INTO v_l FROM public.lectures WHERE id=p_lecture_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lecture not found'; END IF;
  IF v_l.meet_link IS NULL OR trim(v_l.meet_link)='' THEN
    RAISE EXCEPTION 'This lecture has no Google Meet link';
  END IF;
  IF v_l.scheduled_date IS NULL OR v_l.scheduled_start IS NULL
     OR v_l.duration_minutes IS NULL OR v_l.duration_minutes<1 THEN
    RAISE EXCEPTION 'This lecture has no complete schedule yet';
  END IF;
  IF v_l.course_group IS NOT NULL
     AND NOT (v_l.course_group = ANY(public.me_groups())) THEN
    RAISE EXCEPTION 'You are not registered for this lecture group';
  END IF;
  v_start := (v_l.scheduled_date + v_l.scheduled_start) AT TIME ZONE 'Africa/Kampala';
  v_end := v_start + make_interval(mins=>v_l.duration_minutes);
  IF now() < v_start - interval '15 minutes' OR now() > v_end THEN
    RAISE EXCEPTION 'Online attendance can only start from 15 minutes before the lecture until it ends';
  END IF;
  IF EXISTS (SELECT 1 FROM public.attendance_log
             WHERE reg_no=v_reg AND lecture_id=p_lecture_id::text) THEN
    RAISE EXCEPTION 'Attendance has already been recorded for this lecture';
  END IF;
  SELECT id INTO v_session FROM public.online_lecture_sessions
   WHERE reg_no=v_reg AND lecture_id=p_lecture_id AND ended_at IS NULL
   ORDER BY started_at DESC LIMIT 1;
  IF FOUND THEN RETURN v_session; END IF;
  INSERT INTO public.online_lecture_sessions(lecture_id,reg_no,started_at,last_ping_at)
  VALUES(p_lecture_id,v_reg,now(),now()) RETURNING id INTO v_session;
  RETURN v_session;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_online_lecture_ping(
  p_session_id uuid, p_checkin boolean DEFAULT false
) RETURNS TABLE(active_seconds integer, checkin_recorded boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_reg text; v_lecture uuid; v_seconds integer; v_last timestamptz;
        v_checkin boolean := false; v_now timestamptz := now(); v_end timestamptz;
BEGIN
  v_reg := public.me_reg();
  IF auth.uid() IS NULL OR v_reg IS NULL OR public.me_role()<>'student' THEN
    RAISE EXCEPTION 'Student login required';
  END IF;
  SELECT s.lecture_id,s.active_seconds,s.last_ping_at,
         (l.scheduled_date+l.scheduled_start+make_interval(mins=>l.duration_minutes)) AT TIME ZONE 'Africa/Kampala'
    INTO v_lecture,v_seconds,v_last,v_end
  FROM public.online_lecture_sessions s JOIN public.lectures l ON l.id=s.lecture_id
  WHERE s.id=p_session_id AND s.reg_no=v_reg AND s.ended_at IS NULL
  FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found or already ended'; END IF;
  IF v_now-v_last >= interval '20 seconds' THEN
    v_seconds := v_seconds + LEAST(30,GREATEST(0,FLOOR(EXTRACT(EPOCH FROM(LEAST(v_now,v_end)-v_last)))::integer));
    UPDATE public.online_lecture_sessions
      SET active_seconds=v_seconds,last_ping_at=v_now
      WHERE id=p_session_id;
  END IF;
  IF p_checkin AND v_now<=v_end AND NOT EXISTS (
    SELECT 1 FROM public.online_lecture_checkins
    WHERE session_id=p_session_id AND checked_in_at>v_now-interval '5 minutes'
  ) THEN
    INSERT INTO public.online_lecture_checkins(session_id,lecture_id,reg_no)
    VALUES(p_session_id,v_lecture,v_reg);
    UPDATE public.online_lecture_sessions SET checkin_count=checkin_count+1
      WHERE id=p_session_id;
    v_checkin := true;
  END IF;
  RETURN QUERY SELECT v_seconds,v_checkin;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_online_lecture_session(p_session_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_reg text; v_lid uuid; v_seconds integer; v_last timestamptz;
        v_duration integer; v_total integer; v_checks integer; v_end timestamptz;
BEGIN
  v_reg := public.me_reg();
  IF auth.uid() IS NULL OR v_reg IS NULL OR public.me_role()<>'student' THEN
    RAISE EXCEPTION 'Student login required';
  END IF;
  SELECT s.lecture_id,s.active_seconds,s.last_ping_at,l.duration_minutes,
         (l.scheduled_date+l.scheduled_start+make_interval(mins=>l.duration_minutes)) AT TIME ZONE 'Africa/Kampala'
    INTO v_lid,v_seconds,v_last,v_duration,v_end
  FROM public.online_lecture_sessions s
  JOIN public.lectures l ON l.id=s.lecture_id
  WHERE s.id=p_session_id AND s.reg_no=v_reg AND s.ended_at IS NULL
  FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found or already ended'; END IF;
  v_seconds := v_seconds + LEAST(30,GREATEST(0,FLOOR(EXTRACT(EPOCH FROM(LEAST(now(),v_end)-v_last)))::integer));
  UPDATE public.online_lecture_sessions SET active_seconds=v_seconds,last_ping_at=now(),ended_at=now()
  WHERE id=p_session_id;
  SELECT coalesce(sum(active_seconds),0),coalesce(sum(checkin_count),0)
    INTO v_total,v_checks FROM public.online_lecture_sessions
    WHERE reg_no=v_reg AND lecture_id=v_lid;
  UPDATE public.online_lecture_sessions
    SET qualified_at=CASE WHEN v_total >= CEIL(v_duration*60*0.8) AND v_checks>=1 THEN now() ELSE NULL END,
        verification_status=CASE WHEN v_total >= CEIL(v_duration*60*0.8) AND v_checks>=1 THEN 'qualified' ELSE 'rejected' END
  WHERE id=p_session_id;
  RETURN v_total;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_online_lecture_attendance(p_session_id uuid,p_approve boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_s public.online_lecture_sessions%ROWTYPE; v_l public.lectures%ROWTYPE;
        v_u public.users%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR public.me_role() NOT IN ('admin','lecturer') THEN
    RAISE EXCEPTION 'Lecturer or admin login required';
  END IF;
  SELECT * INTO v_s FROM public.online_lecture_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND OR v_s.ended_at IS NULL OR v_s.qualified_at IS NULL THEN
    RAISE EXCEPTION 'This session has not met the online attendance requirements';
  END IF;
  SELECT * INTO v_l FROM public.lectures WHERE id=v_s.lecture_id;
  IF public.me_role()='lecturer' AND v_l.course_group IS NOT NULL
     AND NOT (v_l.course_group=ANY(public.me_groups())) THEN
    RAISE EXCEPTION 'You cannot verify this lecture group';
  END IF;
  IF NOT p_approve THEN
    UPDATE public.online_lecture_sessions SET verification_status='rejected',
      verified_at=now(),verified_by=public.me_reg() WHERE id=p_session_id;
    RETURN;
  END IF;
  SELECT * INTO v_u FROM public.users WHERE reg_no=v_s.reg_no LIMIT 1;
  PERFORM public.mclass_write_attendance(v_s.reg_no,v_u.name,v_s.lecture_id,'Online (80% + check-ins)');
  UPDATE public.online_lecture_sessions SET verification_status='verified',
    verified_at=now(),verified_by=public.me_reg() WHERE id=p_session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.mclass_write_attendance(text,text,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_physical_attendance_code(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_physical_attendance(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.start_online_lecture_session(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_online_lecture_ping(uuid,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.end_online_lecture_session(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_online_lecture_attendance(uuid,boolean) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_physical_attendance_code(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_physical_attendance(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_online_lecture_session(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_online_lecture_ping(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.end_online_lecture_session(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_online_lecture_attendance(uuid,boolean) TO authenticated;
