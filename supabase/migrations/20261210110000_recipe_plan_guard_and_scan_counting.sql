-- Security review, 10 Dec 2026.
--
-- 1. Recipe costing is a paid feature. A signed-in member of an outlet whose plan has no recipe
--    costing can no longer save a new or changed recipe on a dish (item, portion or add-on).
--    Recipes the outlet already has stay as they are and may be removed; they are the outlet's
--    own data. The server and XTSY's console are unaffected.
CREATE OR REPLACE FUNCTION public.menu_recipe_values(_payload jsonb)
RETURNS SETOF jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT r FROM (
    SELECT _payload -> 'recipe' AS r
    UNION ALL
    SELECT v -> 'recipe' FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(_payload -> 'variants') = 'array' THEN _payload -> 'variants' ELSE '[]'::jsonb END) v
    UNION ALL
    SELECT a -> 'recipe' FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(_payload -> 'addons') = 'array' THEN _payload -> 'addons' ELSE '[]'::jsonb END) a
  ) x
  WHERE r IS NOT NULL AND r <> 'null'::jsonb AND r <> '[]'::jsonb
$function$;

CREATE OR REPLACE FUNCTION public.guard_recipe_feature()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR is_platform_admin() THEN RETURN NEW; END IF;
  IF account_feature(account_of(NEW.restaurant_id), 'recipes') THEN RETURN NEW; END IF;
  IF EXISTS (
    SELECT 1 FROM menu_recipe_values(NEW.payload) n
    WHERE TG_OP = 'INSERT' OR NOT EXISTS (SELECT 1 FROM menu_recipe_values(OLD.payload) o WHERE o = n)
  ) THEN
    RAISE EXCEPTION 'Recipe costing isn''t part of this outlet''s plan.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.menu_recipe_values(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_recipe_feature() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS restaurant_records_recipe_feature ON public.restaurant_records;
CREATE TRIGGER restaurant_records_recipe_feature
  BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW WHEN (NEW.kind = 'menu')
  EXECUTE FUNCTION public.guard_recipe_feature();

-- 2. Menu opens were counted by a call anyone on the internet could repeat for any outlet, so the
--    numbers could be inflated. Nobody outside the server can call it any more; Marketing results
--    now show guest orders per QR code, which come from real orders. Old counts are kept.
REVOKE ALL ON FUNCTION public.log_qr_scan(text, text) FROM PUBLIC, anon, authenticated;
