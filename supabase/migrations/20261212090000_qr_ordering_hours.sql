-- QR ordering hours (owner, 12 Dec 2026): guest QR codes take orders only during the outlet's
-- service windows. The owner or manager sets them per outlet in Settings → Guest ordering
-- (restaurants.ordering.hours = { on, windows: [{ label, from "HH:MM", to "HH:MM" }] }, India time,
-- a window may cross midnight). No hours, or hours off, = always open, as before.
-- Mirrors src/lib/ordering-hours.ts (isOrderingOpen).

CREATE OR REPLACE FUNCTION public.qr_ordering_open(_hours jsonb, _at timestamptz DEFAULT now())
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $function$
DECLARE
  w jsonb;
  n time := (_at AT TIME ZONE 'Asia/Kolkata')::time;
  f time;
  t time;
  counted int := 0;
BEGIN
  IF _hours IS NULL OR jsonb_typeof(_hours) <> 'object' OR NOT coalesce((_hours ->> 'on')::boolean, false)
     OR jsonb_typeof(_hours -> 'windows') <> 'array' THEN
    RETURN true;
  END IF;
  FOR w IN SELECT * FROM jsonb_array_elements(_hours -> 'windows') LOOP
    IF coalesce(w ->> 'from', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR coalesce(w ->> 'to', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
      CONTINUE;
    END IF;
    counted := counted + 1;
    f := (w ->> 'from')::time;
    t := (w ->> 'to')::time;
    IF (f < t AND n >= f AND n < t) OR (f > t AND (n >= f OR n < t)) THEN
      RETURN true;
    END IF;
  END LOOP;
  RETURN counted = 0;
END $function$;

-- Every new guest QR / online order (not Swiggy/Zomato platform rows) must fall in the hours.
CREATE OR REPLACE FUNCTION public.guard_qr_ordering_hours()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  h jsonb;
BEGIN
  IF NEW.platform IS NOT NULL THEN RETURN NEW; END IF;
  SELECT r.ordering -> 'hours' INTO h FROM public.restaurants r WHERE r.id = NEW.restaurant_id;
  IF NOT public.qr_ordering_open(h, now()) THEN
    RAISE EXCEPTION 'QR ordering is closed right now. Please order during the restaurant''s ordering hours.';
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS guard_qr_ordering_hours ON public.guest_orders;
CREATE TRIGGER guard_qr_ordering_hours BEFORE INSERT ON public.guest_orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_qr_ordering_hours();
-- Trigger functions are not callable directly (EXECUTE is checked when the trigger is created).
REVOKE ALL ON FUNCTION public.guard_qr_ordering_hours() FROM PUBLIC, anon, authenticated;

-- The guest page reads only the hours and whether ordering is open now: nothing else of the outlet.
CREATE OR REPLACE FUNCTION public.guest_ordering_hours(_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('hours', coalesce(r.ordering -> 'hours', 'null'::jsonb), 'open', public.qr_ordering_open(r.ordering -> 'hours', now()))
  FROM public.restaurants r WHERE r.slug = left(_slug, 80) LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.guest_ordering_hours(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_ordering_hours(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.qr_ordering_open(jsonb, timestamptz) TO anon, authenticated;

-- TAB Bistro by XTSY (owner, 12 Dec 2026): breakfast 8:45 am–12 pm, dinner 4–11 pm. Only when not
-- already set, so an admin's own change is never overwritten.
UPDATE public.restaurants
SET ordering = jsonb_set(coalesce(ordering, '{}'::jsonb), '{hours}',
  '{"on": true, "windows": [{"label": "Breakfast", "from": "08:45", "to": "12:00"}, {"label": "Dinner", "from": "16:00", "to": "23:00"}]}'::jsonb)
WHERE slug = 'tab-bistro-qr' AND (ordering -> 'hours') IS NULL;
