CREATE OR REPLACE FUNCTION public.guard_booking_entitlement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE account uuid;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.table_id IS NOT DISTINCT FROM OLD.table_id
     AND NEW.restaurant_id IS NOT DISTINCT FROM OLD.restaurant_id THEN RETURN NEW; END IF;
  SELECT r.account_id INTO account FROM public.restaurants r WHERE r.id = NEW.restaurant_id;
  IF account IS NULL OR NOT public.account_is_live(account)
     OR NOT public.account_feature(account, 'bookings') THEN
    RAISE EXCEPTION 'Table bookings are not available on the current subscription' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER enforce_booking_entitlement
BEFORE UPDATE ON public.guest_reservations
FOR EACH ROW EXECUTE FUNCTION public.guard_booking_entitlement();
REVOKE ALL ON FUNCTION public.guard_booking_entitlement() FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.guard_booking_entitlement() IS 'Checks booking entitlement for staff status and table transitions, including manage_guest_reservation and allot_guest_reservation. Existing role and transition checks stay in their RPCs.';