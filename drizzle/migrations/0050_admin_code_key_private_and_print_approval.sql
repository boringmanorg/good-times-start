CREATE TABLE public.restaurant_admin_keys (
  restaurant_id uuid PRIMARY KEY REFERENCES public.restaurants(id) ON DELETE CASCADE,
  secret text NOT NULL CHECK (secret ~ '^[0-9a-f]{40}$'),
  created_at_ms bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.restaurant_admin_keys TO service_role;
ALTER TABLE public.restaurant_admin_keys ENABLE ROW LEVEL SECURITY;
-- No client policies: read only through admin_code_key (owner/manager) and admin_code_step.

-- Move existing keys over, then give every restaurant a fresh secret (the old one was readable by staff).
INSERT INTO public.restaurant_admin_keys (restaurant_id, secret, created_at_ms)
SELECT DISTINCT ON (restaurant_id) restaurant_id,
       encode(extensions.gen_random_bytes(20), 'hex'),
       floor(extract(epoch FROM now()) * 1000)::bigint
FROM public.restaurant_records
WHERE kind = 'settings' AND NOT deleted AND coalesce(payload #>> '{adminCode,secret}', '') ~ '^[0-9a-f]{40}$'
ORDER BY restaurant_id, updated_at DESC
ON CONFLICT (restaurant_id) DO NOTHING;

-- Settings never carry the secret again.
CREATE OR REPLACE FUNCTION public.strip_settings_admin_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.kind = 'settings' AND NEW.payload ? 'adminCode' THEN
    NEW.payload := NEW.payload - 'adminCode';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.strip_settings_admin_code() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_strip_settings_admin_code ON public.restaurant_records;
CREATE TRIGGER a_strip_settings_admin_code BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW EXECUTE FUNCTION public.strip_settings_admin_code();

UPDATE public.restaurant_records SET payload = payload - 'adminCode', updated_at = now()
WHERE kind = 'settings' AND payload ? 'adminCode';

CREATE OR REPLACE FUNCTION public.admin_code_step(_restaurant uuid, _code text)
 RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE k record; secret bytea; here bigint := floor(extract(epoch FROM clock_timestamp()) * 1000 / 60000); s bigint; mac bytea; o int; bin bigint;
BEGIN
  IF _code !~ '^[0-9]{6}$' THEN RETURN NULL; END IF;
  SELECT * INTO k FROM restaurant_admin_keys WHERE restaurant_id = _restaurant;
  IF NOT FOUND THEN RETURN NULL; END IF;
  secret := decode(k.secret, 'hex');
  FOR s IN here - 1 .. here + 1 LOOP
    CONTINUE WHEN s < floor(k.created_at_ms / 60000.0);
    CONTINUE WHEN EXISTS (SELECT 1 FROM admin_code_uses u WHERE u.restaurant_id = _restaurant AND u.step >= s);
    mac := hmac(int8send(s), secret, 'sha256');
    o := get_byte(mac, 31) & 15;
    bin := ((get_byte(mac, o) & 127)::bigint << 24) | (get_byte(mac, o + 1)::bigint << 16) | (get_byte(mac, o + 2)::bigint << 8) | get_byte(mac, o + 3)::bigint;
    IF lpad((bin % 1000000)::text, 6, '0') = _code THEN
      INSERT INTO admin_code_uses (restaurant_id, step) VALUES (_restaurant, s) ON CONFLICT DO NOTHING;
      RETURN s;
    END IF;
  END LOOP;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_code_key(_restaurant uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE k record;
BEGIN
  IF auth.uid() IS NULL OR NOT (is_platform_admin() OR has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[])) THEN
    RAISE EXCEPTION 'Only the owner or a manager can see the admin code' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO k FROM restaurant_admin_keys WHERE restaurant_id = _restaurant;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('secret', k.secret, 'createdAt', k.created_at_ms);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_code_key(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_code_key(uuid) TO authenticated, service_role;

-- Make a new key (p_on = true) or turn the code off (false). Owner/manager only.
CREATE OR REPLACE FUNCTION public.set_admin_code_key(_restaurant uuid, _on boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (is_platform_admin() OR has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[])) THEN
    RAISE EXCEPTION 'Only the owner or a manager can change the admin code' USING ERRCODE = '42501';
  END IF;
  IF NOT _on THEN
    DELETE FROM restaurant_admin_keys WHERE restaurant_id = _restaurant;
    RETURN NULL;
  END IF;
  INSERT INTO restaurant_admin_keys (restaurant_id, secret, created_at_ms, updated_at)
  VALUES (_restaurant, encode(gen_random_bytes(20), 'hex'), floor(extract(epoch FROM now()) * 1000)::bigint, now())
  ON CONFLICT (restaurant_id) DO UPDATE SET secret = EXCLUDED.secret, created_at_ms = EXCLUDED.created_at_ms, updated_at = now();
  RETURN public.admin_code_key(_restaurant);
END $$;
REVOKE EXECUTE ON FUNCTION public.set_admin_code_key(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_admin_code_key(uuid, boolean) TO authenticated, service_role;

-- Printing a running bill with the admin code: checked in the cloud.
ALTER TABLE public.settle_approvals ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'settle';

CREATE OR REPLACE FUNCTION public.approve_bill_print(_restaurant uuid, _code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can print bills' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose) VALUES (_restaurant, auth.uid(), 'print') RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.approve_bill_print(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.approve_bill_print(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_bill_print_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); r text; mode text; appr uuid;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR NEW.deleted OR coalesce(NEW.payload->>'status','') <> 'held' THEN RETURN NEW; END IF;
  IF coalesce(trim(NEW.payload->>'billNo'), '') = '' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(trim(OLD.payload->>'billNo'), '') <> '' THEN RETURN NEW; END IF;
  IF is_platform_admin() OR has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;
  SELECT m.role::text INTO r FROM restaurant_members m WHERE m.restaurant_id = NEW.restaurant_id AND m.user_id = uid LIMIT 1;
  IF r NOT IN ('cashier','captain') THEN RETURN NEW; END IF;
  SELECT payload #>> ARRAY['rolePolicy', r, 'actions', 'billPrint'] INTO mode FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  IF mode = 'off' THEN RAISE EXCEPTION 'Printing bills is switched off for this role' USING ERRCODE = '42501'; END IF;
  IF mode = 'pin' THEN
    SELECT a.id INTO appr FROM settle_approvals a
     WHERE a.id::text = NEW.payload->>'printApproval' AND a.purpose = 'print'
       AND a.restaurant_id = NEW.restaurant_id AND a.user_id = uid
       AND a.created_at > now() - interval '15 minutes'
       AND (a.bill_key IS NULL OR a.bill_key = NEW.record_id)
     FOR UPDATE;
    IF appr IS NULL THEN
      RAISE EXCEPTION 'Printing this bill needs the admin code, checked online' USING ERRCODE = '42501';
    END IF;
    UPDATE settle_approvals SET bill_key = NEW.record_id WHERE id = appr AND bill_key IS NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_bill_print_number() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_bill_print_number ON public.restaurant_records;
CREATE TRIGGER guard_bill_print_number BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_bill_print_number();

-- Settlement approvals only count for settling.
CREATE OR REPLACE FUNCTION public.approve_settlement(_restaurant uuid, _code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner, a manager or a cashier can settle bills' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose) VALUES (_restaurant, auth.uid(), 'settle') RETURNING id INTO new_id;
  RETURN new_id;
END $$;