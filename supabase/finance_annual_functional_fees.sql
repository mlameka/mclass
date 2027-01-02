-- MCLASS annual functional fee and semester tuition accounting
-- Apply after finance_setup.sql and officials_management_setup.sql.
-- The annual functional fee is recorded once per student per academic year.
-- Semester Two does not charge it again. Unpaid previous-semester tuition is
-- carried into users.prev_balance when the next semester charge is created.

create table if not exists public.finance_student_semester_charges(
 id uuid primary key default gen_random_uuid(),
 student_user_id uuid not null references public.users(id) on delete restrict,
 reg_no text not null,
 academic_year text not null,
 semester integer not null check(semester in (1,2)),
 tuition_amount numeric(14,2) not null check(tuition_amount>=0),
 functional_fee_amount numeric(14,2) not null default 0 check(functional_fee_amount>=0),
 total_charge numeric(14,2) generated always as (tuition_amount+functional_fee_amount) stored,
 amount_paid numeric(14,2) not null default 0 check(amount_paid>=0),
 carried_forward_at timestamptz,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(student_user_id,academic_year,semester)
);
create table if not exists public.finance_annual_functional_fee_charges(
 id uuid primary key default gen_random_uuid(),
 student_user_id uuid not null references public.users(id) on delete restrict,
 reg_no text not null,
 academic_year text not null,
 amount numeric(14,2) not null check(amount>=0),
 charged_in_semester integer not null check(charged_in_semester in (1,2)),
 charged_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 unique(student_user_id,academic_year)
);
alter table public.finance_student_semester_charges enable row level security;
alter table public.finance_annual_functional_fee_charges enable row level security;

