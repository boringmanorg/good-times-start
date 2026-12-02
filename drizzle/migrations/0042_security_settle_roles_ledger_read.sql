CREATE OR REPLACE FUNCTION public.guard_settle_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE uid uuid := auth.uid(); was_settled boolean := false;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR coalesce(NEW.payload->>'status','') <> 'settled' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN was_settled := coalesce(OLD.payload->>'status','') = 'settled'; END IF;
  IF was_settled THEN RETURN NEW; END IF;
  IF is_platform_admin() THEN RETURN NEW; END IF;
  IF NOT has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner, a manager or a cashier can settle bills';
  END IF;
  IF jsonb_typeof(NEW.payload->'payments') = 'array' AND jsonb_array_length(NEW.payload->'payments') = 0
     AND NOT has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner or a manager can close a no-charge bill';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_settle_role() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS restaurant_records_settle_role ON public.restaurant_records;
CREATE TRIGGER restaurant_records_settle_role BEFORE INSERT OR UPDATE ON public.restaurant_records
FOR EACH ROW WHEN (NEW.kind = 'order') EXECUTE FUNCTION public.guard_settle_role();

DROP POLICY IF EXISTS "members read records while live; owners after expiry" ON public.restaurant_records;
CREATE POLICY "members read records while live; owners after expiry" ON public.restaurant_records FOR SELECT TO authenticated
USING (restaurant_id IN (SELECT public.readable_restaurant_ids())
  AND (kind <> 'ledger' OR public.is_restaurant_admin_of(restaurant_id)));