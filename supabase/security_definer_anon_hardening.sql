-- Security hardening: public SECURITY DEFINER RPCs must never be callable by anon.
-- Preserve explicit authenticated and service_role grants; revoke inherited PUBLIC and anon access.
do $$
declare r record;
begin
 for r in
  select p.oid::regprocedure as signature
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.prosecdef
    and has_function_privilege('anon',p.oid,'EXECUTE')
 loop
  execute format('revoke execute on function %s from public, anon',r.signature);
 end loop;
end $$;


-- Trigger-returning functions are invoked by PostgreSQL triggers, not browser RPCs.
do $
declare r record;
begin
 for r in
  select p.oid::regprocedure as signature
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prorettype='trigger'::regtype
    and has_function_privilege('authenticated',p.oid,'EXECUTE')
 loop
  execute format('revoke execute on function %s from public, anon, authenticated',r.signature);
 end loop;
end $;

-- Pin the guard trigger function search path to remove mutable-path exposure.
alter function public.users_guard() set search_path = public;