drop policy if exists finance_semester_charges_read on public.finance_student_semester_charges;
create policy finance_semester_charges_read on public.finance_student_semester_charges for select to authenticated
 using(student_user_id=public.finance_current_user_id() or public.mc_has_role('bursar')
  or public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
-- Writes are available only through the security-definer Bursar RPC below.

drop policy if exists finance_annual_functional_read on public.finance_annual_functional_fee_charges;
create policy finance_annual_functional_read on public.finance_annual_functional_fee_charges for select to authenticated
 using(student_user_id=public.finance_current_user_id() or public.mc_has_role('bursar')
  or public.mc_has_role('internal_auditor') or public.mc_has_role('vc') or public.mc_has_role('chancellor'));
-- Annual functional-fee history is append-only through the Bursar RPC.

create or replace function public.finance_set_student_semester_fees(
 p_reg_no text,p_academic_year text,p_semester integer,p_semester_tuition numeric,
 p_annual_functional_fee numeric,p_amount_paid numeric default 0
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_student public.users%rowtype;
 v_existing public.finance_student_semester_charges%rowtype;
 v_prior public.finance_student_semester_charges%rowtype;
 v_functional numeric(14,2):=0;
 v_carry numeric(14,2):=0;
 v_prev numeric(14,2):=0;
 v_total numeric(14,2):=0;
 v_annual_exists boolean:=false;
begin
 if not public.mc_has_role('bursar') then raise exception 'Only the Bursar can set student semester fees'; end if;
 if nullif(trim(p_reg_no),'') is null or nullif(trim(p_academic_year),'') is null then
  raise exception 'Student ID and academic year are required';
 end if;
 if p_semester not in (1,2) or p_semester_tuition<0 or p_annual_functional_fee<0 or p_amount_paid<0 then
  raise exception 'Semester, tuition, functional fee and paid amount must be valid non-negative values';
 end if;
 select * into v_student from public.users where reg_no=trim(p_reg_no) and role='student' for update;
 if not found then raise exception 'Student not found'; end if;
 select * into v_existing from public.finance_student_semester_charges
 where student_user_id=v_student.id and academic_year=trim(p_academic_year) and semester=p_semester for update;
 if found then
  v_functional:=coalesce(v_existing.functional_fee_amount,0);
 else
  select * into v_prior from public.finance_student_semester_charges
   where student_user_id=v_student.id and carried_forward_at is null
   order by created_at desc limit 1 for update;
  if found then
   v_carry:=greatest(coalesce(v_prior.total_charge,0)-coalesce(v_prior.amount_paid,0),0);
   if v_carry>0 then
    update public.users set prev_balance=coalesce(prev_balance,0)+v_carry,amount_paid=0,tuition_pct=0,fees_unlocked=false
    where id=v_student.id;
   end if;
   update public.finance_student_semester_charges set carried_forward_at=now() where id=v_prior.id;
  end if;
  select exists(select 1 from public.finance_annual_functional_fee_charges
   where student_user_id=v_student.id and academic_year=trim(p_academic_year)) into v_annual_exists;
  if not v_annual_exists then
   v_functional:=p_annual_functional_fee;
   insert into public.finance_annual_functional_fee_charges(student_user_id,reg_no,academic_year,amount,charged_in_semester,created_by)
   values(v_student.id,v_student.reg_no,trim(p_academic_year),v_functional,p_semester,auth.uid());
  else
   v_functional:=0;
  end if;
 end if;
 v_total:=p_semester_tuition+v_functional;
 if p_amount_paid>v_total then raise exception 'Amount paid cannot exceed the current semester charge'; end if;
 insert into public.finance_student_semester_charges(
  student_user_id,reg_no,academic_year,semester,tuition_amount,functional_fee_amount,amount_paid,created_by,updated_at
 ) values(v_student.id,v_student.reg_no,trim(p_academic_year),p_semester,p_semester_tuition,v_functional,p_amount_paid,auth.uid(),now())
 on conflict(student_user_id,academic_year,semester) do update
 set tuition_amount=excluded.tuition_amount,amount_paid=excluded.amount_paid,updated_at=now();
 select coalesce(prev_balance,0) into v_prev from public.users where id=v_student.id;
 update public.users set tuition_amount=v_total,amount_paid=p_amount_paid,
  tuition_pct=case when v_total>0 then least(100,round(p_amount_paid/v_total*100))::int else 0 end,
  fees_unlocked=false where id=v_student.id;
 perform public.finance_add_audit_event('student_tuition',v_student.id,'semester_fee_set',
  'Bursar set semester tuition and annual functional fee',
  jsonb_build_object('reg_no',v_student.reg_no,'academic_year',trim(p_academic_year),
   'semester',p_semester,'tuition',p_semester_tuition,'functional_fee',v_functional,
   'total_current_semester_charge',v_total,'previous_balance',v_prev));
 return jsonb_build_object('reg_no',v_student.reg_no,'academic_year',trim(p_academic_year),
  'semester',p_semester,'tuition',p_semester_tuition,'functional_fee',v_functional,
  'total_charge',v_total,'previous_balance',v_prev);
end $$;
grant execute on function public.finance_set_student_semester_fees(text,text,integer,numeric,numeric,numeric) to authenticated;

-- Final version: carry forward all uncarried unpaid semester balances once,
-- while preserving the once-per-academic-year functional-fee guard.
create or replace function public.finance_set_student_semester_fees(
 p_reg_no text,p_academic_year text,p_semester integer,p_semester_tuition numeric,
 p_annual_functional_fee numeric,p_amount_paid numeric default 0
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_student public.users%rowtype; v_existing public.finance_student_semester_charges%rowtype;
 v_functional numeric(14,2):=0; v_carry numeric(14,2):=0; v_prev numeric(14,2):=0;
 v_total numeric(14,2):=0; v_annual_exists boolean:=false;
begin
 if not public.mc_has_role('bursar') then raise exception 'Only the Bursar can set student semester fees'; end if;
 if nullif(trim(p_reg_no),'') is null or nullif(trim(p_academic_year),'') is null then raise exception 'Student ID and academic year are required'; end if;
 if p_semester not in (1,2) or p_semester_tuition is null or p_annual_functional_fee is null or p_amount_paid is null
  or p_semester_tuition<0 or p_annual_functional_fee<0 or p_amount_paid<0 then
  raise exception 'Semester, tuition, functional fee and paid amount must be valid non-negative values';
 end if;
 select * into v_student from public.users where reg_no=trim(p_reg_no) and role='student' for update;
 if not found then raise exception 'Student not found'; end if;
 select * into v_existing from public.finance_student_semester_charges
 where student_user_id=v_student.id and academic_year=trim(p_academic_year) and semester=p_semester for update;
 if found then v_functional:=coalesce(v_existing.functional_fee_amount,0);
 else
  select coalesce(sum(greatest(coalesce(total_charge,0)-coalesce(amount_paid,0),0)),0)
   into v_carry from public.finance_student_semester_charges
   where student_user_id=v_student.id and carried_forward_at is null;
  if v_carry>0 then
   update public.users set prev_balance=coalesce(prev_balance,0)+v_carry,amount_paid=0,tuition_pct=0,fees_unlocked=false where id=v_student.id;
  end if;
  update public.finance_student_semester_charges set carried_forward_at=now()
   where student_user_id=v_student.id and carried_forward_at is null;
  select exists(select 1 from public.finance_annual_functional_fee_charges
   where student_user_id=v_student.id and academic_year=trim(p_academic_year)) into v_annual_exists;
  if not v_annual_exists then
   v_functional:=p_annual_functional_fee;
   insert into public.finance_annual_functional_fee_charges(student_user_id,reg_no,academic_year,amount,charged_in_semester,created_by)
   values(v_student.id,v_student.reg_no,trim(p_academic_year),v_functional,p_semester,auth.uid());
  else v_functional:=0; end if;
 end if;
 v_total:=p_semester_tuition+v_functional;
 if p_amount_paid>v_total then raise exception 'Amount paid cannot exceed the current semester charge'; end if;
 insert into public.finance_student_semester_charges(student_user_id,reg_no,academic_year,semester,tuition_amount,functional_fee_amount,amount_paid,created_by,updated_at)
 values(v_student.id,v_student.reg_no,trim(p_academic_year),p_semester,p_semester_tuition,v_functional,p_amount_paid,auth.uid(),now())
 on conflict(student_user_id,academic_year,semester) do update
 set tuition_amount=excluded.tuition_amount,amount_paid=excluded.amount_paid,updated_at=now();
 select coalesce(prev_balance,0) into v_prev from public.users where id=v_student.id;
 update public.users set tuition_amount=v_total,amount_paid=p_amount_paid,
  tuition_pct=case when v_total>0 then least(100,round(p_amount_paid/v_total*100))::int else 0 end,
  fees_unlocked=false where id=v_student.id;
 perform public.finance_add_audit_event('student_tuition',v_student.id,'semester_fee_set',
  'Bursar set semester tuition and annual functional fee',
  jsonb_build_object('reg_no',v_student.reg_no,'academic_year',trim(p_academic_year),'semester',p_semester,
   'tuition',p_semester_tuition,'functional_fee',v_functional,'total_current_semester_charge',v_total,'previous_balance',v_prev));
 return jsonb_build_object('reg_no',v_student.reg_no,'academic_year',trim(p_academic_year),'semester',p_semester,
  'tuition',p_semester_tuition,'functional_fee',v_functional,'total_charge',v_total,'previous_balance',v_prev);
end $$;
