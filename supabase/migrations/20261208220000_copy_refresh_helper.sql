-- Lets the one-time data copy be repeated from scratch if the counters made sales between the first
-- copy and the switch. Server key only; removed by _migration_finish together with the other helpers.
CREATE OR REPLACE FUNCTION public._migration_reset() RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF pg_catalog.to_regprocedure('public._migration_import(text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'The copy is already finished; this database is live.';
  END IF;
  EXECUTE (SELECT 'TRUNCATE ' || string_agg(format('public.%I', tablename), ', ') FROM pg_catalog.pg_tables WHERE schemaname = 'public');
  RETURN 'emptied';
END;
$function$;

CREATE OR REPLACE FUNCTION public._migration_finish() RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  PERFORM setval('public.account_events_id_seq', GREATEST((SELECT COALESCE(max(id), 0) FROM public.account_events), 1));
  PERFORM setval('public.restaurant_audit_log_id_seq', GREATEST((SELECT COALESCE(max(id), 0) FROM public.restaurant_audit_log), 1));
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgname = 'on_auth_user_created_restaurant_records') THEN
    CREATE TRIGGER on_auth_user_created_restaurant_records AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_restaurant_user_records();
  END IF;
  DROP FUNCTION IF EXISTS public._migration_reset();
  DROP FUNCTION public._migration_import(text, jsonb);
  DROP FUNCTION public._migration_finish();
  RETURN 'done';
END;
$function$;

REVOKE ALL ON FUNCTION public._migration_reset() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._migration_finish() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._migration_reset() TO service_role;
GRANT EXECUTE ON FUNCTION public._migration_finish() TO service_role;
NOTIFY pgrst, 'reload schema';
