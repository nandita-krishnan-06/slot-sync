-- Empties every table in the app schema before a data restore (Task 035c).
-- Run as slotsync_migrator, inside the restore's single transaction, so a
-- failed restore leaves the data as it was. See docs/reference/deploy.md.
DO $$ BEGIN
  EXECUTE (SELECT 'TRUNCATE ' || string_agg(format('app.%I', tablename), ', ') || ' CASCADE'
           FROM pg_tables WHERE schemaname = 'app');
END $$;
