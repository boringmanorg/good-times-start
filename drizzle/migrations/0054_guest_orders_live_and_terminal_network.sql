DROP POLICY IF EXISTS "staff read guest orders" ON public.guest_orders;
CREATE POLICY "staff read guest orders" ON public.guest_orders FOR SELECT TO authenticated
USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::public.restaurant_role[])
  AND restaurant_id IN (SELECT public.readable_restaurant_ids()));
DROP POLICY IF EXISTS "staff handle guest orders" ON public.guest_orders;
CREATE POLICY "staff handle guest orders" ON public.guest_orders FOR UPDATE TO authenticated
USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::public.restaurant_role[])
  AND restaurant_id IN (SELECT public.readable_restaurant_ids()))
WITH CHECK (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::public.restaurant_role[])
  AND restaurant_id IN (SELECT public.readable_restaurant_ids()));

CREATE OR REPLACE FUNCTION public.touch_terminal(_restaurant uuid, _device text, _series text, _app text, _kind text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
    last_ip = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.last_ip END,
    last_location = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.last_location END,
    network_seen_at = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.network_seen_at END,
    status = CASE
      WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id AND NOT admin AND terminals.status IN ('active', 'over_plan')
           AND NOT public.has_restaurant_role(_restaurant, terminals.user_id, ARRAY['owner','manager']::public.restaurant_role[]) THEN 'pending'
      WHEN terminals.status = 'over_plan' THEN 'active'
      ELSE terminals.status END
  RETURNING status INTO result;
  RETURN result;
END $function$;