DO $do$
DECLARE src text;
BEGIN
  src := pg_get_functiondef('public.allocate_restaurant_number(uuid,text,uuid)'::regprocedure);
  src := replace(src,
    $a$  PERFORM pg_advisory_xact_lock($a$,
    $b$  IF _series = 'STAY' AND NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only front-desk staff can take a stay invoice number.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock($b$);
  IF position('front-desk staff' in src) = 0 THEN RAISE EXCEPTION 'patch failed'; END IF;
  EXECUTE src;
END $do$;

DROP POLICY "Brand members read gift cards" ON public.gift_cards;
CREATE POLICY "Brand members read gift cards" ON public.gift_cards FOR SELECT TO authenticated
  USING (public.is_account_member(account_id) AND public.account_feature(account_id, 'gift_cards'));

DROP POLICY "Brand members read gift card history" ON public.gift_card_events;
CREATE POLICY "Brand members read gift card history" ON public.gift_card_events FOR SELECT TO authenticated
  USING (public.is_account_member(account_id) AND public.account_feature(account_id, 'gift_cards'));

DROP POLICY "Admins read the audit log" ON public.restaurant_audit_log;
CREATE POLICY "Admins read the audit log" ON public.restaurant_audit_log FOR SELECT TO authenticated
  USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::restaurant_role, 'manager'::restaurant_role])
    AND public.account_feature((SELECT r.account_id FROM public.restaurants r WHERE r.id = restaurant_id), 'audit_log'));