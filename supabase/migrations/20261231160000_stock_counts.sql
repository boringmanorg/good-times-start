-- Purchase -> Stock count (31 Dec 2026): a stock_entry of type 'count' holds the quantities found on the shelf.
-- The bill desk and administrators may record one; only administrators correct or delete it.
-- Everything else protect_purchase_ledger enforces is unchanged: the two blocks are added to the live function.
CREATE OR REPLACE FUNCTION public.check_stock_count(_payload jsonb)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO 'pg_catalog', 'public' AS $f$
DECLARE line jsonb;
BEGIN
  IF jsonb_typeof(_payload->'at') IS DISTINCT FROM 'number' OR jsonb_typeof(_payload->'items') IS DISTINCT FROM 'array'
     OR jsonb_array_length(_payload->'items') NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'A stock count needs a date and at least one item.' USING ERRCODE = '22023';
  END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(_payload->'items') LOOP
    IF jsonb_typeof(line->'qty') IS DISTINCT FROM 'number' OR (line->>'qty')::numeric < 0 OR coalesce(line->>'materialId','') = '' THEN
      RAISE EXCEPTION 'Counted quantities must be 0 or more.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF (SELECT count(*) <> count(DISTINCT value->>'materialId') FROM jsonb_array_elements(_payload->'items')) THEN
    RAISE EXCEPTION 'An item is on this count twice.' USING ERRCODE = '22023';
  END IF;
END $f$;
REVOKE ALL ON FUNCTION public.check_stock_count(jsonb) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  def text := pg_get_functiondef('public.protect_purchase_ledger()'::regprocedure);
  edit_at text := $a$    -- An admin approves or rejects a supplier return the bill desk sent; nothing else about it changes.$a$;
  new_at text := $a$  IF NEW.deleted THEN RAISE EXCEPTION 'Purchase records cannot be deleted.' USING ERRCODE = '42501'; END IF;$a$;
BEGIN
  IF position('check_stock_count' IN def) > 0 THEN RETURN; END IF;
  IF position(edit_at IN def) = 0 OR position(new_at IN def) = 0 THEN RAISE EXCEPTION 'protect_purchase_ledger has changed; update this migration.'; END IF;
  def := replace(def, edit_at, $b$    -- Stock counts: administrators correct or delete them; the date and who counted stay.
    IF NEW.kind = 'stock_entry' AND NOT prior.deleted AND prior.payload->>'type' = 'count'
       AND (NEW.deleted OR NEW.payload IS DISTINCT FROM prior.payload) THEN
      IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]) THEN
        RAISE EXCEPTION 'Only restaurant administrators can correct or delete a stock count.' USING ERRCODE = '42501';
      END IF;
      IF NEW.deleted THEN RETURN NEW; END IF;
      IF (NEW.payload - 'items' - 'version' - 'updatedAt') IS DISTINCT FROM (prior.payload - 'items' - 'version' - 'updatedAt') THEN
        RAISE EXCEPTION 'Only the quantities of a stock count can be corrected.' USING ERRCODE = '42501';
      END IF;
      PERFORM public.check_stock_count(NEW.payload);
      RETURN NEW;
    END IF;
$b$ || edit_at);
  def := replace(def, new_at, new_at || $b$
  IF NEW.kind = 'stock_entry' AND NEW.payload->>'type' = 'count' THEN
    IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager','cashier']::public.restaurant_role[]) THEN
      RAISE EXCEPTION 'Only the bill desk and administrators can record a stock count.' USING ERRCODE = '42501';
    END IF;
    PERFORM public.check_stock_count(NEW.payload);
    IF (NEW.payload->>'at')::numeric > current_ms + 600000 THEN RAISE EXCEPTION 'The date can''t be in the future.' USING ERRCODE = '22023'; END IF;
    RETURN NEW;
  END IF;$b$);
  EXECUTE def;
END $do$;
