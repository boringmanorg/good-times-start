DROP POLICY IF EXISTS "staff read guest orders" ON public.guest_orders;
CREATE POLICY "staff read guest orders" ON public.guest_orders FOR SELECT TO authenticated
USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::public.restaurant_role[]));

CREATE OR REPLACE FUNCTION public.guard_customer_points_adjustment()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE
  _key text;
  _keys text[];
BEGIN
  IF NEW.kind <> 'customer' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN
    RETURN NEW;
  ELSIF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['manager']::public.restaurant_role[]) THEN
    _keys := ARRAY['pointsAdjustment'];
  ELSE
    _keys := ARRAY['pointsAdjustment', 'discountPct', 'priority'];
  END IF;
  FOREACH _key IN ARRAY _keys LOOP
    IF TG_OP = 'UPDATE' AND (NEW.payload -> _key) IS DISTINCT FROM (OLD.payload -> _key) THEN
      NEW.payload := CASE WHEN OLD.payload ? _key THEN jsonb_set(NEW.payload, ARRAY[_key], OLD.payload -> _key) ELSE NEW.payload - _key END;
    ELSIF TG_OP = 'INSERT' AND NEW.payload ? _key THEN
      NEW.payload := NEW.payload - _key;
    END IF;
  END LOOP;
  RETURN NEW;
END $function$;