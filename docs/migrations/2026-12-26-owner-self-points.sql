-- Selected security fix, 26 Dec 2026.
-- An owner cannot increase the manual points balance on their own mobile number.
-- Existing balances, reductions and adjustments for other guests are unchanged.
CREATE OR REPLACE FUNCTION public.guard_customer_points_adjustment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  key text;
  keys text[];
  admin boolean;
  own_guest boolean;
  new_points numeric := 0;
  old_points numeric := 0;
BEGIN
  IF NEW.kind <> 'customer' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  admin := public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]);
  IF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN
    SELECT EXISTS (
      SELECT 1 FROM public.staff_logins sl
      WHERE sl.restaurant_id = NEW.restaurant_id AND sl.user_id = auth.uid()
        AND coalesce(sl.whatsapp, '') <> ''
        AND right(regexp_replace(sl.whatsapp, '\D', '', 'g'), 10) = right(regexp_replace(NEW.record_id, '\D', '', 'g'), 10)
    ) INTO own_guest;
    IF own_guest THEN
      IF coalesce(NEW.payload->>'pointsAdjustment', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
        new_points := (NEW.payload->>'pointsAdjustment')::numeric;
      END IF;
      IF TG_OP = 'UPDATE' AND (NEW.payload->'pointsAdjustment') IS DISTINCT FROM (OLD.payload->'pointsAdjustment') THEN
        IF coalesce(OLD.payload->>'pointsAdjustment', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
          old_points := (OLD.payload->>'pointsAdjustment')::numeric;
        END IF;
        IF new_points > old_points THEN
          NEW.payload := CASE WHEN OLD.payload ? 'pointsAdjustment'
            THEN jsonb_set(NEW.payload, ARRAY['pointsAdjustment'], OLD.payload->'pointsAdjustment')
            ELSE NEW.payload - 'pointsAdjustment' END;
        END IF;
      ELSIF TG_OP = 'INSERT' AND new_points > 0 THEN
        NEW.payload := NEW.payload - 'pointsAdjustment';
      END IF;
    END IF;
    RETURN NEW;
  ELSIF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['manager']::public.restaurant_role[])
    AND NOT EXISTS (SELECT 1 FROM public.staff_logins sl
      WHERE sl.restaurant_id = NEW.restaurant_id AND coalesce(sl.whatsapp, '') <> ''
        AND right(regexp_replace(sl.whatsapp, '\D', '', 'g'), 10) = right(regexp_replace(NEW.record_id, '\D', '', 'g'), 10)) THEN
    keys := ARRAY['pointsAdjustment', 'discountPct'];
  ELSIF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['manager']::public.restaurant_role[]) THEN
    keys := ARRAY['pointsAdjustment', 'discountPct', 'priority'];
  ELSE
    keys := ARRAY['pointsAdjustment', 'discountPct', 'priority', 'pointsApproved'];
  END IF;
  FOREACH key IN ARRAY keys LOOP
    IF TG_OP = 'UPDATE' AND (NEW.payload -> key) IS DISTINCT FROM (OLD.payload -> key) THEN
      NEW.payload := CASE WHEN OLD.payload ? key THEN jsonb_set(NEW.payload, ARRAY[key], OLD.payload -> key) ELSE NEW.payload - key END;
    ELSIF TG_OP = 'INSERT' AND NEW.payload ? key THEN
      NEW.payload := NEW.payload - key;
    END IF;
  END LOOP;
  IF TG_OP = 'INSERT' AND NOT admin THEN
    NEW.payload := jsonb_set(NEW.payload, '{pointsApproved}', 'false'::jsonb, true);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_customer_points_adjustment() FROM PUBLIC, anon, authenticated;
