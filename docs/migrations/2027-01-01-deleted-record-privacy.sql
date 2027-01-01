-- Admins retain recovery/audit access. Other members receive only deletion identities.
CREATE POLICY selected_deleted_record_privacy ON public.restaurant_records
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT deleted OR public.has_restaurant_role(restaurant_id, (SELECT auth.uid()), ARRAY['owner','manager']::public.restaurant_role[]));
CREATE OR REPLACE FUNCTION public.deleted_record_notices(_restaurant uuid, _since timestamptz DEFAULT NULL, _offset integer DEFAULT 0)
RETURNS TABLE(kind text, record_id text, updated_at timestamptz, version bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.readable_restaurant_ids() r WHERE r = _restaurant) THEN
    RAISE EXCEPTION 'Not allowed to read this outlet' USING ERRCODE = '42501';
  END IF;
  IF _offset IS NULL OR _offset < 0 OR _offset > 1000000 THEN RAISE EXCEPTION 'Invalid page'; END IF;
  RETURN QUERY SELECT rr.kind, rr.record_id, rr.updated_at, rr.version
    FROM public.restaurant_records rr
    WHERE rr.restaurant_id = _restaurant AND rr.deleted AND rr.kind <> 'customer'
      AND (rr.kind NOT IN ('ledger','day_close') OR public.has_restaurant_role(_restaurant,auth.uid(),ARRAY['owner','manager']::public.restaurant_role[]))
      AND (_since IS NULL OR rr.updated_at >= _since)
    ORDER BY rr.updated_at, rr.kind, rr.record_id LIMIT 500 OFFSET _offset;
END $$;
REVOKE ALL ON FUNCTION public.deleted_record_notices(uuid,timestamptz,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deleted_record_notices(uuid,timestamptz,integer) TO authenticated, service_role;
