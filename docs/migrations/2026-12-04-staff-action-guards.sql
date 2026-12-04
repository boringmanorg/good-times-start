-- Staff action guards, 4 Dec 2026 (owner asked: fix Lovable security findings 1, 2, 4, 5, 6, 7).
--
-- 1. Discounts by cashiers and captains are checked in the cloud, following Settings → Roles:
--    Off → refused; On → allowed up to the staff discount limit; On with admin code → also needs
--    an online approval (approve_admin_action 'discount') carried on the bill as discountApproval.
--    100% is NC and follows the NC switch. A guest's standing discount (set by the admin on the
--    guest's profile) is always allowed. Only a CHANGE of discount is checked, so editing items on
--    an already-discounted bill, splits (same discount as the bill they came from) and voids pass.
-- 2. Cancelling items the kitchen already has (KOT edit) by cashiers and captains: when KOT edit is
--    Off it is refused; On with admin code needs approve_admin_action 'kot_edit' carried as
--    kotEditApproval. A cancellation = a running bill's sent count (kotSubmittedQty + kotSettledQty,
--    so splits don't count) going down for any item.
-- 4. Record uploads from a paused / lapsed outlet: only the owner or a manager can still write
--    (same rule as reading: readable_restaurant_ids()).
-- 6. confirm_guest_order_payment: only owner, manager, cashier or captain (not kitchen).
--
-- Owners, managers, XTSY super admins and the server (no signed-in user) are never limited here.

BEGIN;

