-- mc_purge_expired() deletes expired module files, student module selections,
-- and blocks. It has no authenticated caller in the MCLASS frontend and is not
-- scheduled in pg_cron, so it must not be exposed as an authenticated RPC.
revoke execute on function public.mc_purge_expired() from authenticated;
