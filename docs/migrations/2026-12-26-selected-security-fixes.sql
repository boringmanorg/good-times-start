-- Only the selected guest replay, membership, deleted guest and invitation findings.
CREATE OR REPLACE FUNCTION public.guard_guest_order_transition()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NOT (
    (OLD.status = 'new' AND NEW.status IN ('accepted','rejected','cancelled')) OR
    (OLD.status = 'accepted' AND NEW.status IN ('ready','completed','cancelled')) OR
    -- A failed claim can be released only before it has been linked to a bill.
    (OLD.status = 'accepted' AND NEW.status = 'new' AND OLD.order_uid IS NULL AND NEW.order_uid IS NULL) OR
    (OLD.status = 'ready' AND NEW.status IN ('completed','cancelled'))
  ) THEN
    RAISE EXCEPTION 'This order cannot be reopened or moved backwards' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_guest_order_transition() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_guest_order_transition ON public.guest_orders;
CREATE TRIGGER guard_guest_order_transition BEFORE UPDATE ON public.guest_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_guest_order_transition();

-- Restrictive rules combine with existing membership/readability rules, never replace them.
DROP POLICY IF EXISTS selected_member_privacy ON public.restaurant_members;
CREATE POLICY selected_member_privacy ON public.restaurant_members AS RESTRICTIVE
FOR SELECT TO authenticated USING (
  user_id = auth.uid() OR public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[])
);
DROP POLICY IF EXISTS selected_deleted_guest_privacy ON public.restaurant_records;
CREATE POLICY selected_deleted_guest_privacy ON public.restaurant_records AS RESTRICTIVE
FOR SELECT TO authenticated USING (kind <> 'customer' OR NOT deleted);

-- Deletion notices contain only digests, not the phone-number record keys or guest payloads.
CREATE OR REPLACE FUNCTION public.deleted_guest_keys(_restaurant uuid, _since timestamptz DEFAULT NULL, _offset integer DEFAULT 0)
RETURNS TABLE(key_hash text, updated_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_member(_restaurant, auth.uid())
     OR NOT EXISTS (SELECT 1 FROM public.readable_restaurant_ids() r WHERE r = _restaurant) THEN
    RAISE EXCEPTION 'Restaurant access required' USING ERRCODE = '42501';
  END IF;
  IF _offset IS NULL OR _offset < 0 THEN RAISE EXCEPTION 'Invalid page'; END IF;
  RETURN QUERY SELECT encode(sha256(convert_to(r.record_id, 'UTF8')), 'hex'), r.updated_at
    FROM public.restaurant_records r
    WHERE r.restaurant_id = _restaurant AND r.kind = 'customer' AND r.deleted
      AND (_since IS NULL OR r.updated_at >= _since)
    ORDER BY r.updated_at, r.record_id LIMIT 500 OFFSET _offset;
END $$;
REVOKE ALL ON FUNCTION public.deleted_guest_keys(uuid,timestamptz,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deleted_guest_keys(uuid,timestamptz,integer) TO authenticated;

-- Serialize acceptance against inviter membership removal/demotion.
CREATE OR REPLACE FUNCTION public.accept_restaurant_invites()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE caller uuid := auth.uid(); caller_email text; invite public.restaurant_invites; inviter public.restaurant_members;
BEGIN
  IF caller IS NULL THEN RETURN; END IF;
  SELECT lower(u.email) INTO caller_email FROM auth.users u
    WHERE u.id = caller AND u.email_confirmed_at IS NOT NULL;
  IF coalesce(caller_email,'') = '' THEN RETURN; END IF;
  FOR invite IN SELECT i.* FROM public.restaurant_invites i WHERE lower(i.email) = caller_email FOR UPDATE LOOP
    SELECT m.* INTO inviter FROM public.restaurant_members m
      WHERE m.restaurant_id = invite.restaurant_id AND m.user_id = invite.invited_by
        AND m.role IN ('owner','manager') FOR SHARE;
    IF NOT FOUND THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.staff_logins s WHERE s.restaurant_id = invite.restaurant_id
      AND s.user_id = invite.invited_by AND NOT s.active) THEN CONTINUE; END IF;
    INSERT INTO public.restaurant_members(restaurant_id,user_id,role,display_name,email)
      SELECT invite.restaurant_id,caller,invite.role,coalesce((SELECT p.display_name FROM public.profiles p WHERE p.id=caller),''),caller_email
      ON CONFLICT (restaurant_id,user_id) DO NOTHING;
    DELETE FROM public.restaurant_invites WHERE id = invite.id;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.accept_restaurant_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_restaurant_invites() TO authenticated, service_role;
