-- QR ordering rules (owner, 11 Dec 2026)
-- 1. Takeaway and delivery orders are always prepaid by UPI with a screenshot the staff verify.
--    The guest page already sends payment = 'upi'; this makes the database refuse anything else,
--    so a direct call cannot place an unpaid takeaway or delivery order.
-- 2. An in-house room order normally goes on the room bill. When its mobile doesn't match the
--    room's running bill, the bill desk may ask the guest to pay first inside the QR page:
--    request_guest_order_payment moves the order to awaiting_payment (payment 'upi'), and the
--    existing screenshot → "Payment received" steps follow.

CREATE OR REPLACE FUNCTION public.require_prepaid_pickup_delivery()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.platform IS NULL AND NEW.channel = 'online' AND NEW.order_type IN ('takeaway', 'delivery')
     AND coalesce(NEW.payment, '') <> 'upi' THEN
    RAISE EXCEPTION 'Pay by UPI to place a takeaway or delivery order.';
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.require_prepaid_pickup_delivery() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS require_prepaid_pickup_delivery ON public.guest_orders;
CREATE TRIGGER require_prepaid_pickup_delivery BEFORE INSERT ON public.guest_orders
  FOR EACH ROW EXECUTE FUNCTION public.require_prepaid_pickup_delivery();

-- The field guard, unchanged except for the one step request_guest_order_payment takes.
CREATE OR REPLACE FUNCTION public.guard_guest_order_origin()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.is_platform_admin() THEN RETURN NEW; END IF;

  -- Staff asked an in-house guest to pay first (request_guest_order_payment sets the marker).
  IF coalesce(current_setting('xtsy.pay_request', true), '') = OLD.id::text
     AND OLD.status = 'new' AND OLD.pay_state = 'none' AND NEW.pay_state = 'awaiting_payment'
     AND NEW.payment = 'upi' AND NEW.status = OLD.status
     AND NEW.lines IS NOT DISTINCT FROM OLD.lines AND NEW.subtotal IS NOT DISTINCT FROM OLD.subtotal
     AND NEW.customer_phone IS NOT DISTINCT FROM OLD.customer_phone AND NEW.token IS NOT DISTINCT FROM OLD.token
     AND NEW.restaurant_id IS NOT DISTINCT FROM OLD.restaurant_id AND NEW.channel IS NOT DISTINCT FROM OLD.channel
     AND NEW.paid_at IS NOT DISTINCT FROM OLD.paid_at AND NEW.pay_proof IS NOT DISTINCT FROM OLD.pay_proof THEN
    RETURN NEW;
  END IF;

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

CREATE OR REPLACE FUNCTION public.request_guest_order_payment(_id uuid)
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
  IF g.channel <> 'table' THEN RAISE EXCEPTION 'Only a room or table order can be switched to pay first.'; END IF;
  IF g.pay_state <> 'none' THEN RETURN g.pay_state; END IF;
  PERFORM set_config('xtsy.pay_request', g.id::text, true);
  UPDATE guest_orders SET payment = 'upi', pay_state = 'awaiting_payment', confirmed_at = now(), handled_by = ''
  WHERE id = g.id;
  PERFORM set_config('xtsy.pay_request', '', true);
  RETURN 'awaiting_payment';
END $function$;

REVOKE ALL ON FUNCTION public.request_guest_order_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_guest_order_payment(uuid) TO authenticated;
