-- Add covering indexes for public foreign keys that do not already have
-- a valid, non-partial index with the FK columns as its leading key columns.
-- Short hash suffixes prevent collisions between long constraint names.
DO $$
DECLARE
  r record;
  cols text;
  idx_name text;
BEGIN
  FOR r IN
    SELECT c.conrelid, c.conname, c.conkey, n.nspname, t.relname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE c.contype = 'f' AND n.nspname = 'public'
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_index i
      WHERE i.indrelid = r.conrelid
        AND i.indisvalid AND i.indisready
        AND i.indpred IS NULL
        AND i.indnkeyatts >= cardinality(r.conkey)
        AND (
          SELECT array_agg(k.attnum ORDER BY k.ord)
          FROM unnest(i.indkey::smallint[]) WITH ORDINALITY k(attnum, ord)
          WHERE k.ord <= cardinality(r.conkey)
        ) = r.conkey
    ) THEN
      SELECT string_agg(format('%I', a.attname), ', ' ORDER BY k.ord)
      INTO cols
      FROM unnest(r.conkey) WITH ORDINALITY k(attnum, ord)
      JOIN pg_attribute a
        ON a.attrelid = r.conrelid AND a.attnum = k.attnum;

      idx_name := left(r.relname, 35) || '_' ||
                  substr(md5(r.conname), 1, 10) || '_fk_idx';

      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON %I.%I (%s)',
        idx_name, r.nspname, r.relname, cols
      );
    END IF;
  END LOOP;
END $$;
