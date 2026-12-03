-- Security warnings, 4 Dec 2026 (owner asked: fix the pending security warnings).
--
-- 1. public_storefront no longer sends guests the restaurant's dining-table list.
--    The guest page needs only the rooms (in-house room picker) and, for an old printed
--    table card (/order/<slug>?table=<id>), that ONE table. Dining tables are sent only
--    when asked for by id with _table. Guests never saw table status; now they don't get
--    the table names either (owner rule: guests never see tables, staff allot them).
--    The client passes _table only when the link carries ?table=, and falls back to the
--    old one-argument call if this migration isn't applied yet, so either order is safe.
--
-- 2. Trigger-only SECURITY DEFINER functions are not callable by anon/authenticated.
--    Called directly they only error ("trigger functions can only be called as triggers"),
--    but the database linter reports them. EXECUTE is checked only when a trigger is
--    created, never when it fires, so the triggers keep working.
--
-- 3. slugify gets a fixed search_path (linter: function_search_path_mutable).

BEGIN;

-- 1 ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.public_storefront(text);

CREATE FUNCTION public.public_storefront(_slug text, _table text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rr restaurants; s jsonb; qr boolean; web boolean; menu jsonb; tbls jsonb;
BEGIN
  SELECT * INTO rr FROM restaurants WHERE slug = lower(trim(_slug));
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT payload INTO s FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'settings' AND NOT deleted LIMIT 1;
  s := coalesce(s, '{}'::jsonb);
  qr := coalesce((rr.ordering ->> 'table')::boolean, false) AND account_feature(rr.account_id, 'qr_ordering');
  web := coalesce((rr.ordering ->> 'online')::boolean, false) AND account_feature(rr.account_id, 'online_ordering');
  IF qr OR web THEN
    SELECT coalesce(jsonb_agg(
      (m.payload - 'recipe' - 'stockTracked' - 'prices') || jsonb_build_object(
        'id', m.record_id,
        'takeawayPrice', m.payload #> '{prices,takeaway}',
        'variants', (SELECT coalesce(jsonb_agg(v - 'recipe'), '[]'::jsonb) FROM jsonb_array_elements(coalesce(m.payload -> 'variants', '[]'::jsonb)) v),
        'addons', (SELECT coalesce(jsonb_agg(a - 'recipe'), '[]'::jsonb) FROM jsonb_array_elements(coalesce(m.payload -> 'addons', '[]'::jsonb)) a))
      ORDER BY m.payload ->> 'category', m.payload ->> 'name'), '[]'::jsonb)
    INTO menu
    FROM restaurant_records m
    WHERE m.restaurant_id = rr.id AND m.kind = 'menu' AND NOT m.deleted AND coalesce((m.payload ->> 'available')::boolean, true);
  END IF;
  IF qr THEN
    -- Rooms (section "Room"/"Rooms", same rule as isRoomSection in room-logic.ts) plus the scanned table only.
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.record_id, 'label', t.payload ->> 'label', 'section', t.payload ->> 'section') ORDER BY t.payload ->> 'section', t.payload ->> 'label'), '[]'::jsonb)
    INTO tbls FROM restaurant_records t
    WHERE t.restaurant_id = rr.id AND t.kind = 'table' AND NOT t.deleted
      AND (trim(coalesce(t.payload ->> 'section', '')) ~* '^rooms?$'
           OR (_table IS NOT NULL AND t.record_id = left(_table, 120)));
  END IF;
  RETURN jsonb_build_object(
    'id', rr.id, 'slug', rr.slug,
    'name', coalesce(nullif(s ->> 'name', ''), rr.name),
    'address', coalesce(s ->> 'address', ''), 'phone', coalesce(s ->> 'phone', ''), 'fssai', coalesce(s ->> 'fssai', ''),
    'upiVpa', CASE WHEN coalesce((rr.ordering ->> 'upi')::boolean, false) THEN coalesce(s ->> 'upiVpa', '') ELSE '' END,
    'gstMode', coalesce(s ->> 'gstMode', 'regular'), 'pricesIncludeGst', coalesce((s ->> 'pricesIncludeGst')::boolean, false),
    'categoryOrder', coalesce(s -> 'categoryOrder', '[]'::jsonb),
    'qr', qr, 'online', web, 'paused', coalesce((rr.ordering ->> 'paused')::boolean, false),
    'prepMinutes', coalesce((rr.ordering ->> 'prepMinutes')::integer, 20),
    'minOrder', coalesce((rr.ordering ->> 'minOrder')::numeric, 0),
    'message', coalesce(rr.ordering ->> 'message', ''),
    'live', account_is_live(rr.account_id),
    'branding', coalesce(rr.branding, '{}'::jsonb),
    'menu', coalesce(menu, '[]'::jsonb), 'tables', coalesce(tbls, '[]'::jsonb), 'rooms', coalesce(rr.ordering -> 'rooms', '{}'::jsonb));
END $function$;

REVOKE ALL ON FUNCTION public.public_storefront(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_storefront(text, text) TO anon, authenticated, service_role;

-- 2 ---------------------------------------------------------------------------
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

-- 3 ---------------------------------------------------------------------------
ALTER FUNCTION public.slugify(text) SET search_path = public;

COMMIT;
