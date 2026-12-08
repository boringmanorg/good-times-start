-- Loyalty value is derived by Cloud, not by the browser:
-- * a manager-settled bill still counts as a visit but never mints points;
-- * the server-stamped eligibility cannot be changed after settlement;
-- * a points tender is limited to the guest's eligible, unspent balance.
-- Existing bills without the stamp keep their current loyalty treatment.

CREATE OR REPLACE FUNCTION public.loyalty_phone(raw text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN length(d) >= 10 THEN right(d, 10) END
  FROM (SELECT regexp_replace(coalesce(raw, ''), '[^0-9]', '', 'g') AS d) s
$$;
REVOKE ALL ON FUNCTION public.loyalty_phone(text) FROM PUBLIC, anon, authenticated;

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

  -- Serialize redemptions for one guest. Two counters cannot spend the same balance.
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

    -- The first five visits qualify the guest but do not themselves earn.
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
  _guest text; _available integer;
BEGIN
  IF NEW.kind <> 'order' THEN RETURN NEW; END IF;

  -- Once settled, neither the browser nor a later correction can rewrite the stamp.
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

  IF _uid IS NOT NULL AND NOT public.is_platform_admin() THEN
    -- Owners can already adjust points directly. Manager-entered sales do not mint value.
    IF public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['manager']::public.restaurant_role[])
       AND NOT public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['owner']::public.restaurant_role[]) THEN
      _eligible := false;
    END IF;
    NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', to_jsonb(_eligible), true);
  ELSIF NOT NEW.payload ? 'loyaltyEligible' THEN
    NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', 'true'::jsonb, true);
  END IF;

  SELECT coalesce(sum((p->>'amount')::numeric), 0) INTO _points
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.payload->'payments') = 'array'
                                   THEN NEW.payload->'payments' ELSE '[]'::jsonb END) p
   WHERE p->>'mode' = 'points' AND coalesce(p->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$';
  IF _points <= 0 THEN RETURN NEW; END IF;

  _guest := public.loyalty_phone(NEW.payload #>> '{customer,phone}');
  IF _guest IS NULL THEN
    RAISE EXCEPTION 'A loyalty-points payment needs the guest mobile number' USING ERRCODE = '23514';
  END IF;
  _available := public.loyalty_balance(NEW.restaurant_id, _guest, NEW.record_id);
  IF _points > _available THEN
    RAISE EXCEPTION 'The guest has % points to spend', _available USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_loyalty_points() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_loyalty_points ON public.restaurant_records;
CREATE TRIGGER guard_loyalty_points BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_loyalty_points();
