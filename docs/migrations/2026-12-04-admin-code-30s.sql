-- Admin code changes every 30 seconds instead of 60 (owner, 4 Dec 2026).
-- Must go live together with the app build where ADMIN_CODE_STEP_MS = 30_000 (admin-code.ts):
-- the admin's phone makes the code, the cloud checks it, so both must use the same step.
-- Still ±1 step for clock drift (a code works for about 30–60 s after it appears) and each
-- step once per restaurant. Steps double in number, so codes used under the 60-second
-- step (admin_code_uses) never block new ones.
BEGIN;
CREATE OR REPLACE FUNCTION public.admin_code_step(_restaurant uuid, _code text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE k record; secret bytea; here bigint := floor(extract(epoch FROM clock_timestamp()) * 1000 / 30000); s bigint; mac bytea; o int; bin bigint;
BEGIN
  IF _code !~ '^[0-9]{6}$' THEN RETURN NULL; END IF;
  SELECT * INTO k FROM restaurant_admin_keys WHERE restaurant_id = _restaurant;
  IF NOT FOUND THEN RETURN NULL; END IF;
  secret := decode(k.secret, 'hex');
  FOR s IN here - 1 .. here + 1 LOOP
    CONTINUE WHEN s < floor(k.created_at_ms / 30000.0);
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
COMMIT;
