-- Supabase → SQL Editor version of db/provision.sql (no psql needed).
-- 1. Replace CHANGE_ME below with a long random password for the app's database role (letters and numbers only).
-- 2. Paste everything into Supabase → SQL Editor and press Run. Keep the password: it goes into DATABASE_URL.
-- Creates the private schema and the app's restricted role; the tables come from `npm run migrate` afterwards.
BEGIN;
CREATE SCHEMA IF NOT EXISTS frameport;
REVOKE ALL ON SCHEMA frameport FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frameport_app') THEN
    CREATE ROLE frameport_app LOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA frameport TO frameport_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA frameport TO frameport_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA frameport GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO frameport_app;
ALTER ROLE frameport_app SET search_path TO frameport;
ALTER ROLE frameport_app PASSWORD 'CHANGE_ME';
COMMIT;
