-- Selected findings, 20 Dec 2026. Deploy to the live external database, not the frozen Cloud copy.
-- Requires the 17 Dec selected-access migration first.
-- Staff activation is serialized with invitation creation using an account-row lock.
CREATE OR REPLACE FUNCTION public.guard_staff_activation_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE acc uuid; allowed integer; used integer;
BEGIN
  IF NOT NEW.active OR NEW.user_id IS NULL OR NEW.restaurant_id IS NULL THEN RETURN NEW; END IF;
  SELECT account_id INTO acc FROM public.restaurants WHERE id = NEW.restaurant_id;
  IF acc IS NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.accounts WHERE id = acc FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.restaurant_members m JOIN public.restaurants r ON r.id=m.restaurant_id
    WHERE r.account_id=acc AND m.user_id=NEW.user_id) THEN RETURN NEW; END IF;
  SELECT p.max_staff INTO allowed FROM public.accounts a JOIN public.plans p ON p.id=a.plan_id WHERE a.id=acc;
  SELECT (SELECT count(DISTINCT m.user_id) FROM public.restaurant_members m JOIN public.restaurants r ON r.id=m.restaurant_id WHERE r.account_id=acc)
       + (SELECT count(*) FROM public.restaurant_invites i JOIN public.restaurants r ON r.id=i.restaurant_id WHERE r.account_id=acc) INTO used;
  IF used >= coalesce(allowed,5) THEN RAISE EXCEPTION 'Your plan staff limit has been reached.' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_staff_activation_limit() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER a_staff_activation_limit BEFORE INSERT OR UPDATE ON public.staff_logins
FOR EACH ROW EXECUTE FUNCTION public.guard_staff_activation_limit();

CREATE OR REPLACE FUNCTION public.check_staff_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE acc uuid; allowed integer; used integer;
BEGIN
  SELECT account_id INTO acc FROM public.restaurants WHERE id=NEW.restaurant_id;
  IF acc IS NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.accounts WHERE id=acc FOR UPDATE;
  SELECT p.max_staff INTO allowed FROM public.accounts a JOIN public.plans p ON p.id=a.plan_id WHERE a.id=acc;
  SELECT (SELECT count(DISTINCT m.user_id) FROM public.restaurant_members m JOIN public.restaurants r ON r.id=m.restaurant_id WHERE r.account_id=acc)
       + (SELECT count(*) FROM public.restaurant_invites i JOIN public.restaurants r ON r.id=i.restaurant_id WHERE r.account_id=acc) INTO used;
  IF used >= coalesce(allowed,5) THEN RAISE EXCEPTION 'Your plan staff limit has been reached.' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;

-- Restrictive policy also covers updates performed by invoker RPCs. Public token/server flows unchanged.
CREATE POLICY guest_order_live_account ON public.guest_orders AS RESTRICTIVE FOR UPDATE TO authenticated
USING (public.account_is_live(public.account_of(restaurant_id)))
WITH CHECK (public.account_is_live(public.account_of(restaurant_id)));

-- Screen approvals use the same short-lived, caller-bound approval records as money controls.
CREATE OR REPLACE FUNCTION public.approve_admin_action(_restaurant uuid, _code text, _purpose text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE new_id uuid;
BEGIN
  IF _purpose NOT IN ('discount', 'kot_edit', 'points', 'dashboard', 'costing', 'reports') THEN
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
     AND purpose IN ('dashboard', 'costing', 'reports') AND bill_key IS NULL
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
