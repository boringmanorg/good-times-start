-- Guests find their own QR orders with the mobile number they ordered with and the date
-- (owner, 9 Dec 2026): live or past, up to 7 days back. Older bills come from the helpdesk.
-- Returns order details only: never the order's private link token, the guest's name or address,
-- so a lookup cannot cancel an order or send a payment screenshot for it.
CREATE OR REPLACE FUNCTION public.guest_orders_lookup(_slug text, _phone text, _day date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  rid uuid;
  digits text := right(regexp_replace(coalesce(_phone, ''), '\D', '', 'g'), 10);
  today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  found jsonb;
BEGIN
  IF length(digits) <> 10 OR _day IS NULL THEN RETURN jsonb_build_object('error', 'input'); END IF;
  IF _day > today OR _day < today - 7 THEN RETURN jsonb_build_object('error', 'too_old'); END IF;
  SELECT id INTO rid FROM restaurants WHERE slug = lower(trim(_slug));
  IF rid IS NULL THEN RETURN jsonb_build_object('error', 'input'); END IF;

  SELECT coalesce(jsonb_agg(o.item ORDER BY o.created_at DESC), '[]'::jsonb) INTO found
  FROM (
    SELECT g.created_at, jsonb_build_object(
      'code', g.code, 'qrNo', g.qr_no, 'status', g.status, 'reason', g.reason,
      'channel', g.channel, 'orderType', g.order_type, 'tableLabel', g.table_label,
      'lines', g.lines, 'subtotal', g.subtotal, 'payment', g.payment, 'payState', g.pay_state,
      'billNo', g.bill_no, 'createdAt', g.created_at, 'updatedAt', g.updated_at,
      'bill', (SELECT jsonb_build_object(
          'billNo', b.payload ->> 'billNo', 'status', b.payload ->> 'status',
          'subtotal', b.payload -> 'subtotal', 'discountAmt', b.payload -> 'discountAmt',
          'cgst', b.payload -> 'cgst', 'sgst', b.payload -> 'sgst',
          'roundOff', b.payload -> 'roundOff', 'total', b.payload -> 'total',
          'settledAt', b.payload -> 'settledAt')
        FROM restaurant_records b
        WHERE b.restaurant_id = rid AND b.kind = 'order' AND b.record_id = g.order_uid AND NOT b.deleted)
    ) AS item
    FROM guest_orders g
    WHERE g.restaurant_id = rid
      AND NOT g.is_test
      AND right(regexp_replace(g.customer_phone, '\D', '', 'g'), 10) = digits
      AND (g.created_at AT TIME ZONE 'Asia/Kolkata')::date = _day
    ORDER BY g.created_at DESC
    LIMIT 20
  ) o;
  RETURN jsonb_build_object('orders', found);
END
$function$;

REVOKE ALL ON FUNCTION public.guest_orders_lookup(text, text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_orders_lookup(text, text, date) TO anon, authenticated, service_role;
