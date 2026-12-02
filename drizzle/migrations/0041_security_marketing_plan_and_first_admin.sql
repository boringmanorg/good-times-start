CREATE OR REPLACE FUNCTION public.create_restaurant(_name text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE rid uuid; aid uuid; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'This is a private system. Ask the owner to invite you.';
  END IF;
  IF length(trim(coalesce(_name,''))) = 0 THEN RAISE EXCEPTION 'Restaurant name is required'; END IF;
  INSERT INTO accounts (name, owner_id, plan_id, status, trial_ends_at) VALUES (trim(_name), uid, 'owner', 'active', NULL) RETURNING id INTO aid;
  INSERT INTO restaurants (name, created_by, account_id, slug) VALUES (trim(_name), uid, aid, unique_slug(_name)) RETURNING id INTO rid;
  INSERT INTO restaurant_members (restaurant_id, user_id, role, display_name, email)
  SELECT rid, uid, 'owner', coalesce((SELECT display_name FROM profiles WHERE id = uid), ''), coalesce((SELECT email FROM auth.users WHERE id = uid), '');
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (aid, 'signup', jsonb_build_object('outlet', rid), uid);
  RETURN rid;
END $function$;

DROP POLICY IF EXISTS "admins manage campaigns" ON public.marketing_campaigns;
CREATE POLICY "admins manage campaigns" ON public.marketing_campaigns FOR ALL TO authenticated
USING (has_restaurant_role(restaurant_id, (select auth.uid()), ARRAY['owner','manager']::restaurant_role[]) AND account_feature(account_of(restaurant_id), 'marketing'))
WITH CHECK (has_restaurant_role(restaurant_id, (select auth.uid()), ARRAY['owner','manager']::restaurant_role[]) AND account_feature(account_of(restaurant_id), 'marketing'));

DROP POLICY IF EXISTS "admins manage sends" ON public.marketing_sends;
CREATE POLICY "admins manage sends" ON public.marketing_sends FOR ALL TO authenticated
USING (has_restaurant_role(restaurant_id, (select auth.uid()), ARRAY['owner','manager']::restaurant_role[]) AND account_feature(account_of(restaurant_id), 'marketing'))
WITH CHECK (has_restaurant_role(restaurant_id, (select auth.uid()), ARRAY['owner','manager']::restaurant_role[]) AND account_feature(account_of(restaurant_id), 'marketing'));

DROP POLICY IF EXISTS "admins read scans" ON public.qr_scans;
CREATE POLICY "admins read scans" ON public.qr_scans FOR SELECT TO authenticated
USING (has_restaurant_role(restaurant_id, (select auth.uid()), ARRAY['owner','manager']::restaurant_role[]) AND account_feature(account_of(restaurant_id), 'marketing'));

CREATE OR REPLACE FUNCTION public.guard_branding_feature()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR is_platform_admin() THEN RETURN NEW; END IF;
  IF (NEW.branding IS DISTINCT FROM OLD.branding OR NEW.marketing IS DISTINCT FROM OLD.marketing)
     AND NOT account_feature(NEW.account_id, 'marketing') THEN
    RAISE EXCEPTION 'Branding and marketing settings are not part of this outlet''s plan';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_branding_feature() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS guard_branding_feature ON public.restaurants;
CREATE TRIGGER guard_branding_feature BEFORE UPDATE ON public.restaurants
FOR EACH ROW EXECUTE FUNCTION public.guard_branding_feature();