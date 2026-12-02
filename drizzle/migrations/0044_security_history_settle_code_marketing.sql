-- 1) Older sales history: owners and managers only.
CREATE OR REPLACE FUNCTION public.admin_restaurant_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.restaurant_id FROM public.restaurant_members m
  WHERE m.user_id = auth.uid() AND m.role IN ('owner','manager')
$$;
REVOKE EXECUTE ON FUNCTION public.admin_restaurant_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_restaurant_ids() TO authenticated, service_role;

DROP POLICY IF EXISTS "members read records while live; owners after expiry" ON public.restaurant_records;
CREATE POLICY "members read records while live; owners after expiry" ON public.restaurant_records
FOR SELECT TO authenticated
USING (
  restaurant_id IN (SELECT public.readable_restaurant_ids())
  AND (
    restaurant_id IN (SELECT public.admin_restaurant_ids())
    OR kind NOT IN ('ledger','day_close','order','stock_entry')
    OR (kind = 'order' AND (coalesce(payload->>'status','') NOT IN ('settled','cancelled','void')
                            OR updated_at > now() - interval '36 hours'))
    OR (kind = 'stock_entry' AND updated_at > now() - interval '3 days')
  )
);

DROP POLICY IF EXISTS "Members read bill payments" ON public.bill_payments;
CREATE POLICY "Members read bill payments" ON public.bill_payments
FOR SELECT TO authenticated
USING (
  restaurant_id IN (SELECT public.admin_restaurant_ids())
  OR (is_restaurant_member(restaurant_id) AND created_at > now() - interval '36 hours')
);

