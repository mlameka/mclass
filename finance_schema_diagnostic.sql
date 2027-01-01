-- MCLASS finance schema inspection (READ-ONLY)
-- Run this in Supabase SQL Editor and share the result grids.
-- It does not create, update, or delete any records.

-- 1. Actual student/account columns and data types.
select column_name, data_type, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'users'
order by ordinal_position;

-- 2. Constraints and indexes on users (including uniqueness rules).
select 'constraint' as object_type, con.conname as object_name,
       pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class tbl on tbl.oid = con.conrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname = 'public' and tbl.relname = 'users'
union all
select 'index', idx.indexname, idx.indexdef
from pg_indexes idx
where idx.schemaname = 'public' and idx.tablename = 'users'
order by object_type, object_name;

-- 3. Existing tuition/fee-related database functions and their exact definitions.
select p.oid::regprocedure as function_signature,
       pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and (p.proname ilike '%tuition%'
       or p.proname ilike '%fee%'
       or p.proname ilike '%semester%')
order by p.proname, p.oid::regprocedure::text;

-- 4. Current RLS policies on users and fee-related tables.
select schemaname, tablename, policyname, permissive, roles,
       cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and (tablename = 'users' or tablename ilike '%fee%'
       or tablename ilike '%tuition%' or tablename ilike '%payment%')
order by tablename, policyname;

-- 5. Existing fee-related tables and their columns.
select table_name, column_name, data_type, udt_name, is_nullable
from information_schema.columns
where table_schema = 'public'
  and (table_name ilike '%fee%' or table_name ilike '%tuition%'
       or table_name ilike '%payment%' or table_name ilike '%finance%')
order by table_name, ordinal_position;

-- 6. Duplicate identity checks. These return only counts and do not expose student details.
select 'duplicate non-null auth_id groups' as check_name, count(*) as affected_groups
from (
  select auth_id from public.users
  where auth_id is not null
  group by auth_id having count(*) > 1
) d
union all
select 'duplicate non-empty registration number groups', count(*)
from (
  select reg_no from public.users
  where nullif(trim(reg_no), '') is not null
  group by reg_no having count(*) > 1
) d;
