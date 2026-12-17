-- 17 Dec 2026. Six selected access-control findings; no business records are changed.
--
-- * Offline numbers belong to the signed-in login's own active designated terminal.
-- * Account ownership requires a current owner membership, not only accounts.owner_id.
-- * Dashboard and dish-costing reads can require a fresh cloud approval tied to the caller.

CREATE OR REPLACE FUNCTION public.claim_offline_number(_restaurant_id uuid, _series text, _request_id uuid, _number bigint, _device text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  existing bigint;
  last_seq bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier']::public.restaurant_role[]) THEN
    RAISE EXCEPTION 'Restaurant membership required.' USING ERRCODE = '42501';
  END IF;
  IF _series NOT IN ('POS', 'KOT') OR _request_id IS NULL OR _number IS NULL OR _number < 1 THEN
    RAISE EXCEPTION 'Invalid numbering request.';
  END IF;
  -- A route alone is not authority: the terminal must currently belong to this caller and be active.
  IF NOT EXISTS (
    SELECT 1
    FROM public.counter_print_routes r
    JOIN public.terminals t ON t.restaurant_id = r.restaurant_id AND t.device_id = r.device_id
    WHERE r.restaurant_id = _restaurant_id AND r.device_id = _device
      AND t.user_id = auth.uid() AND t.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only your own active designated counter can number bills offline.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_restaurant_id::text || ':' || _series || ':offline', 0));

  SELECT sequence_number INTO existing FROM public.restaurant_number_allocations
   WHERE restaurant_id = _restaurant_id AND series = _series AND request_id = _request_id;
  IF existing IS NOT NULL THEN
    RETURN _series || '/' || lpad(existing::text, greatest(4, length(existing::text)), '0');
  END IF;

  SELECT last_sequence INTO last_seq FROM public.restaurant_number_sequences
   WHERE restaurant_id = _restaurant_id AND series = _series FOR UPDATE;
  IF coalesce(last_seq, 0) + 1 <> _number
     OR EXISTS (SELECT 1 FROM public.restaurant_number_allocations WHERE restaurant_id = _restaurant_id AND series = _series AND sequence_number = _number) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.restaurant_number_sequences AS seq (restaurant_id, series, last_sequence)
  VALUES (_restaurant_id, _series, _number)
  ON CONFLICT (restaurant_id, series) DO UPDATE SET last_sequence = _number, updated_at = clock_timestamp();
  INSERT INTO public.restaurant_number_allocations (restaurant_id, series, request_id, sequence_number)
  VALUES (_restaurant_id, _series, _request_id, _number);
  RETURN _series || '/' || lpad(_number::text, greatest(4, length(_number::text)), '0');
END;
$function$;

-- accounts.owner_id records who created the business; it is not a substitute for current access.
CREATE OR REPLACE FUNCTION public.is_account_owner(_account uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM restaurants r
    JOIN restaurant_members m ON m.restaurant_id = r.id
    WHERE r.account_id = _account AND m.user_id = auth.uid() AND m.role = 'owner'
  )
$function$;

