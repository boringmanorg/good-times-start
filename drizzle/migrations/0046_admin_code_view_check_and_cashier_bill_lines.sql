CREATE OR REPLACE FUNCTION public.verify_admin_code(_restaurant uuid, _code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant) THEN
    RAISE EXCEPTION 'Restaurant membership required' USING ERRCODE = '42501';
  END IF;
  RETURN public.admin_code_step(_restaurant, coalesce(_code, '')) IS NOT NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.verify_admin_code(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.verify_admin_code(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_cashier_bill_lines()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); l jsonb; s numeric := 0; q numeric; p numeric; sub numeric;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR NEW.deleted OR coalesce(NEW.payload->>'status','') <> 'settled' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status','') = 'settled' THEN RETURN NEW; END IF;
  IF is_platform_admin() OR has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;
  IF jsonb_typeof(NEW.payload->'lines') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF; -- guard_settle_role refuses
  FOR l IN SELECT * FROM jsonb_array_elements(NEW.payload->'lines') LOOP
    IF coalesce(l->>'qty','') !~ '^[0-9]+(\.[0-9]+)?$' OR coalesce(l->>'price','') !~ '^[0-9]+(\.[0-9]+)?$' THEN
      RAISE EXCEPTION 'Every item on a settled bill needs a price and quantity' USING ERRCODE = '23514';
    END IF;
    q := (l->>'qty')::numeric; p := (l->>'price')::numeric;
    IF q <= 0 OR q > 999 THEN RAISE EXCEPTION 'Item quantity on a bill must be between 1 and 999' USING ERRCODE = '23514'; END IF;
    s := s + q * p;
  END LOOP;
  IF coalesce(NEW.payload->>'subtotal','') !~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    RAISE EXCEPTION 'A settled bill needs its subtotal' USING ERRCODE = '23514';
  END IF;
  sub := (NEW.payload->>'subtotal')::numeric;
  IF abs(sub - s) > 1 THEN
    RAISE EXCEPTION 'Bill subtotal does not match its items' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_cashier_bill_lines() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_cashier_bill_lines ON public.restaurant_records;
CREATE TRIGGER guard_cashier_bill_lines BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_bill_lines();