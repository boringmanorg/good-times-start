-- Selected security fixes, 24 Dec 2026.
-- Existing guests, bills and points balances keep their current treatment.

-- Operational settings may sync for offline billing, but legacy admin credentials never may.
CREATE OR REPLACE FUNCTION public.strip_settings_admin_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.kind = 'settings' THEN
    NEW.payload := NEW.payload - 'adminCode' - 'adminPin';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.strip_settings_admin_code() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_strip_settings_admin_code ON public.restaurant_records;
CREATE TRIGGER a_strip_settings_admin_code BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW EXECUTE FUNCTION public.strip_settings_admin_code();
UPDATE public.restaurant_records SET payload = payload - 'adminCode' - 'adminPin', updated_at = now()
WHERE kind = 'settings' AND (payload ? 'adminCode' OR payload ? 'adminPin');

-- A counter-added guest starts with points off. Only an owner/manager can turn them on.
CREATE OR REPLACE FUNCTION public.guard_customer_points_adjustment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  key text;
  keys text[];
  admin boolean;
BEGIN
  IF NEW.kind <> 'customer' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  admin := public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]);
  IF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN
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

CREATE OR REPLACE FUNCTION public.loyalty_balance(_restaurant uuid, _guest text, _exclude_order text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _customer jsonb; _settings jsonb; _order jsonb; _line jsonb;
  _pct numeric := 0; _adjustment numeric := 0;
  _earned numeric := 0; _redeemed numeric := 0;
  _visits integer := 0; _valid boolean; _sum numeric; _subtotal numeric;
  _qty numeric; _received numeric; _total numeric; _value numeric;
BEGIN
  IF coalesce(_guest, '') !~ '^[0-9]{10}$' THEN RETURN 0; END IF;
  SELECT r.payload INTO _customer FROM public.restaurant_records r
   WHERE r.restaurant_id = _restaurant AND r.kind = 'customer' AND r.record_id = _guest AND NOT r.deleted
   ORDER BY r.updated_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF coalesce(_customer->>'pointsAdjustment', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    _adjustment := (_customer->>'pointsAdjustment')::numeric;
  END IF;
  SELECT r.payload INTO _settings FROM public.restaurant_records r
   WHERE r.restaurant_id = _restaurant AND r.kind = 'settings' AND NOT r.deleted
   ORDER BY r.updated_at DESC LIMIT 1;
  IF coalesce(_settings->>'loyaltyPct', '') ~ '^[0-9]+(\.[0-9]+)?$' THEN
    _pct := (_settings->>'loyaltyPct')::numeric;
  END IF;
  -- Approval controls earned points only; an owner's manual adjustment remains usable.
  IF _customer->>'pointsApproved' = 'false' THEN _pct := 0; END IF;
  FOR _order IN
    SELECT r.payload FROM public.restaurant_records r
     WHERE r.restaurant_id = _restaurant AND r.kind = 'order' AND NOT r.deleted
       AND r.record_id IS DISTINCT FROM _exclude_order
       AND r.payload->>'status' = 'settled'
       AND public.loyalty_phone(r.payload #>> '{customer,phone}') = _guest
     ORDER BY CASE WHEN coalesce(r.payload->>'createdAt', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
                   THEN (r.payload->>'createdAt')::numeric ELSE 0 END, r.record_id
  LOOP
    SELECT coalesce(sum((p->>'amount')::numeric), 0) INTO _sum
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_order->'payments') = 'array'
                                     THEN _order->'payments' ELSE '[]'::jsonb END) p
     WHERE p->>'mode' = 'points' AND coalesce(p->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$';
    _redeemed := _redeemed + _sum;
    _valid := coalesce(_order->>'billNo', '') <> ''
      AND _order->>'loyaltyEligible' IS DISTINCT FROM 'false'
      AND jsonb_typeof(_order->'lines') = 'array'
      AND jsonb_array_length(_order->'lines') > 0
      AND coalesce(_order->>'subtotal', '') ~ '^-?[0-9]+(\.[0-9]+)?$';
    _sum := 0;
    IF _valid THEN
      FOR _line IN SELECT * FROM jsonb_array_elements(_order->'lines') LOOP
        IF coalesce(_line->>'qty', '') !~ '^[0-9]+(\.[0-9]+)?$'
           OR coalesce(_line->>'price', '') !~ '^[0-9]+(\.[0-9]+)?$' THEN
          _valid := false; EXIT;
        END IF;
        _qty := (_line->>'qty')::numeric;
        IF _qty <= 0 OR _qty > 999 THEN _valid := false; EXIT; END IF;
        _sum := _sum + _qty * (_line->>'price')::numeric;
      END LOOP;
      _subtotal := (_order->>'subtotal')::numeric;
      _valid := _valid AND abs(_subtotal - _sum) <= 1;
    END IF;
    IF _visits >= 5 AND _valid AND coalesce(_order->>'total', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
      SELECT coalesce(sum((p->>'amount')::numeric), 0) INTO _received
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_order->'payments') = 'array'
                                       THEN _order->'payments' ELSE '[]'::jsonb END) p
       WHERE p->>'mode' IN ('cash', 'upi', 'card', 'wallet')
         AND coalesce(p->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$';
      _total := (_order->>'total')::numeric;
      IF coalesce(_order->>'taxable', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
        _value := (_order->>'taxable')::numeric;
      ELSE
        _value := greatest(0, _subtotal - CASE WHEN coalesce(_order->>'discountAmt', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
                                               THEN (_order->>'discountAmt')::numeric ELSE 0 END);
      END IF;
      _earned := _earned + floor(greatest(0, least(_value, _total, _received)) * _pct / 100);
    END IF;
    _visits := _visits + 1;
  END LOOP;
  RETURN greatest(0, floor(_earned - _redeemed + _adjustment))::integer;
END $fn$;
REVOKE ALL ON FUNCTION public.loyalty_balance(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_loyalty_points()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid uuid := auth.uid(); _eligible boolean := true; _points numeric := 0;
  _guest text; _available integer; _staff boolean := false; _customer jsonb;
BEGIN
  IF NEW.kind <> 'order' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.payload->>'status' = 'settled' THEN
    IF OLD.payload ? 'loyaltyEligible' THEN
      NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', OLD.payload->'loyaltyEligible', true);
    ELSE
      NEW.payload := NEW.payload - 'loyaltyEligible';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.payload->>'status' IS DISTINCT FROM 'settled' THEN
    NEW.payload := NEW.payload - 'loyaltyEligible';
    RETURN NEW;
  END IF;
  _guest := public.loyalty_phone(NEW.payload #>> '{customer,phone}');
  IF _guest IS NOT NULL THEN
    SELECT r.payload INTO _customer FROM public.restaurant_records r
     WHERE r.restaurant_id = NEW.restaurant_id AND r.kind = 'customer' AND r.record_id = _guest AND NOT r.deleted
     ORDER BY r.updated_at DESC LIMIT 1;
    IF NOT FOUND OR _customer->>'pointsApproved' = 'false' THEN _eligible := false; END IF;
  END IF;
  IF _uid IS NOT NULL AND NOT public.is_platform_admin() THEN
    _staff := NOT public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['owner','manager']::public.restaurant_role[]);
    IF public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['manager']::public.restaurant_role[])
       AND NOT public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['owner']::public.restaurant_role[]) THEN
      _eligible := false;
    END IF;
    IF _guest IS NOT NULL AND EXISTS (SELECT 1 FROM public.staff_logins sl
         WHERE sl.restaurant_id = NEW.restaurant_id AND sl.role <> 'owner'
           AND public.loyalty_phone(sl.whatsapp) = _guest) THEN
      _eligible := false;
    END IF;
    NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', to_jsonb(_eligible), true);
  ELSIF NOT NEW.payload ? 'loyaltyEligible' THEN
    NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', to_jsonb(_eligible), true);
  END IF;
  SELECT coalesce(sum((p->>'amount')::numeric), 0) INTO _points
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.payload->'payments') = 'array'
                                   THEN NEW.payload->'payments' ELSE '[]'::jsonb END) p
    WHERE p->>'mode' = 'points' AND coalesce(p->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$';
  IF _points <= 0 THEN RETURN NEW; END IF;
  IF _guest IS NULL THEN
    RAISE EXCEPTION 'A loyalty-points payment needs the guest mobile number' USING ERRCODE = '23514';
  END IF;
  _available := public.loyalty_balance(NEW.restaurant_id, _guest, NEW.record_id);
  IF _points > _available THEN
    RAISE EXCEPTION 'The guest has % points to spend', _available USING ERRCODE = '23514';
  END IF;
  IF _staff AND NOT public.use_staff_approval(NEW.payload->>'pointsApproval', 'points', NEW.restaurant_id, _uid,
       coalesce(nullif(NEW.payload->>'splitOf', ''), NEW.record_id)) THEN
    RAISE EXCEPTION 'Paying with loyalty points needs the admin code, checked online' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_loyalty_points() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_loyalty_points ON public.restaurant_records;
CREATE TRIGGER guard_loyalty_points BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_loyalty_points();