-- 2) Marketing settings: not readable directly; only through a plan-checked function.
REVOKE SELECT ON public.restaurants FROM authenticated, anon;
GRANT SELECT (id, name, created_by, created_at, account_id, slug, city, ordering, branding, launched_at)
  ON public.restaurants TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.restaurant_marketing(_restaurant uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  SELECT account_id, marketing INTO r FROM public.restaurants WHERE id = _restaurant;
  IF NOT FOUND OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner or a manager can open marketing settings' USING ERRCODE = '42501';
  END IF;
  IF NOT public.account_feature(r.account_id, 'marketing') THEN
    RAISE EXCEPTION 'Marketing is not part of this outlet''s plan' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce(r.marketing, '{}'::jsonb);
END $$;
REVOKE EXECUTE ON FUNCTION public.restaurant_marketing(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.restaurant_marketing(uuid) TO authenticated, service_role;

-- 3) Settling with the admin code: checked in the cloud.
CREATE TABLE public.settle_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  bill_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX settle_approvals_restaurant_idx ON public.settle_approvals (restaurant_id, user_id, created_at DESC);
GRANT ALL ON public.settle_approvals TO service_role;
ALTER TABLE public.settle_approvals ENABLE ROW LEVEL SECURITY;
-- No client policies: written only by approve_settlement and read by the settle guard.

CREATE OR REPLACE FUNCTION public.approve_settlement(_restaurant uuid, _code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s bigint; new_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner, a manager or a cashier can settle bills' USING ERRCODE = '42501';
  END IF;
  s := public.admin_code_step(_restaurant, coalesce(_code, ''));
  IF s IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id) VALUES (_restaurant, auth.uid()) RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.approve_settlement(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.approve_settlement(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_settle_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE uid uuid := auth.uid(); was_settled boolean := false; mode text; appr uuid; key text; at_ms numeric;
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
  IF has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;

  -- Cashier: a real, current sale (loyalty points come from these bills).
  IF jsonb_typeof(NEW.payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.payload->'lines') = 0 THEN
    RAISE EXCEPTION 'A settled bill needs at least one item' USING ERRCODE = '23514';
  END IF;
  IF coalesce(NEW.payload->>'settledAt','') ~ '^[0-9]+(\.[0-9]+)?$' THEN
    at_ms := (NEW.payload->>'settledAt')::numeric;
    IF at_ms < extract(epoch FROM now()) * 1000 - 72 * 3600 * 1000 OR at_ms > extract(epoch FROM now()) * 1000 + 3600 * 1000 THEN
      RAISE EXCEPTION 'A cashier can only settle bills dated today' USING ERRCODE = '23514';
    END IF;
  END IF;

  -- The admin's Settings → Roles choice for Reception.
  SELECT payload #>> '{rolePolicy,cashier,actions,settle}' INTO mode FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  IF mode = 'off' THEN RAISE EXCEPTION 'Settling bills is switched off for Reception'; END IF;
  IF mode = 'pin' THEN
    key := coalesce(nullif(NEW.payload->>'splitOf',''), NEW.record_id);
    SELECT a.id INTO appr FROM settle_approvals a
     WHERE a.id::text = NEW.payload->>'settleApproval'
       AND a.restaurant_id = NEW.restaurant_id AND a.user_id = uid
       AND a.created_at > now() - interval '15 minutes'
       AND (a.bill_key IS NULL OR a.bill_key = key)
     FOR UPDATE;
    IF appr IS NULL THEN
      RAISE EXCEPTION 'Settling this bill needs the admin code, checked online' USING ERRCODE = '42501';
    END IF;
    UPDATE settle_approvals SET bill_key = key WHERE id = appr AND bill_key IS NULL;
  END IF;
  RETURN NEW;
END $function$;

-- 4) Official bill numbers only for staff who bill (not the kitchen).
CREATE OR REPLACE FUNCTION public.allocate_restaurant_number(_restaurant_id uuid, _series text, _request_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  allocated bigint;
  current_max bigint := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant_id) THEN
    RAISE EXCEPTION 'Restaurant membership required to allocate a number.' USING ERRCODE = '42501';
  END IF;
  IF _series IS NULL OR _series NOT IN ('POS', 'KOT', 'STAY') OR _request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid numbering request.';
  END IF;
  IF _series = 'POS' AND NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can take an official bill number.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(_restaurant_id::text || ':' || _series || ':' || _request_id::text, 0)
  );

  SELECT sequence_number INTO allocated
  FROM public.restaurant_number_allocations
  WHERE restaurant_id = _restaurant_id AND series = _series AND request_id = _request_id;
  IF allocated IS NOT NULL THEN
    RETURN _series || '/' || lpad(allocated::text, greatest(4, length(allocated::text)), '0');
  END IF;

  IF _series = 'POS' THEN
    SELECT coalesce(max((regexp_match(payload->>'billNo', '([0-9]+)$'))[1]::bigint), 0)
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'order' AND NOT deleted
      AND coalesce(payload->>'billNo', '') ~ '[0-9]+$'
      AND coalesce(payload->>'tableLabel', '') <> 'QAF1'
      AND coalesce(payload->>'tableId', '') <> 'QAF1'
      AND lower(coalesce(payload->>'tableSection', '')) <> 'floor verification';
  ELSIF _series = 'STAY' THEN
    IF NOT public.account_feature((SELECT account_id FROM restaurants WHERE id = _restaurant_id), 'pms') THEN
      RAISE EXCEPTION 'The front desk isn''t switched on for this property.' USING ERRCODE = '42501';
    END IF;
    SELECT coalesce(max((regexp_match(payload #>> '{invoice,no}', '([0-9]+)$'))[1]::bigint), 0)
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'stay' AND NOT deleted
      AND coalesce(payload #>> '{invoice,no}', '') ~ '[0-9]+$';
  ELSE
    SELECT greatest(
      coalesce(max((regexp_match(payload->>'kotNo', '([0-9]+)$'))[1]::bigint), 0),
      count(DISTINCT coalesce(payload->>'submissionId',
        'legacy:' || coalesce(payload->>'orderUid', '') || ':' || coalesce(payload->>'createdAt', '')))
    )
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'kot' AND NOT deleted
      AND coalesce(payload->>'tableLabel', '') <> 'QAF1'
      AND coalesce(payload->>'tableId', '') <> 'QAF1'
      AND lower(coalesce(payload->>'tableSection', '')) <> 'floor verification';
  END IF;

  INSERT INTO public.restaurant_number_sequences AS seq
    (restaurant_id, series, last_sequence)
  VALUES (_restaurant_id, _series, current_max + 1)
  ON CONFLICT (restaurant_id, series)
  DO UPDATE SET
    last_sequence = greatest(seq.last_sequence, current_max) + 1,
    updated_at = clock_timestamp()
  RETURNING last_sequence INTO allocated;

  INSERT INTO public.restaurant_number_allocations
    (restaurant_id, series, request_id, sequence_number)
  VALUES (_restaurant_id, _series, _request_id, allocated);

  RETURN _series || '/' || lpad(allocated::text, greatest(4, length(allocated::text)), '0');
END;
$function$;