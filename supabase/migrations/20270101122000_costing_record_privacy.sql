-- Dish costing privacy: ordinary staff need selling prices and purchase-item names, not recipes
-- or standard ingredient costs. Admins keep direct reads; approved costing reads continue through
-- approved_staff_records. Staff sync uses the cleaned security-definer read below.

CREATE OR REPLACE FUNCTION public.staff_safe_record_payload(_kind text, _payload jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'pg_catalog', 'public'
AS $function$
  WITH base AS (
    SELECT CASE WHEN _kind = 'menu' THEN _payload - 'recipe' ELSE _payload END AS p
  ), portions AS (
    SELECT CASE
      WHEN _kind = 'menu' AND p ? 'variants' AND jsonb_typeof(p->'variants') = 'array'
      THEN jsonb_set(p, '{variants}', coalesce((
        SELECT jsonb_agg(value - 'recipe') FROM jsonb_array_elements(p->'variants')
      ), '[]'::jsonb), false)
      ELSE p
    END AS p FROM base
  )
  SELECT CASE
    WHEN _kind = 'material' THEN p - 'costPerUnit'
    WHEN _kind = 'menu' AND p ? 'addons' AND jsonb_typeof(p->'addons') = 'array'
    THEN jsonb_set(p, '{addons}', coalesce((
      SELECT jsonb_agg(value - 'recipe') FROM jsonb_array_elements(p->'addons')
    ), '[]'::jsonb), false)
    ELSE p
  END
  FROM portions;
$function$;

-- A cashier with Dish costing explicitly On may receive the full records through the staff read.
-- "On with admin code" stays cleaned here; approved_staff_records checks the fresh approval.
CREATE OR REPLACE FUNCTION public.staff_costing_open(_restaurant uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['cashier']::public.restaurant_role[])
    AND coalesce((
      SELECT r.payload->'rolePolicy'->'cashier'->'actions'->>'dishCosting'
      FROM public.restaurant_records r
      WHERE r.restaurant_id = _restaurant AND r.kind = 'settings' AND NOT r.deleted
      ORDER BY r.updated_at DESC LIMIT 1
    ), 'off') = 'on';
$function$;

CREATE OR REPLACE FUNCTION public.staff_operational_records(
  _restaurant uuid,
  _after timestamptz DEFAULT NULL,
  _after_kind text DEFAULT '',
  _after_id text DEFAULT '',
  _limit integer DEFAULT 500
)
RETURNS TABLE(kind text, record_id text, payload jsonb, deleted boolean, updated_at timestamptz, version bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 WHERE _restaurant IN (SELECT public.readable_restaurant_ids())
  ) THEN
    RAISE EXCEPTION 'Not allowed to read this restaurant.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT r.kind, r.record_id,
      CASE WHEN public.staff_costing_open(_restaurant)
        THEN r.payload ELSE public.staff_safe_record_payload(r.kind, r.payload) END AS payload,
      r.deleted, r.updated_at, r.version
    FROM public.restaurant_records r
    WHERE r.restaurant_id = _restaurant
      AND r.kind IN ('menu', 'material')
      AND NOT r.deleted
      AND (_after IS NULL OR (r.updated_at, r.kind, r.record_id) > (_after, coalesce(_after_kind, ''), coalesce(_after_id, '')))
    ORDER BY r.updated_at, r.kind, r.record_id
    LIMIT least(greatest(coalesce(_limit, 500), 1), 500);
END;
$function$;

REVOKE ALL ON FUNCTION public.staff_safe_record_payload(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_costing_open(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_operational_records(uuid, timestamptz, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_operational_records(uuid, timestamptz, text, text, integer) TO authenticated;

DROP POLICY IF EXISTS selected_costing_record_privacy ON public.restaurant_records;
CREATE POLICY selected_costing_record_privacy ON public.restaurant_records
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (kind NOT IN ('menu', 'material') OR public.is_restaurant_admin_of(restaurant_id));