-- Screen approvals use the same short-lived, caller-bound approval records as money controls.
CREATE OR REPLACE FUNCTION public.approve_admin_action(_restaurant uuid, _code text, _purpose text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE new_id uuid;
BEGIN
  IF _purpose NOT IN ('discount', 'kot_edit', 'points', 'dashboard', 'costing') THEN
    RAISE EXCEPTION 'Unknown approval' USING ERRCODE = '22023';
  END IF;
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can ask for this approval' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose)
  VALUES (_restaurant, auth.uid(), _purpose) RETURNING id INTO new_id;
  RETURN new_id;
END $function$;

-- Return the records needed by an approved screen. The browser cannot turn its gate state into
-- data: a valid, recent approval belonging to this auth user is checked again here on every read.
CREATE OR REPLACE FUNCTION public.approved_staff_records(_approval uuid, _from_ms bigint, _to_ms bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  a public.settle_approvals;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR _approval IS NULL THEN
    RAISE EXCEPTION 'Admin approval required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.settle_approvals
   WHERE id = _approval AND user_id = auth.uid()
     AND purpose IN ('dashboard', 'costing') AND bill_key IS NULL
     AND created_at > now() - interval '14 minutes';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Admin approval required or expired.' USING ERRCODE = '42501';
  END IF;
  IF _from_ms IS NULL OR _to_ms IS NULL OR _from_ms < 0 OR _to_ms <= _from_ms
     OR _to_ms - _from_ms > 31622400000::bigint THEN
    RAISE EXCEPTION 'Invalid reporting period.' USING ERRCODE = '22023';
  END IF;

  WITH approved_orders AS (
    SELECT payload FROM public.restaurant_records
    WHERE restaurant_id = a.restaurant_id AND kind = 'order' AND NOT deleted
      AND (
        payload->>'status' = 'held'
        OR (
          CASE
            WHEN payload->>'settledAt' ~ '^[0-9]+$' THEN (payload->>'settledAt')::bigint
            WHEN payload->>'createdAt' ~ '^[0-9]+$' THEN (payload->>'createdAt')::bigint
            ELSE 0
          END
        ) >= _from_ms
        AND (
          CASE
            WHEN payload->>'settledAt' ~ '^[0-9]+$' THEN (payload->>'settledAt')::bigint
            WHEN payload->>'createdAt' ~ '^[0-9]+$' THEN (payload->>'createdAt')::bigint
            ELSE 0
          END
        ) < _to_ms
      )
  ), approved_kots AS (
    SELECT r.payload FROM public.restaurant_records r
    WHERE r.restaurant_id = a.restaurant_id AND r.kind = 'kot' AND NOT r.deleted
      AND (
        (
          CASE WHEN r.payload->>'createdAt' ~ '^[0-9]+$' THEN (r.payload->>'createdAt')::bigint ELSE 0 END
        ) >= _from_ms
        AND (
          CASE WHEN r.payload->>'createdAt' ~ '^[0-9]+$' THEN (r.payload->>'createdAt')::bigint ELSE 0 END
        ) < _to_ms
        OR r.payload->>'orderUid' IN (SELECT payload->>'uid' FROM approved_orders WHERE payload->>'status' = 'held')
      )
  ), approved_stock AS (
    SELECT payload FROM public.restaurant_records
    WHERE restaurant_id = a.restaurant_id AND kind = 'stock_entry' AND NOT deleted
      AND (CASE WHEN payload->>'at' ~ '^[0-9]+$' THEN (payload->>'at')::bigint ELSE 0 END) >= _from_ms
      AND (CASE WHEN payload->>'at' ~ '^[0-9]+$' THEN (payload->>'at')::bigint ELSE 0 END) < _to_ms
  )
  SELECT jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(payload) FROM approved_orders), '[]'::jsonb),
    'kots', coalesce((SELECT jsonb_agg(payload) FROM approved_kots), '[]'::jsonb),
    'stock', coalesce((SELECT jsonb_agg(payload) FROM approved_stock), '[]'::jsonb),
    'menu', CASE WHEN a.purpose = 'costing' THEN coalesce((
      SELECT jsonb_agg(payload) FROM public.restaurant_records
      WHERE restaurant_id = a.restaurant_id AND kind = 'menu' AND NOT deleted
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'materials', CASE WHEN a.purpose = 'costing' THEN coalesce((
      SELECT jsonb_agg(payload) FROM public.restaurant_records
      WHERE restaurant_id = a.restaurant_id AND kind = 'material' AND NOT deleted
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  ) INTO result;
  RETURN result;
END;
$function$;

REVOKE ALL ON FUNCTION public.approved_staff_records(uuid, bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approved_staff_records(uuid, bigint, bigint) TO authenticated, service_role;
