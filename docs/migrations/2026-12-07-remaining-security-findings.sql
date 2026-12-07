CREATE OR REPLACE FUNCTION public.guard_staff_bill_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid(); r text; s jsonb; bill text;
  new_pct numeric; old_pct numeric := 0; standing numeric; act text; mode text; lim numeric;
  k text; cancelled boolean := false; old_qty numeric; new_qty numeric; sent_qty numeric; settled_delta numeric; split_qty numeric;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' THEN RETURN NEW; END IF;
  -- Settled bills are guarded by guard_settled_bill_amendment (owner/manager only).
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status', '') IN ('settled', 'void', 'cancelled') THEN RETURN NEW; END IF;
  IF is_platform_admin() THEN RETURN NEW; END IF;
  SELECT m.role::text INTO r FROM restaurant_members m WHERE m.restaurant_id = NEW.restaurant_id AND m.user_id = uid LIMIT 1;
  IF r IS NULL OR r NOT IN ('cashier', 'captain', 'kitchen') THEN RETURN NEW; END IF;

  SELECT payload INTO s FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  s := coalesce(s, '{}'::jsonb);
  IF TG_OP = 'UPDATE' AND NEW.payload->>'splitOf' IS DISTINCT FROM OLD.payload->>'splitOf' THEN
    RAISE EXCEPTION 'The original bill of a split cannot be changed' USING ERRCODE = '42501';
  END IF;
  bill := coalesce(nullif(NEW.payload->>'splitOf', ''), NEW.record_id);

  -- The kitchen only reads bills: it never creates, edits or cancels them.
  IF r = 'kitchen' AND (TG_OP = 'INSERT' OR NEW.deleted IS DISTINCT FROM OLD.deleted
       OR NEW.payload->'lines' IS DISTINCT FROM OLD.payload->'lines'
       OR NEW.payload->>'status' IS DISTINCT FROM OLD.payload->>'status'
       OR NEW.payload->'kotSubmittedQty' IS DISTINCT FROM OLD.payload->'kotSubmittedQty'
       OR NEW.payload->'kotSettledQty' IS DISTINCT FROM OLD.payload->'kotSettledQty'
       OR NEW.payload->>'discountPct' IS DISTINCT FROM OLD.payload->>'discountPct') THEN
    RAISE EXCEPTION 'The kitchen can''t change bills' USING ERRCODE = '42501';
  END IF;
  -- Captains can't cancel or remove a running bill the kitchen already has items for.
  IF r = 'captain' AND TG_OP = 'UPDATE'
     AND (NEW.deleted OR coalesce(NEW.payload->>'status', '') IN ('void', 'cancelled'))
     AND jsonb_typeof(OLD.payload->'kotSubmittedQty') = 'object' AND OLD.payload->'kotSubmittedQty' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Only the counter or an admin can cancel a bill the kitchen already has' USING ERRCODE = '42501';
  END IF;

  -- Discount value must be derived, never an independently editable amount.
  IF NOT NEW.deleted AND coalesce(NEW.payload->>'status', '') <> 'void' THEN
    IF jsonb_typeof(NEW.payload->'discountPct') <> 'number'
       OR guard_num(NEW.payload->>'discountPct') NOT BETWEEN 0 AND 100
       OR abs(guard_num(NEW.payload->>'discountAmt') - round(guard_num(NEW.payload->>'subtotal') * guard_num(NEW.payload->>'discountPct') / 100, 2)) > 0.01 THEN
      RAISE EXCEPTION 'The discount amount must match the bill percentage' USING ERRCODE = '42501';
    END IF;
  END IF;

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
  IF new_pct <> old_pct AND coalesce(NEW.payload->>'status', '') <> 'void' THEN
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
    mode := CASE WHEN r = 'kitchen' THEN 'off' ELSE coalesce(s #>> ARRAY['rolePolicy', r, 'actions', 'kotEdit'], 'on') END;
    IF mode <> 'on' THEN
      FOR k IN SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(OLD.payload->'kotSubmittedQty') = 'object' THEN OLD.payload->'kotSubmittedQty' ELSE '{}'::jsonb END) LOOP
        SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO old_qty
          FROM jsonb_array_elements(coalesce(OLD.payload->'lines', '[]'::jsonb)) l WHERE l->>'itemId' = k;
        SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO new_qty
          FROM jsonb_array_elements(coalesce(NEW.payload->'lines', '[]'::jsonb)) l WHERE l->>'itemId' = k;
        IF NEW.deleted THEN new_qty := 0; END IF;
        sent_qty := least(old_qty, greatest(0, guard_num(OLD.payload #>> ARRAY['kotSubmittedQty', k])));
        settled_delta := greatest(0, guard_num(NEW.payload #>> ARRAY['kotSettledQty', k]) - guard_num(OLD.payload #>> ARRAY['kotSettledQty', k]));
        IF settled_delta > 0 THEN
          SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO split_qty
            FROM restaurant_records p CROSS JOIN LATERAL jsonb_array_elements(coalesce(p.payload->'lines', '[]'::jsonb)) l
            WHERE p.restaurant_id = NEW.restaurant_id AND p.kind = 'order' AND NOT p.deleted
              AND p.payload->>'splitOf' = OLD.record_id AND p.payload->>'status' = 'settled' AND l->>'itemId' = k;
          IF split_qty < guard_num(NEW.payload #>> ARRAY['kotSettledQty', k]) THEN
            settled_delta := 0;
          END IF;
        END IF;
        IF new_qty + settled_delta < sent_qty THEN cancelled := true; EXIT; END IF;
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


CREATE OR REPLACE FUNCTION public.verify_guest_order_payment(_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g guest_orders;
BEGIN
  SELECT * INTO g FROM guest_orders WHERE id = _id FOR UPDATE;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(g.restaurant_id, auth.uid(),
       ARRAY['owner','manager','cashier','captain']::public.restaurant_role[]) THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF g.status <> 'new' THEN RAISE EXCEPTION 'This order has already been handled.'; END IF;
  IF g.pay_state <> 'proof_sent' THEN RETURN g.pay_state; END IF;
  IF g.pay_proof IS NULL THEN RAISE EXCEPTION 'The guest has not sent a payment screenshot yet.'; END IF;
  PERFORM set_config('xtsy.payment_check', g.id::text, true);
  UPDATE guest_orders SET pay_state = 'paid', paid_at = now() WHERE id = g.id;
  RETURN 'paid';
END $$;
REVOKE ALL ON FUNCTION public.verify_guest_order_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_guest_order_payment(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.guard_guest_order_origin()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.is_platform_admin() THEN RETURN NEW; END IF;

  IF NEW.platform IS DISTINCT FROM OLD.platform OR NEW.external_id IS DISTINCT FROM OLD.external_id
     OR NEW.is_test IS DISTINCT FROM OLD.is_test OR NEW.payment IS DISTINCT FROM OLD.payment THEN
    RAISE EXCEPTION 'Where an order came from and how it was paid can''t be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.code IS DISTINCT FROM OLD.code
     OR NEW.channel IS DISTINCT FROM OLD.channel OR NEW.token IS DISTINCT FROM OLD.token
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.qr_no IS DISTINCT FROM OLD.qr_no
     OR NEW.source IS DISTINCT FROM OLD.source OR NEW.order_type IS DISTINCT FROM OLD.order_type
     OR NEW.lines IS DISTINCT FROM OLD.lines OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.note IS DISTINCT FROM OLD.note OR NEW.pickup_at IS DISTINCT FROM OLD.pickup_at
     OR NEW.customer_name IS DISTINCT FROM OLD.customer_name OR NEW.customer_phone IS DISTINCT FROM OLD.customer_phone
     OR NEW.whatsapp_opt_in IS DISTINCT FROM OLD.whatsapp_opt_in OR NEW.opt_in_at IS DISTINCT FROM OLD.opt_in_at
     OR NEW.delivery_address IS DISTINCT FROM OLD.delivery_address OR NEW.delivery_landmark IS DISTINCT FROM OLD.delivery_landmark
     OR NEW.upi_ref IS DISTINCT FROM OLD.upi_ref OR NEW.pay_proof IS DISTINCT FROM OLD.pay_proof THEN
    RAISE EXCEPTION 'What the guest sent with this order can''t be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.pay_state IS DISTINCT FROM OLD.pay_state AND NOT (
       (OLD.pay_state = 'awaiting_confirm' AND NEW.pay_state = 'awaiting_payment')
    OR (OLD.pay_state = 'proof_sent' AND NEW.pay_state = 'paid')) THEN
    RAISE EXCEPTION 'Payment on a guest order only moves by confirming the order or checking the guest''s payment' USING ERRCODE = '42501';
  END IF;
  -- "Paid" is set only by verify_guest_order_payment, after a screenshot arrived.
  IF NEW.pay_state = 'paid' AND OLD.pay_state IS DISTINCT FROM 'paid'
     AND (OLD.pay_proof IS NULL OR coalesce(current_setting('xtsy.payment_check', true), '') <> OLD.id::text) THEN
    RAISE EXCEPTION 'Mark a guest order paid with Payment received, after the guest sends the screenshot' USING ERRCODE = '42501';
  END IF;
  IF NEW.paid_at IS DISTINCT FROM OLD.paid_at AND NOT (OLD.pay_state = 'proof_sent' AND NEW.pay_state = 'paid') THEN
    RAISE EXCEPTION 'The payment time is set only when the payment is checked' USING ERRCODE = '42501';
  END IF;
  IF NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at AND NOT (OLD.pay_state = 'awaiting_confirm' AND NEW.pay_state = 'awaiting_payment') THEN
    RAISE EXCEPTION 'The confirmation time is set only when the order is confirmed' USING ERRCODE = '42501';
  END IF;
  IF NEW.ready_notified_at IS DISTINCT FROM OLD.ready_notified_at AND (OLD.ready_notified_at IS NOT NULL OR NEW.ready_notified_at IS NULL) THEN
    RAISE EXCEPTION 'The ready message has already been sent for this order' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.touch_terminal(_restaurant uuid, _device text, _series text, _app text, _kind text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE result text; admin boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_member(_restaurant, auth.uid()) THEN RETURN 'unknown'; END IF;
  admin := public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]);
  INSERT INTO terminals (restaurant_id, device_id, series, app, device_kind, login_email, user_id, status)
  VALUES (_restaurant, lower(_device), left(coalesce(_series, ''), 12),
          CASE WHEN _app IN ('manager', 'pos', 'waiter') THEN _app ELSE '' END,
          CASE WHEN _kind IN ('android', 'ios', 'desktop') THEN _kind ELSE '' END,
          coalesce(auth.jwt() ->> 'email', ''), auth.uid(), 'pending')
  ON CONFLICT (restaurant_id, device_id) DO UPDATE SET
    series = EXCLUDED.series, app = EXCLUDED.app, device_kind = EXCLUDED.device_kind,
    login_email = EXCLUDED.login_email, user_id = EXCLUDED.user_id, last_seen = now(),
    -- A different staff login taking over an approved terminal waits for the admin again.
    status = CASE
      WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id AND NOT admin AND terminals.status IN ('active', 'over_plan')
           AND NOT public.has_restaurant_role(_restaurant, terminals.user_id, ARRAY['owner','manager']::public.restaurant_role[]) THEN 'pending'
      WHEN terminals.status = 'over_plan' THEN 'active'
      ELSE terminals.status END
  RETURNING status INTO result;
  RETURN result;
END $function$;
REVOKE EXECUTE ON FUNCTION public.touch_terminal(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_terminal(uuid, text, text, text, text) TO authenticated;
