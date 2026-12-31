-- Menu sections open and close by their own timings or by hand (owner, 31 Dec 2026).
-- settings.sectionHours = { section: [{from,to}] } (India time), settings.sectionOverride =
-- { section: {state, until?} }. Mirrors src/lib/section-hours.ts (sectionState). Staff may still
-- bill a closed section at the counter; guest orders may not.
CREATE OR REPLACE FUNCTION public.menu_section_open(_settings jsonb, _section text, _at timestamptz DEFAULT now())
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $function$
DECLARE o jsonb := _settings -> 'sectionOverride' -> _section; h jsonb := _settings -> 'sectionHours' -> _section;
BEGIN
  IF o ->> 'state' IN ('open', 'closed')
     AND (NOT o ? 'until' OR (jsonb_typeof(o -> 'until') = 'number' AND extract(epoch FROM _at) * 1000 < (o ->> 'until')::numeric)) THEN
    RETURN o ->> 'state' = 'open';
  END IF;
  IF h IS NULL OR jsonb_typeof(h) <> 'array' THEN RETURN true; END IF;
  RETURN public.qr_ordering_open(jsonb_build_object('on', true, 'windows', h), _at);
END $function$;
REVOKE ALL ON FUNCTION public.menu_section_open(jsonb, text, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_closed_menu_sections()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE s jsonb; dish text;
BEGIN
  IF NEW.platform IS NOT NULL OR jsonb_typeof(NEW.lines) IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
  SELECT payload INTO s FROM restaurant_records WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted LIMIT 1;
  IF s IS NULL OR NOT (s ? 'sectionHours' OR s ? 'sectionOverride') THEN RETURN NEW; END IF;
  SELECT m.payload ->> 'name' INTO dish FROM jsonb_array_elements(NEW.lines) l
    JOIN restaurant_records m ON m.restaurant_id = NEW.restaurant_id AND m.kind = 'menu' AND m.record_id = l ->> 'itemId' AND NOT m.deleted
    WHERE NOT public.menu_section_open(s, m.payload ->> 'category', now()) LIMIT 1;
  IF dish IS NOT NULL THEN RAISE EXCEPTION '% is not being served right now. Please remove it and send your order again.', dish; END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.guard_closed_menu_sections() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_closed_menu_sections ON public.guest_orders;
CREATE TRIGGER guard_closed_menu_sections BEFORE INSERT ON public.guest_orders FOR EACH ROW EXECUTE FUNCTION public.guard_closed_menu_sections();

-- The guest page also learns each section's timings and hand changes (never who made them).
CREATE OR REPLACE FUNCTION public.guest_ordering_hours(_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object('hours', coalesce(r.ordering -> 'hours', 'null'::jsonb), 'open', public.qr_ordering_open(r.ordering -> 'hours', now()),
    'sections', (SELECT jsonb_build_object('hours', coalesce(m.payload -> 'sectionHours', '{}'::jsonb),
        'override', (SELECT coalesce(jsonb_object_agg(e.key, e.value - 'by'), '{}'::jsonb)
          FROM jsonb_each(CASE WHEN jsonb_typeof(m.payload -> 'sectionOverride') = 'object' THEN m.payload -> 'sectionOverride' ELSE '{}'::jsonb END) e WHERE jsonb_typeof(e.value) = 'object'))
      FROM public.restaurant_records m WHERE m.restaurant_id = r.id AND m.kind = 'settings' AND NOT m.deleted LIMIT 1))
  FROM public.restaurants r WHERE r.slug = left(_slug, 80) LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.guest_ordering_hours(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_ordering_hours(text) TO anon, authenticated;
