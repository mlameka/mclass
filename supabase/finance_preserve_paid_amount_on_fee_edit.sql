-- Preserve recorded payments when the Bursar edits semester tuition.
-- Functional fee remains unique per student and academic year.
create or replace function public.finance_set_student_semester_fees(
 p_reg_no text,p_academic_year text,p_semester integer,p_semester_tuition numeric,
 p_annual_functional_fee numeric,p_amount_paid numeric default 0
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_student public.users%rowtype; v_existing public.finance_student_semester_charges%rowtype;
 v_functional numeric(14,2):=0; v_carry numeric(14,2):=0; v_prev numeric(14,2):=0;
 v_total numeric(14,2):=0; v_paid numeric(14,2):=0; v_annual_exists boolean:=false;
begin
 if auth.uid() is null or not public.mc_has_role('bursar') then raise exception 'Only the Bursar can set student semester fees'; end if;
 if nullif(trim(p_reg_no),'') is null or nullif(trim(p_academic_year),'') is null then raise exception 'Student ID and academic year are required'; end if;
 if p_semester not in (1,2) or p_semester_tuition is null or p_annual_functional_fee is null or p_amount_paid is null
  or p_semester_tuition<0 or p_annual_functional_fee<0 or p_amount_paid<0 then raise exception 'Semester, tuition, functional fee and paid amount must be valid non-negative values'; end if;
 select * into v_student from public.users where reg_no=trim(p_reg_no) and role='student' for update;
 if not found then raise exception 'Student not found'; end if;
 select * into v_existing from public.finance_student_semester_charges where student_user_id=v_student.id and academic_year=trim(p_academic_year) and semester=p_semester for update;
 if found then
  v_functional:=coalesce(v_existing.functional_fee_amount,0);
  v_paid:=greatest(coalesce(v_existing.amount_paid,0),p_amount_paid);
 else
  select coalesce(sum(greatest(coalesce(total_charge,0)-coalesce(amount_paid,0),0)),0) into v_carry
  from public.finance_student_semester_charges where student_user_id=v_student.id and carried_forward_at is null;
  if v_carry>0 then update public.users set prev_balance=coalesce(prev_balance,0)+v_carry,amount_paid=0,tuition_pct=0,fees_unlocked=false where id=v_student.id; end if;
  update public.finance_student_semester_charges set carried_forward_at=now() where student_user_id=v_student.id and carried_forward_at is null;
  select exists(select 1 from public.finance_annual_functional_fee_charges where student_user_id=v_student.id and academic_year=trim(p_academic_year)) into v_annual_exists;
  if not v_annual_exists then
   v_functional:=p_annual_functional_fee;
   insert into public.finance_annual_functional_fee_charges(student_user_id,reg_no,academic_year,amount,charged_in_semester,created_by)
   values(v_student.id,v_student.reg_no,trim(p_academic_year),v_functional,p_semester,auth.uid());
  else v_functional:=0; end if;
  v_paid:=p_amount_paid;
 end if;
 v_total:=p_semester_tuition+v_functional;
 if v_paid>v_total then raise exception 'Recorded payments cannot exceed the current semester charge'; end if;
 insert into public.finance_student_semester_charges(student_user_id,reg_no,academic_year,semester,tuition_amount,functional_fee_amount,amount_paid,created_by,updated_at)
 values(v_student.id,v_student.reg_no,trim(p_academic_year),p_semester,p_semester_tuition,v_functional,v_paid,auth.uid(),now())
 on conflict(student_user_id,academic_year,semester) do update
 set tuition_amount=excluded.tuition_amount,amount_paid=greatest(finance_student_semester_charges.amount_paid,excluded.amount_paid),updated_at=now();
 select coalesce(prev_balance,0) into v_prev from public.users where id=v_student.id;
 update public.users set tuition_amount=v_total,amount_paid=v_paid,
  tuition_pct=case when v_total>0 then least(100,round(v_paid/v_total*100))::int else 0 end,
  fees_unlocked=(coalesce(prev_balance,0)=0 and v_paid>=v_total) where id=v_student.id;
 perform public.finance_add_audit_event('student_tuition',v_student.id,'semester_fee_set','Bursar set semester tuition and annual functional fee',
  jsonb_build_object('reg_no',v_student.reg_no,'academic_year',trim(p_academic_year),'semester',p_semester,'tuition',p_semester_tuition,'functional_fee',v_functional,'total_current_semester_charge',v_total,'previous_balance',v_prev,'preserved_paid_amount',v_paid));
 return jsonb_build_object('reg_no',v_student.reg_no,'academic_year',trim(p_academic_year),'semester',p_semester,'tuition',p_semester_tuition,'functional_fee',v_functional,'total_charge',v_total,'amount_paid',v_paid,'previous_balance',v_prev);
end $$;
revoke all on function public.finance_set_student_semester_fees(text,text,integer,numeric,numeric,numeric) from public,anon;
grant execute on function public.finance_set_student_semester_fees(text,text,integer,numeric,numeric,numeric) to authenticated;