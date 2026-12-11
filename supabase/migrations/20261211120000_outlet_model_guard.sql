-- Business models (owner, 11 Dec 2026): each outlet runs one model (Restaurant, Café, Cloud
-- kitchen, Bar / Pub, Hotel + Restaurant, Hotel + Café, Hostel + Restaurant, Hostel + Café),
-- kept in restaurants.branding.model. Only the XTSY super admin sets it (console, service role).
-- Owners save the whole branding object from the app (logo, colours, links), so their saves keep
-- the model and the product exactly as they were.

CREATE OR REPLACE FUNCTION public.guard_outlet_model()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- The server (service role, no signed-in user) and super admins may change it.
  IF auth.uid() IS NULL OR public.is_platform_admin() THEN
    RETURN NEW;
  END IF;
  NEW.branding := (coalesce(NEW.branding, '{}'::jsonb) - 'model' - 'product')
    || jsonb_strip_nulls(jsonb_build_object(
         'model', coalesce(OLD.branding, '{}'::jsonb) -> 'model',
         'product', coalesce(OLD.branding, '{}'::jsonb) -> 'product'));
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.guard_outlet_model() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_outlet_model ON public.restaurants;
CREATE TRIGGER guard_outlet_model
  BEFORE UPDATE OF branding ON public.restaurants
  FOR EACH ROW EXECUTE FUNCTION public.guard_outlet_model();

-- Older model names read the same way in the apps; store the new ones.
UPDATE public.restaurants
   SET branding = branding || jsonb_build_object('model',
         CASE branding->>'model' WHEN 'fine_dine' THEN 'restaurant' WHEN 'hotel' THEN 'hotel_restaurant' END)
 WHERE branding->>'model' IN ('fine_dine', 'hotel');

-- TAB Bistro by XTSY serves XTSY Travellers Hostel's rooms (owner, 11 Dec 2026).
UPDATE public.restaurants
   SET branding = coalesce(branding, '{}'::jsonb) || '{"model": "hostel_restaurant"}'::jsonb
 WHERE slug = 'tab-bistro-qr';
