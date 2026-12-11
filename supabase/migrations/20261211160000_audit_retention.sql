-- Free-tier storage: the audit log is the largest table (~850 bytes a row with
-- indexes, ~5k rows a month at a busy outlet). Keep 90 days of history.
-- No pg_cron on the free tier, so pruning rides on new audit rows: roughly one
-- insert in 200 clears up to 1,000 expired rows for that outlet, which outpaces
-- what any single outlet writes in a day and costs nothing when there is nothing to clear.
CREATE OR REPLACE FUNCTION public.prune_restaurant_audit_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF random() < 0.005 THEN
    DELETE FROM public.restaurant_audit_log
     WHERE id IN (SELECT id FROM public.restaurant_audit_log
                   WHERE restaurant_id = NEW.restaurant_id AND at < now() - interval '90 days'
                   ORDER BY at LIMIT 1000);
  END IF;
  RETURN NULL;
END $function$;

REVOKE ALL ON FUNCTION public.prune_restaurant_audit_log() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prune_audit_log ON public.restaurant_audit_log;
CREATE TRIGGER prune_audit_log AFTER INSERT ON public.restaurant_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.prune_restaurant_audit_log();
