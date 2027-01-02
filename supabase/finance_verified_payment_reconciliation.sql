-- MCLASS verified student payment allocation
-- Bursar-only manual reconciliation after checking trusted bank/provider records.
-- Applies receipts to prior balance first, then current semester; retains immutable ledger rows.
create unique index if not exists finance_payment_reference_unique
on public.finance_payment_transactions(payment_reference);

create or replace function public.finance_record_verified_payment(
 p_reg_no text,
 p_payment_reference text,
 p_provider text,
 p_gross_amount numeric,
 p_provider_fee numeric default 0,
 p_provider_transaction_id text default null
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
 v_student public.users%rowtype;
 v_tx uuid;
 v_prev_due numeric(14,2);
 v_current_due numeric(14,2);
 v_apply_prev numeric(14,2);
 v_apply_current numeric(14,2);
 v_charge_id uuid;
begin
 if auth.uid() is null or not public.mc_has_role('bursar') then
  raise exception 'Only the university Bursar can record a verified student payment';
 end if;
 if nullif(trim(p_reg_no),'') is null or nullif(trim(p_payment_reference),'') is null then
  raise exception 'Student registration number and payment reference are required';
 end if;
 if p_provider not in ('bank','mtn','airtel','flutterwave','pawapay','pesapal','other') then
  raise exception 'Unsupported payment channel';
 end if;
 if p_gross_amount is null or p_gross_amount<=0 or coalesce(p_provider_fee,0)<0
   or coalesce(p_provider_fee,0)>p_gross_amount then
  raise exception 'Payment amount and provider fee are invalid';
 end if;
 if exists(select 1 from public.finance_payment_transactions
   where payment_reference=trim(p_payment_reference)) then
  raise exception 'This payment reference has already been recorded';
 end if;
 if nullif(trim(p_provider_transaction_id),'') is not null and exists(
   select 1 from public.finance_payment_transactions
   where provider=p_provider and provider_transaction_id=trim(p_provider_transaction_id)
 ) then raise exception 'This provider transaction has already been recorded'; end if;
 select * into v_student from public.users
 where reg_no=trim(p_reg_no) and role='student' for update;
 if not found then raise exception 'Student was not found'; end if;
 v_prev_due:=greatest(coalesce(v_student.prev_balance,0),0);
 v_current_due:=greatest(coalesce(v_student.tuition_amount,0)-coalesce(v_student.amount_paid,0),0);
 if p_gross_amount>v_prev_due+v_current_due then
  raise exception 'Payment exceeds the student outstanding balance; verify the amount before recording';
 end if;
 v_apply_prev:=least(p_gross_amount,v_prev_due);
 v_apply_current:=p_gross_amount-v_apply_prev;
 insert into public.finance_payment_transactions(
  student_user_id,reg_no,payment_reference,provider,provider_transaction_id,
  gross_amount,provider_fee,net_amount,currency,status,confirmed_at,created_by
 ) values (
  v_student.id,v_student.reg_no,trim(p_payment_reference),p_provider,
  nullif(trim(p_provider_transaction_id),''),p_gross_amount,p_provider_fee,
  p_gross_amount-p_provider_fee,'UGX','confirmed',now(),auth.uid()
 ) returning id into v_tx;
 update public.users set
  prev_balance=greatest(coalesce(prev_balance,0)-v_apply_prev,0),
  amount_paid=coalesce(amount_paid,0)+v_apply_current,
  tuition_pct=case when coalesce(tuition_amount,0)>0
    then least(100,round((coalesce(amount_paid,0)+v_apply_current)/tuition_amount*100))::int
    else 0 end,
  fees_unlocked=(greatest(coalesce(prev_balance,0)-v_apply_prev,0)=0
    and coalesce(amount_paid,0)+v_apply_current>=coalesce(tuition_amount,0))
 where id=v_student.id;
 if v_apply_current>0 then
  select id into v_charge_id from public.finance_student_semester_charges
  where student_user_id=v_student.id and carried_forward_at is null
  order by created_at desc limit 1 for update;
  if v_charge_id is not null then
   update public.finance_student_semester_charges
   set amount_paid=least(total_charge,coalesce(amount_paid,0)+v_apply_current),updated_at=now()
   where id=v_charge_id;
  end if;
 end if;
 perform public.finance_add_audit_event(
  'payment_transaction',v_tx,'payment_confirmed',
  'Bursar recorded a payment after checking the trusted bank or payment-provider record',
  jsonb_build_object('reg_no',v_student.reg_no,'payment_reference',trim(p_payment_reference),
   'provider',p_provider,'gross_amount',p_gross_amount,'provider_fee',p_provider_fee,
   'applied_to_previous_balance',v_apply_prev,'applied_to_current_semester',v_apply_current)
 );
 return jsonb_build_object('transaction_id',v_tx,'reg_no',v_student.reg_no,
  'gross_amount',p_gross_amount,'applied_to_previous_balance',v_apply_prev,
  'applied_to_current_semester',v_apply_current,
  'remaining_previous_balance',greatest(v_prev_due-v_apply_prev,0),
  'remaining_current_balance',greatest(v_current_due-v_apply_current,0));
end $$;
revoke all on function public.finance_record_verified_payment(text,text,text,numeric,numeric,text) from public,anon;
grant execute on function public.finance_record_verified_payment(text,text,text,numeric,numeric,text) to authenticated;