-- Approvals ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_admin_action(_restaurant uuid, _code text, _purpose text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE new_id uuid;
BEGIN
  IF _purpose NOT IN ('discount', 'kot_edit') THEN RAISE EXCEPTION 'Unknown approval' USING ERRCODE = '22023'; END IF;
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can ask for this approval' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose) VALUES (_restaurant, auth.uid(), _purpose) RETURNING id INTO new_id;
  RETURN new_id;
END $function$;
REVOKE ALL ON FUNCTION public.approve_admin_action(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_admin_action(uuid, text, text) TO authenticated, service_role;

-- A number from a JSON value, 0 when missing or not a number.
CREATE OR REPLACE FUNCTION public.guard_num(_v text)
 RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT CASE WHEN _v ~ '^-?[0-9]+(\.[0-9]+)?$' THEN _v::numeric ELSE 0 END $$;
REVOKE ALL ON FUNCTION public.guard_num(text) FROM PUBLIC, anon, authenticated;

-- One used approval: right purpose, this person, this outlet, under 15 minutes old, and either
-- unused or already used for this same bill. Binds it to the bill.
CREATE OR REPLACE FUNCTION public.use_staff_approval(_id text, _purpose text, _restaurant uuid, _user uuid, _bill text)
 RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE appr uuid;
BEGIN
  IF coalesce(_id, '') = '' THEN RETURN false; END IF;
  SELECT a.id INTO appr FROM settle_approvals a
   WHERE a.id::text = _id AND a.purpose = _purpose
     AND a.restaurant_id = _restaurant AND a.user_id = _user
     AND a.created_at > now() - interval '15 minutes'
     AND (a.bill_key IS NULL OR a.bill_key = _bill)
   FOR UPDATE;
  IF appr IS NULL THEN RETURN false; END IF;
  UPDATE settle_approvals SET bill_key = _bill WHERE id = appr AND bill_key IS NULL;
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.use_staff_approval(text, text, uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- 1 + 2: the guard --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_staff_bill_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid(); r text; s jsonb; bill text;
  new_pct numeric; old_pct numeric := 0; standing numeric; act text; mode text; lim numeric;
  k text; cancelled boolean := false;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR NEW.deleted THEN RETURN NEW; END IF;
  -- Settled bills are guarded by guard_settled_bill_amendment (owner/manager only).
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status', '') <> 'held' THEN RETURN NEW; END IF;
  IF is_platform_admin() THEN RETURN NEW; END IF;
  SELECT m.role::text INTO r FROM restaurant_members m WHERE m.restaurant_id = NEW.restaurant_id AND m.user_id = uid LIMIT 1;
  IF r IS NULL OR r NOT IN ('cashier', 'captain') THEN RETURN NEW; END IF;

  SELECT payload INTO s FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  s := coalesce(s, '{}'::jsonb);
  bill := coalesce(nullif(NEW.payload->>'splitOf', ''), NEW.record_id);

  -- 1. Discount ------------------------------------------------------------------
  new_pct := guard_num(NEW.payload->>'discountPct');
  IF TG_OP = 'UPDATE' THEN
    old_pct := guard_num(OLD.payload->>'discountPct');
  ELSIF nullif(NEW.payload->>'splitOf', '') IS NOT NULL THEN
    -- A split part keeps the discount of the bill it came from.
    SELECT guard_num(p.payload->>'discountPct') INTO old_pct FROM restaurant_records p
     WHERE p.restaurant_id = NEW.restaurant_id AND p.kind = 'order' AND p.record_id = NEW.payload->>'splitOf';
    old_pct := coalesce(old_pct, 0);
  END IF;
  IF new_pct > 0 AND new_pct <> old_pct AND coalesce(NEW.payload->>'status', '') <> 'void' THEN
    SELECT guard_num(c.payload->>'discountPct') INTO standing FROM restaurant_records c
     WHERE c.restaurant_id = NEW.restaurant_id AND c.kind = 'customer' AND NOT c.deleted
       AND c.record_id = nullif(NEW.payload->>'customerId', '');
    IF standing IS NULL OR standing <> new_pct THEN
      act := CASE WHEN new_pct >= 100 THEN 'nc' ELSE 'discount' END;
      -- Same defaults as DEFAULT_POLICY in role-policy.ts.
      mode := coalesce(s #>> ARRAY['rolePolicy', r, 'actions', act],
                       CASE WHEN r = 'cashier' AND act = 'discount' THEN 'on' ELSE 'off' END);
      IF mode = 'off' THEN
        RAISE EXCEPTION '% is switched off for this role. Ask the owner or a manager.', CASE WHEN act = 'nc' THEN 'NC (complimentary)' ELSE 'Discount' END USING ERRCODE = '42501';
      END IF;
      lim := CASE WHEN s->>'staffDiscountLimit' ~ '^[0-9]+(\.[0-9]+)?$' THEN (s->>'staffDiscountLimit')::numeric ELSE 10 END;
      IF act = 'discount' AND new_pct > lim THEN
        RAISE EXCEPTION 'A % percent discount is above the staff limit of % percent. Ask the owner or a manager.', new_pct, lim USING ERRCODE = '42501';
      END IF;
      IF mode = 'pin' AND NOT use_staff_approval(NEW.payload->>'discountApproval', 'discount', NEW.restaurant_id, uid, bill) THEN
        RAISE EXCEPTION 'This discount needs the admin code, checked online' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  -- 2. Cancelling items the kitchen already has -------------------------------------
  IF TG_OP = 'UPDATE' THEN
    mode := coalesce(s #>> ARRAY['rolePolicy', r, 'actions', 'kotEdit'], 'on');
    IF mode <> 'on' THEN
      FOR k IN SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(OLD.payload->'kotSubmittedQty') = 'object' THEN OLD.payload->'kotSubmittedQty' ELSE '{}'::jsonb END) LOOP
        IF guard_num(NEW.payload #>> ARRAY['kotSubmittedQty', k]) + guard_num(NEW.payload #>> ARRAY['kotSettledQty', k])
           < guard_num(OLD.payload #>> ARRAY['kotSubmittedQty', k]) + guard_num(OLD.payload #>> ARRAY['kotSettledQty', k]) THEN
          cancelled := true; EXIT;
        END IF;
      END LOOP;
      IF cancelled THEN
        IF mode = 'off' THEN
          RAISE EXCEPTION 'Cancelling items the kitchen already has is switched off for this role. Ask the owner or a manager.' USING ERRCODE = '42501';
        END IF;
        IF NOT use_staff_approval(NEW.payload->>'kotEditApproval', 'kot_edit', NEW.restaurant_id, uid, bill) THEN
          RAISE EXCEPTION 'Cancelling items the kitchen already has needs the admin code, checked online' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.guard_staff_bill_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS restaurant_records_staff_bill_changes ON public.restaurant_records;
CREATE TRIGGER restaurant_records_staff_bill_changes
  BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW WHEN (NEW.kind = 'order')
  EXECUTE FUNCTION public.guard_staff_bill_changes();

-- 4: writes from a lapsed outlet ------------------------------------------------------
DROP POLICY IF EXISTS "members write records" ON public.restaurant_records;
CREATE POLICY "members write records" ON public.restaurant_records FOR INSERT TO authenticated
  WITH CHECK (
    is_member(restaurant_id, auth.uid())
    AND restaurant_id IN (SELECT readable_restaurant_ids())
    AND ((kind <> ALL (ARRAY['settings', 'menu', 'material', 'supplier']))
         OR is_restaurant_admin_of(restaurant_id)
         OR (kind = 'material' AND has_restaurant_role(restaurant_id, auth.uid(), ARRAY['cashier'::restaurant_role]))));

DROP POLICY IF EXISTS "members update records" ON public.restaurant_records;
CREATE POLICY "members update records" ON public.restaurant_records FOR UPDATE TO authenticated
  USING (is_member(restaurant_id, auth.uid()) AND restaurant_id IN (SELECT readable_restaurant_ids()))
  WITH CHECK (
    is_member(restaurant_id, auth.uid())
    AND restaurant_id IN (SELECT readable_restaurant_ids())
    AND ((kind <> ALL (ARRAY['settings', 'menu', 'material', 'supplier'])) OR is_restaurant_admin_of(restaurant_id)));

-- 6: who may ask a guest to pay -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_guest_order_payment(_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g guest_orders;
BEGIN
  SELECT * INTO g FROM guest_orders WHERE id = _id FOR UPDATE;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT has_restaurant_role(g.restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF g.status <> 'new' THEN RAISE EXCEPTION 'This order has already been handled.'; END IF;
  IF g.pay_state <> 'awaiting_confirm' THEN RETURN g.pay_state; END IF;
  UPDATE guest_orders SET pay_state = 'awaiting_payment', confirmed_at = now(), handled_by = ''
  WHERE id = g.id;
  RETURN 'awaiting_payment';
END $function$;

NOTIFY pgrst, 'reload schema';
COMMIT;
