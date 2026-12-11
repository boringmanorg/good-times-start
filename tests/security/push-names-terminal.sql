-- Stand-ins, then the migration, then the cases. Run on a throwaway PostgreSQL.
\set ON_ERROR_STOP on
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
CREATE FUNCTION public.is_restaurant_member(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.terminal_is_blocked(_r uuid, _d text) RETURNS boolean LANGUAGE sql AS $$ SELECT _d = 'blocked-device-0001' $$;
\i supabase/migrations/20261211060000_push_names_its_terminal.sql
CREATE FUNCTION pg_temp.refused(q text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN insufficient_privilege THEN RETURN true; END $$;
DO $$
DECLARE r uuid := gen_random_uuid();
BEGIN
  ASSERT pg_temp.refused(format('SELECT public.push_restaurant_records(%L, ''[]'')', r)), 'direct push must be refused';
  ASSERT pg_temp.refused(format('SELECT public.push_restaurant_records_from(%L, ''[]'', NULL)', r)), 'no device must be refused';
  ASSERT pg_temp.refused(format('SELECT public.push_restaurant_records_from(%L, ''[]'', ''BAD'')', r)), 'bad device must be refused';
  ASSERT pg_temp.refused(format('SELECT public.push_restaurant_records_from(%L, ''[]'', ''blocked-device-0001'')', r)), 'blocked device must be refused';
  ASSERT public.push_restaurant_records_from(r, '[]', 'active-device-0001') = '[]'::jsonb, 'active device must pass';
  RAISE NOTICE 'push-names-terminal: 5 cases pass';
END $$;
-- The terminal name must not leak into a later direct call in a new transaction.
DO $$ BEGIN ASSERT pg_temp.refused(format('SELECT public.push_restaurant_records(%L, ''[]'')', gen_random_uuid())), 'direct push after a named one'; END $$;
