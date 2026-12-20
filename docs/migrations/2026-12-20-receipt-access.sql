-- Closed-receipt access is independent of mutable record updated_by/updated_at.
CREATE TABLE public.receipt_owners (
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id),
  order_uid text NOT NULL,
  user_id uuid,
  closed_at timestamptz NOT NULL,
  PRIMARY KEY (restaurant_id, order_uid)
);
CREATE INDEX receipt_owners_user_closed_idx ON public.receipt_owners(user_id, closed_at DESC);
GRANT ALL ON public.receipt_owners TO service_role;
ALTER TABLE public.receipt_owners ENABLE ROW LEVEL SECURITY;
-- No client grants/policies: only server-maintained first-closure evidence.

CREATE FUNCTION public.capture_receipt_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.kind <> 'order' OR NEW.deleted OR NEW.payload->>'status' NOT IN ('settled','void','cancelled') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.payload->>'status' IN ('settled','void','cancelled') THEN RETURN NEW; END IF;
  -- The cloud starts its immutable window on first receipt of the settlement, so an old
  -- offline settlement can still INSERT ... RETURNING successfully. Never trust client clocks.
  INSERT INTO public.receipt_owners(restaurant_id, order_uid, user_id, closed_at)
  VALUES(NEW.restaurant_id, NEW.record_id, auth.uid(), now()) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_receipt_owner() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER capture_receipt_owner BEFORE INSERT OR UPDATE ON public.restaurant_records
FOR EACH ROW EXECUTE FUNCTION public.capture_receipt_owner();

-- Legacy evidence is limited to the first payment recorder. No guess from a name or a device.
INSERT INTO public.receipt_owners(restaurant_id, order_uid, user_id, closed_at)
SELECT DISTINCT ON (r.restaurant_id,r.record_id) r.restaurant_id,r.record_id,b.recorded_by,least(now(),coalesce(b.settled_at,b.created_at))
FROM public.restaurant_records r JOIN public.bill_payments b ON b.restaurant_id=r.restaurant_id AND b.order_uid=r.record_id
WHERE r.kind='order' AND NOT r.deleted AND r.payload->>'status' IN ('settled','void','cancelled') AND b.recorded_by IS NOT NULL
ORDER BY r.restaurant_id,r.record_id,b.created_at,b.id;

CREATE FUNCTION public.own_recent_receipt(_restaurant uuid, _uid text) RETURNS boolean
-- VOLATILE sees the ownership written by the BEFORE trigger in this same settlement statement.
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.receipt_owners WHERE restaurant_id=_restaurant AND order_uid=_uid
    AND user_id=(select auth.uid()) AND closed_at > now()-interval '36 hours')
$$;
REVOKE ALL ON FUNCTION public.own_recent_receipt(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.own_recent_receipt(uuid,text) TO authenticated,service_role;

ALTER POLICY "members read records while live; owners after expiry" ON public.restaurant_records TO authenticated
USING(restaurant_id IN (SELECT public.readable_restaurant_ids()) AND (
  restaurant_id IN (SELECT public.admin_restaurant_ids())
  OR kind NOT IN ('ledger','day_close','order','stock_entry')
  OR (kind='order' AND ((NOT deleted AND coalesce(payload->>'status','') NOT IN ('settled','void','cancelled'))
    OR public.own_recent_receipt(restaurant_id,record_id)))
  OR (kind='stock_entry' AND updated_at > now()-interval '3 days')));

-- Restrictive: even another permissive SELECT policy cannot expose closed receipt payloads.
CREATE POLICY closed_receipts_own_recent ON public.restaurant_records AS RESTRICTIVE FOR SELECT TO authenticated
USING(kind <> 'order' OR restaurant_id IN (SELECT public.admin_restaurant_ids())
  OR (NOT deleted AND coalesce(payload->>'status','') NOT IN ('settled','void','cancelled'))
  OR public.own_recent_receipt(restaurant_id,record_id));
CREATE POLICY receipt_payment_own_recent ON public.bill_payments AS RESTRICTIVE FOR SELECT TO authenticated
USING(restaurant_id IN (SELECT public.admin_restaurant_ids()) OR public.own_recent_receipt(restaurant_id,order_uid));

-- Small status-only read lets other counters retire mirrored running bills without downloading money.
CREATE FUNCTION public.receipt_access_state(_restaurant uuid, _ids text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result jsonb; admin boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant) OR NOT public.account_is_live(public.account_of(_restaurant)) THEN
    RAISE EXCEPTION 'Current outlet membership required.' USING ERRCODE='42501';
  END IF;
  IF _ids IS NULL OR cardinality(_ids)>200 OR EXISTS(SELECT 1 FROM unnest(_ids) x WHERE x IS NULL OR length(x)>200) THEN
    RAISE EXCEPTION 'Invalid receipt list.' USING ERRCODE='22023';
  END IF;
  admin := public.is_restaurant_admin_of(_restaurant);
  SELECT coalesce(jsonb_agg(jsonb_build_object('uid',r.record_id,'version',r.version,'closed',r.deleted OR r.payload->>'status' IN ('settled','void','cancelled'),
    'readable',admin OR public.own_recent_receipt(_restaurant,r.record_id),'closedAt',extract(epoch FROM o.closed_at)*1000)), '[]'::jsonb)
  INTO result FROM public.restaurant_records r LEFT JOIN public.receipt_owners o ON o.restaurant_id=r.restaurant_id AND o.order_uid=r.record_id
  WHERE r.restaurant_id=_restaurant AND r.kind='order' AND r.record_id=ANY(_ids);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.receipt_access_state(uuid,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.receipt_access_state(uuid,text[]) TO authenticated,service_role;

-- An exact, single-receipt read; no approval can turn into a bulk history download.
CREATE FUNCTION public.open_receipt_with_code(_restaurant uuid,_bill_no text,_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE receipt jsonb; record_key text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant,auth.uid(),ARRAY['owner','manager','cashier','captain']::public.restaurant_role[])
     OR NOT public.account_is_live(public.account_of(_restaurant)) THEN
    RAISE EXCEPTION 'Current billing staff membership required.' USING ERRCODE='42501';
  END IF;
  IF _bill_no IS NULL OR length(trim(_bill_no)) NOT BETWEEN 3 AND 80 THEN RAISE EXCEPTION 'Enter the exact bill number.' USING ERRCODE='22023'; END IF;
  IF NOT public.is_restaurant_admin_of(_restaurant) AND public.admin_code_step(_restaurant,coalesce(_code,'')) IS NULL THEN RETURN NULL; END IF;
  SELECT payload || jsonb_build_object('uid',record_id), record_id INTO receipt,record_key FROM public.restaurant_records
  WHERE restaurant_id=_restaurant AND kind='order' AND NOT deleted AND payload->>'status' IN ('settled','void','cancelled')
    AND payload->>'billNo'=trim(_bill_no) ORDER BY record_id LIMIT 1;
  IF receipt IS NULL THEN RAISE EXCEPTION 'Receipt unavailable. Check the exact bill number with the admin.' USING ERRCODE='P0002'; END IF;
  INSERT INTO public.account_events(account_id,kind,detail,by_user)
  VALUES(public.account_of(_restaurant),'receipt_access',jsonb_build_object('restaurant',_restaurant,'bill',trim(_bill_no),'record',record_key),auth.uid());
  RETURN receipt;
END $$;
REVOKE ALL ON FUNCTION public.open_receipt_with_code(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_receipt_with_code(uuid,text,text) TO authenticated,service_role;