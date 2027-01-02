-- Optimize RLS policies by evaluating auth.uid() once per statement.
-- Preserve every policy's table, command, role targets, permissive/restrictive mode,
-- USING expression and WITH CHECK expression; only wrap auth.uid() in a scalar SELECT.
do $$
declare
  p record;
  v_qual text;
  v_check text;
  v_roles text;
  v_mode text;
begin
  for p in
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ilike '%auth.uid()%'
        or coalesce(with_check, '') ilike '%auth.uid()%'
      )
  loop
    v_qual := case when p.qual is null then null
      else replace(p.qual, 'auth.uid()', '(select auth.uid())') end;
    v_check := case when p.with_check is null then null
      else replace(p.with_check, 'auth.uid()', '(select auth.uid())') end;
    v_roles := array_to_string(p.roles, ',');
    v_mode := case when p.permissive = 'PERMISSIVE' then 'PERMISSIVE' else 'RESTRICTIVE' end;

    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    execute format(
      'create policy %I on %I.%I as %s for %s to %s%s%s',
      p.policyname, p.schemaname, p.tablename, v_mode, p.cmd, v_roles,
      case when v_qual is not null then format(' using (%s)', v_qual) else '' end,
      case when v_check is not null then format(' with check (%s)', v_check) else '' end
    );
  end loop;
end
$$;
