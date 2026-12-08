-- 9 Dec 2026. Two guards.
--
-- 1. Terminals: a staff login that signs in on a device another staff login already holds no
--    longer rewrites that device's registration or un-approves it. It leaves a REQUEST on the
--    row (claim_*); the device keeps working for its holder until an admin (Settings →
--    Terminals) or the admin code on the device hands it over. Why: any member could name
--    another device's id and knock an approved counter back to "waiting for approval".
-- 2. Loyalty: a cashier's/captain's bill paid with loyalty points needs the admin code, checked
--    online and bound to that bill (pointsApproval); and a sale against a staff member's own
--    mobile number never earns points. Why: a cashier could put their own number on sales and
--    later pay less with the points.

ALTER TABLE public.terminals
  ADD COLUMN IF NOT EXISTS claim_user_id uuid,
  ADD COLUMN IF NOT EXISTS claim_email text,
  ADD COLUMN IF NOT EXISTS claim_at timestamptz;

CREATE OR REPLACE FUNCTION public.touch_terminal(_restaurant uuid, _device text, _series text, _app text, _kind text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE result text; admin boolean; t terminals; me uuid := auth.uid(); dev text := lower(_device);
  mail text := coalesce(auth.jwt() ->> 'email', '');
BEGIN
  IF me IS NULL OR NOT public.is_member(_restaurant, me) THEN RETURN 'unknown'; END IF;
  admin := public.has_restaurant_role(_restaurant, me, ARRAY['owner','manager']::public.restaurant_role[]);
  SELECT * INTO t FROM terminals WHERE restaurant_id = _restaurant AND device_id = dev FOR UPDATE;
  -- Someone else's approved device: ask, never take. The row's holder and approval stay as they are.
  IF FOUND AND NOT admin AND t.user_id IS DISTINCT FROM me AND t.status IN ('active', 'over_plan')
     AND NOT public.has_restaurant_role(_restaurant, t.user_id, ARRAY['owner','manager']::public.restaurant_role[]) THEN
    UPDATE terminals SET claim_user_id = me, claim_email = mail, claim_at = now()
     WHERE restaurant_id = _restaurant AND device_id = dev;
    RETURN 'pending';
  END IF;
  INSERT INTO terminals (restaurant_id, device_id, series, app, device_kind, login_email, user_id, status)
  VALUES (_restaurant, dev, left(coalesce(_series, ''), 12),
          CASE WHEN _app IN ('manager', 'pos', 'waiter') THEN _app ELSE '' END,
          CASE WHEN _kind IN ('android', 'ios', 'desktop') THEN _kind ELSE '' END,
          mail, me, 'pending')
  ON CONFLICT (restaurant_id, device_id) DO UPDATE SET
    series = EXCLUDED.series, app = EXCLUDED.app, device_kind = EXCLUDED.device_kind,
    login_email = EXCLUDED.login_email, user_id = EXCLUDED.user_id, last_seen = now(),
    last_ip = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.last_ip END,
    last_location = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.last_location END,
    network_seen_at = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.network_seen_at END,
    claim_user_id = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.claim_user_id END,
    claim_email = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.claim_email END,
    claim_at = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.claim_at END,
    status = CASE WHEN terminals.status = 'over_plan' THEN 'active' ELSE terminals.status END
  RETURNING status INTO result;
  RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.approve_this_terminal(_restaurant uuid, _device text, _name text, _code text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t terminals; s bigint; result text; me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT is_member(_restaurant, me) THEN RAISE EXCEPTION 'Not permitted'; END IF;
  SELECT * INTO t FROM terminals WHERE restaurant_id = _restaurant AND device_id = lower(_device) FOR UPDATE;
  -- A waiting request for someone else's device: the admin code hands the device over.
  IF FOUND AND t.user_id IS DISTINCT FROM me AND t.claim_user_id = me THEN
    IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Give this terminal a name, e.g. Counter 2.'; END IF;
    IF t.status = 'blocked' THEN RAISE EXCEPTION 'This terminal is blocked by the admin.'; END IF;
    IF NOT has_restaurant_role(_restaurant, me, ARRAY['owner','manager']::restaurant_role[]) THEN
      s := admin_code_step(_restaurant, _code);
      IF s IS NULL THEN RAISE EXCEPTION 'That admin code isn''t right or has expired. Ask the admin for the code showing now, or have them approve this terminal in POS Manager -> Settings -> Terminals.'; END IF;
    END IF;
    UPDATE terminals SET user_id = me, login_email = coalesce(t.claim_email, ''),
      last_ip = NULL, last_location = NULL, network_seen_at = NULL,
      claim_user_id = NULL, claim_email = NULL, claim_at = NULL,
      status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = me, approved_via = 'admin code'
    WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    RETURN result;
  END IF;
  IF NOT FOUND OR t.user_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This device isn''t registered to you yet. Close and open the app again.'; END IF;
  IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Give this terminal a name, e.g. Counter 2.'; END IF;
  IF t.status = 'blocked' THEN RAISE EXCEPTION 'This terminal is blocked by the admin.'; END IF;
  IF t.status <> 'pending' THEN
    UPDATE terminals SET description = left(trim(_name), 60) WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    RETURN result;
  END IF;
  IF has_restaurant_role(_restaurant, me, ARRAY['owner','manager']::restaurant_role[]) THEN
    UPDATE terminals SET status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = me, approved_via = 'admin sign-in'
    WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    RETURN result;
  END IF;
  s := admin_code_step(_restaurant, _code);
  IF s IS NULL THEN RAISE EXCEPTION 'That admin code isn''t right or has expired. Ask the admin for the code showing now, or have them approve this terminal in POS Manager -> Settings -> Terminals.'; END IF;
  UPDATE terminals SET status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = me, approved_via = 'admin code'
  WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
  RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.decide_terminal(_restaurant uuid, _device text, _name text, _approve boolean)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE result text; t terminals;
BEGIN
  IF NOT has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[]) THEN RAISE EXCEPTION 'Only the admin can approve terminals.'; END IF;
  IF _approve AND length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Give the terminal a name, e.g. Counter 2.'; END IF;
  SELECT * INTO t FROM terminals WHERE restaurant_id = _restaurant AND device_id = lower(_device) FOR UPDATE;
  -- A login asking for a device another login holds: hand it over, or drop the request.
  IF FOUND AND t.claim_user_id IS NOT NULL THEN
    IF _approve AND is_member(_restaurant, t.claim_user_id) THEN
      UPDATE terminals SET user_id = t.claim_user_id, login_email = coalesce(t.claim_email, ''),
        last_ip = NULL, last_location = NULL, network_seen_at = NULL,
        claim_user_id = NULL, claim_email = NULL, claim_at = NULL,
        status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = auth.uid(), approved_via = 'POS Manager'
      WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    ELSE
      UPDATE terminals SET claim_user_id = NULL, claim_email = NULL, claim_at = NULL
      WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    END IF;
    RETURN result;
  END IF;
  UPDATE terminals SET status = CASE WHEN _approve THEN 'active' ELSE 'blocked' END,
    description = CASE WHEN _approve THEN left(trim(_name), 60) ELSE description END,
    approved_at = CASE WHEN _approve THEN now() ELSE approved_at END,
    approved_by = CASE WHEN _approve THEN auth.uid() ELSE approved_by END,
    approved_via = CASE WHEN _approve THEN 'POS Manager' ELSE approved_via END
  WHERE restaurant_id = _restaurant AND device_id = lower(_device) AND status IN ('pending', 'blocked', 'over_plan')
  RETURNING status INTO result;
  RETURN coalesce(result, 'missing');
END $function$;

-- A login whose request for a device is still waiting can't sync as that device.
CREATE OR REPLACE FUNCTION public.terminal_is_blocked(_restaurant_id uuid, _device text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.terminals t WHERE t.restaurant_id = _restaurant_id AND t.device_id = _device
                   AND (t.status IN ('blocked', 'over_plan', 'pending') OR t.claim_user_id = auth.uid()))
      OR NOT public.account_is_live((SELECT r.account_id FROM public.restaurants r WHERE r.id = _restaurant_id))
$function$;

-- Loyalty ------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.approve_admin_action(_restaurant uuid, _code text, _purpose text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE new_id uuid;
BEGIN
  IF _purpose NOT IN ('discount', 'kot_edit', 'points') THEN RAISE EXCEPTION 'Unknown approval' USING ERRCODE = '22023'; END IF;
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can ask for this approval' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose) VALUES (_restaurant, auth.uid(), _purpose) RETURNING id INTO new_id;
  RETURN new_id;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_loyalty_points()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid(); _eligible boolean := true; _points numeric := 0;
  _guest text; _available integer; _staff boolean := false;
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

  _guest := public.loyalty_phone(NEW.payload #>> '{customer,phone}');

  IF _uid IS NOT NULL AND NOT public.is_platform_admin() THEN
    _staff := NOT public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['owner','manager']::public.restaurant_role[]);
    -- Owners can already adjust points directly. Manager-entered sales do not mint value.
    IF public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['manager']::public.restaurant_role[])
       AND NOT public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['owner']::public.restaurant_role[]) THEN
      _eligible := false;
    END IF;
    -- A sale against a staff member's own mobile number never earns points.
    IF _guest IS NOT NULL AND EXISTS (SELECT 1 FROM public.staff_logins sl
         WHERE sl.restaurant_id = NEW.restaurant_id AND sl.role <> 'owner'
           AND public.loyalty_phone(sl.whatsapp) = _guest) THEN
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

  IF _guest IS NULL THEN
    RAISE EXCEPTION 'A loyalty-points payment needs the guest mobile number' USING ERRCODE = '23514';
  END IF;
  _available := public.loyalty_balance(NEW.restaurant_id, _guest, NEW.record_id);
  IF _points > _available THEN
    RAISE EXCEPTION 'The guest has % points to spend', _available USING ERRCODE = '23514';
  END IF;
  -- Spending points at the counter needs the owner's or a manager's code, bound to this bill.
  IF _staff AND NOT public.use_staff_approval(NEW.payload->>'pointsApproval', 'points', NEW.restaurant_id, _uid,
       coalesce(nullif(NEW.payload->>'splitOf', ''), NEW.record_id)) THEN
    RAISE EXCEPTION 'Paying with loyalty points needs the admin code, checked online' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.guard_loyalty_points() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.terminal_is_blocked(uuid, text) FROM PUBLIC, anon;
