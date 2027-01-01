-- MCLASS fresh-start assessment (READ ONLY)
-- Run this BEFORE preparing or approving any reset.
-- This file performs no DELETE, UPDATE, TRUNCATE, DROP, or schema changes.
-- It reports public-table row counts, foreign-key dependencies, storage objects,
-- and accounts carrying the three roles intended to survive the reset.

-- 1) Candidate keeper accounts and their assigned roles.
-- Expected role keys: admin (Main Admin), vc, chancellor.
SELECT
  u.id AS user_id,
  u.auth_id,
  u.reg_no,
  u.name,
  array_agg(DISTINCT ura.role_key ORDER BY ura.role_key)
    FILTER (WHERE ura.status = 'active') AS active_roles
FROM public.users AS u
JOIN public.user_role_assignments AS ura ON ura.user_id = u.id
WHERE ura.status = 'active'
  AND ura.role_key IN ('admin', 'vc', 'chancellor')
GROUP BY u.id, u.auth_id, u.reg_no, u.name
ORDER BY u.name, u.reg_no;

-- 2) All public base tables and approximate row counts.
-- Counts are exact COUNT(*) values; this can take time on a large database.
DO $$
DECLARE
  r record;
  n bigint;
BEGIN
  RAISE NOTICE 'MCLASS PUBLIC TABLE ROW COUNTS (read-only):';
  FOR r IN
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I', r.schemaname, r.tablename)
      INTO n;
    RAISE NOTICE '%: % rows', r.tablename, n;
  END LOOP;
END $$;

-- 3) Foreign-key dependency map: identifies records that may be linked
-- to retained accounts or shared university records.
SELECT
  child_ns.nspname AS child_schema,
  child.relname AS child_table,
  child_col.attname AS child_column,
  parent_ns.nspname AS parent_schema,
  parent.relname AS parent_table,
  parent_col.attname AS parent_column,
  con.confdeltype AS on_delete_code,
  con.conname AS constraint_name
FROM pg_constraint con
JOIN pg_class child ON child.oid = con.conrelid
JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
JOIN pg_class parent ON parent.oid = con.confrelid
JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS ck(attnum, ord) ON true
JOIN LATERAL unnest(con.confkey) WITH ORDINALITY AS pk(attnum, ord)
  ON pk.ord = ck.ord
JOIN pg_attribute child_col
  ON child_col.attrelid = child.oid AND child_col.attnum = ck.attnum
JOIN pg_attribute parent_col
  ON parent_col.attrelid = parent.oid AND parent_col.attnum = pk.attnum
WHERE con.contype = 'f'
  AND child_ns.nspname IN ('public', 'storage')
ORDER BY parent_ns.nspname, parent.relname, child_ns.nspname, child.relname;

-- 4) Storage buckets and object counts (uploaded files may include lecture
-- notes, module resources, exam papers, receipts and profile images).
SELECT
  b.id AS bucket_id,
  b.name AS bucket_name,
  count(o.id) AS object_count
FROM storage.buckets b
LEFT JOIN storage.objects o ON o.bucket_id = b.id
GROUP BY b.id, b.name
ORDER BY b.name;

-- 5) Existing role assignments for the three keeper role types.
SELECT
  ura.user_id,
  u.name,
  u.reg_no,
  ura.role_key,
  ura.status,
  ura.faculty_id,
  ura.department_id,
  ura.is_primary,
  ura.assigned_at
FROM public.user_role_assignments ura
JOIN public.users u ON u.id = ura.user_id
WHERE ura.role_key IN ('admin', 'vc', 'chancellor')
ORDER BY ura.role_key, ura.status, u.name;
