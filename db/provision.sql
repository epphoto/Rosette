-- Run with psql as the Supabase database administrator, from the repository.
\set ON_ERROR_STOP on
BEGIN;
CREATE SCHEMA IF NOT EXISTS frameport;
REVOKE ALL ON SCHEMA frameport FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frameport_app') THEN
    CREATE ROLE frameport_app LOGIN;
  END IF;
END $$;
SET LOCAL search_path TO frameport;
\ir schema.sql
GRANT USAGE ON SCHEMA frameport TO frameport_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA frameport TO frameport_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA frameport GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO frameport_app;
ALTER ROLE frameport_app SET search_path TO frameport;
COMMIT;
\password frameport_app
