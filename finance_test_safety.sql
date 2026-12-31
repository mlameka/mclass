-- MCLASS TEST bank safety guard
-- Run this additive migration in Supabase SQL Editor after finance_setup.sql.
-- It permits fictional TEST requests to pass through the approval stages, but prevents
-- the Main Administrator from activating them as a real university bank account.

create or replace function public.finance_implement_bank_change(p_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.finance_bank_change_requests%rowtype;
  v_bank_id uuid;
begin
  if auth.uid() is null or public.mc_role() <> 'admin' then
    raise exception 'Only the Main Administrator can implement an approved change';
  end if;

  select * into v_req
  from public.finance_bank_change_requests
  where id = p_request_id
  for update;

  if not found or v_req.status <> 'approved' then
    raise exception 'Only a Chancellor-approved request can be implemented';
  end if;

  if upper(coalesce(v_req.bank_name,'')) like '%TEST%'
     or upper(coalesce(v_req.account_name,'')) like '%NOT REAL%'
     or upper(coalesce(v_req.account_number,'')) like 'TEST-%'
     or upper(coalesce(v_req.branch,'')) like '%NON-OPERATING%' then
    raise exception 'TEST bank details are fictional and cannot be activated as a real university bank account';
  end if;

  update public.finance_bank_accounts
  set is_active = false
  where is_active = true;

  insert into public.finance_bank_accounts(
    bank_name, account_name, account_number, branch,
    is_active, activated_at, created_by
  )
  values (
    v_req.bank_name, v_req.account_name, v_req.account_number, v_req.branch,
    true, now(), auth.uid()
  )
  returning id into v_bank_id;

  update public.finance_bank_change_requests
  set status = 'implemented',
      implemented_by = auth.uid(),
      implemented_at = now(),
      implemented_bank_account_id = v_bank_id
  where id = p_request_id;

  perform public.finance_add_audit_event(
    'bank_change_request', p_request_id, 'implemented',
    'Main Administrator implemented the fully approved bank account change',
    jsonb_build_object('bank_account_id', v_bank_id)
  );

  perform public.finance_add_audit_event(
    'bank_account', v_bank_id, 'activated',
    'New university bank account activated through approved workflow',
    jsonb_build_object('bank_name', v_req.bank_name, 'account_name', v_req.account_name)
  );

  return v_bank_id;
end;
$$;

grant execute on function public.finance_implement_bank_change(uuid) to authenticated;
