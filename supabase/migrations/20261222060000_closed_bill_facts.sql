-- A counter cannot read bills an admin closed more than 2 hours ago (records read policy), so it took
-- them for "missing", kept its own stale copies and sent them to the admin as held back (owner,
-- 22 Dec 2026: D2 POS/0237 + POS/0362 and Hut 1 POS/0238 + POS/0364, all closed, kept reappearing).

-- 1. What the cloud says about bills a counter holds: closed or not, number, times and what the
--    kitchen was sent. No payments, guest or line details: the counter already has its own copy.
CREATE OR REPLACE FUNCTION public.closed_bill_facts(_restaurant uuid, _ids text[])
RETURNS TABLE (record_id text, continuation_of text, deleted boolean, status text, bill_no text,
               settled_at bigint, cancelled_at bigint, kot_submitted jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant) THEN
    RAISE EXCEPTION 'Not a member of this restaurant' USING ERRCODE = '42501';
  END IF;
  IF coalesce(array_length(_ids, 1), 0) > 200 THEN
    RAISE EXCEPTION 'Too many bills at once' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT r.record_id, r.payload->>'continuationOf', r.deleted, r.payload->>'status', r.payload->>'billNo',
           CASE WHEN (r.payload->>'settledAt') ~ '^\d+$' THEN (r.payload->>'settledAt')::bigint END,
           CASE WHEN (r.payload->>'cancelledAt') ~ '^\d+$' THEN (r.payload->>'cancelledAt')::bigint END,
           coalesce(r.payload->'kotSubmittedQty', '{}'::jsonb)
      FROM public.restaurant_records r
     WHERE r.restaurant_id = _restaurant AND r.kind = 'order'
       AND (r.record_id = ANY(_ids) OR r.payload->>'continuationOf' = ANY(_ids));
END $$;
REVOKE ALL ON FUNCTION public.closed_bill_facts(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.closed_bill_facts(uuid, text[]) TO authenticated;

-- 2. A held copy of a bill the cloud already has closed (or removed), or of a kitchen ticket the
--    cloud already has, is stale: it never reaches the admin.
CREATE OR REPLACE FUNCTION public.skip_stale_held_bill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.kind = 'order' AND EXISTS (
       SELECT 1 FROM public.restaurant_records r
        WHERE r.restaurant_id = NEW.restaurant_id AND r.kind = 'order' AND r.record_id = NEW.record_id
          AND (r.deleted OR coalesce(r.payload->>'status', '') IN ('settled', 'void', 'cancelled'))) THEN
    RETURN NULL;
  END IF;
  IF NEW.kind = 'kot' AND EXISTS (
       SELECT 1 FROM public.restaurant_records r
        WHERE r.restaurant_id = NEW.restaurant_id AND r.kind = 'kot' AND r.record_id = NEW.record_id) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.skip_stale_held_bill() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS skip_stale_held_bill ON public.held_bills;
CREATE TRIGGER skip_stale_held_bill BEFORE INSERT OR UPDATE ON public.held_bills
  FOR EACH ROW EXECUTE FUNCTION public.skip_stale_held_bill();

-- 3. Clear the stale copies already waiting.
DELETE FROM public.held_bills h
 WHERE (h.kind = 'order' AND EXISTS (
         SELECT 1 FROM public.restaurant_records r
          WHERE r.restaurant_id = h.restaurant_id AND r.kind = 'order' AND r.record_id = h.record_id
            AND (r.deleted OR coalesce(r.payload->>'status', '') IN ('settled', 'void', 'cancelled'))))
    OR (h.kind = 'kot' AND EXISTS (
         SELECT 1 FROM public.restaurant_records r
          WHERE r.restaurant_id = h.restaurant_id AND r.kind = 'kot' AND r.record_id = h.record_id));
