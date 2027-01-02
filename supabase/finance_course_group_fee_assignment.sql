-- Bursar fee assignment to an exact course group.
-- Every matching student is updated atomically; the per-student routine enforces annual functional-fee uniqueness
-- and preserves payments already recorded for the current semester.
create or replace function public.finance_set_course_group_semester_fees(
 p_course_group text,p_academic_year text,p_semester integer,p_semester_tuition numeric,p_annual_functional_fee numeric
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_student record; v_count integer:=0; v_last jsonb;
begin
 if auth.uid() is null or not public.mc_has_role('bursar') then raise exception 'Only the Bursar can assign course-group fees'; end if;
 if nullif(trim(p_course_group),'') is null or nullif(trim(p_academic_year),'') is null then raise exception 'Course group and academic year are required'; end if;
 if p_semester not in (1,2) or p_semester_tuition is null or p_semester_tuition<0 or p_annual_functional_fee is null or p_annual_functional_fee<0 then raise exception 'Semester and fee amounts must be valid non-negative values'; end if;
 for v_student in select reg_no from public.users where role='student' and course_group=trim(p_course_group) order by reg_no for update
 loop
  v_last:=public.finance_set_student_semester_fees(v_student.reg_no,p_academic_year,p_semester,p_semester_tuition,p_annual_functional_fee,0);
  v_count:=v_count+1;
 end loop;
 if v_count=0 then raise exception 'No registered students were found in this exact course group'; end if;
 return jsonb_build_object('course_group',trim(p_course_group),'students_updated',v_count,'academic_year',trim(p_academic_year),'semester',p_semester);
end $$;
revoke all on function public.finance_set_course_group_semester_fees(text,text,integer,numeric,numeric) from public,anon;
grant execute on function public.finance_set_course_group_semester_fees(text,text,integer,numeric,numeric) to authenticated;
-- The unique payment_reference index already supports equality lookups; remove its redundant non-unique twin.
drop index if exists public.finance_payment_reference_idx;