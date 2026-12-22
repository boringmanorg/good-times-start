-- Lovable security scan, 22 Dec 2026 night. The scan reads the retired Lovable Cloud database;
-- these are the findings that also hold on the live database (wxwqandzadyzpnfqrimv).

-- 1. (critical) The old rotating void code (restaurant_void_totp / verify_void_approval_code)
--    is not used by any app screen and could be guessed without limit. Nobody may call it now;
--    staff still can't void a settled bill (protect_closed_bills needs an approval row that only
--    this function could create), and owners/managers void with a reason as before.
revoke all on function public.verify_void_approval_code(uuid, text, text) from public, anon, authenticated;
revoke all on function public.get_void_approval_code() from public, anon, authenticated;
revoke all on function public.setup_void_approval_code() from public, anon, authenticated;

-- 2. The 6-digit admin code: wrong guesses were unlimited. Every check for an outlet now waits
--    its turn and a wrong code costs 2 seconds, so guessing takes days instead of minutes.
--    (A right code is unaffected; a counted failure can't be stored because the caller's error
--    rolls the transaction back, so the delay is the limit.)
create or replace function public.admin_code_step(_restaurant uuid, _code text)
returns bigint language plpgsql security definer set search_path to 'public', 'extensions' as $function$
DECLARE k record; secret bytea; here bigint := floor(extract(epoch FROM clock_timestamp()) * 1000 / 30000); s bigint; mac bytea; o int; bin bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('admin_code:' || _restaurant::text));
  IF _code !~ '^[0-9]{6}$' THEN PERFORM pg_sleep(2); RETURN NULL; END IF;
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
  PERFORM pg_sleep(2);
  RETURN NULL;
END $function$;

-- 3. A manager may not give a standing discount or priority to a staff member's own number.
create or replace function public.guard_customer_points_adjustment()
returns trigger language plpgsql set search_path to 'public' as $function$
DECLARE
  _key text;
  _keys text[];
BEGIN
  IF NEW.kind <> 'customer' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN
    RETURN NEW;
  ELSIF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['manager']::public.restaurant_role[]) THEN
    IF EXISTS (SELECT 1 FROM public.staff_logins sl
               WHERE sl.restaurant_id = NEW.restaurant_id AND coalesce(sl.whatsapp, '') <> ''
                 AND right(regexp_replace(sl.whatsapp, '\D', '', 'g'), 10) = right(regexp_replace(NEW.record_id, '\D', '', 'g'), 10)) THEN
      _keys := ARRAY['pointsAdjustment', 'discountPct', 'priority'];
    ELSE
      _keys := ARRAY['pointsAdjustment'];
    END IF;
  ELSE
    _keys := ARRAY['pointsAdjustment', 'discountPct', 'priority'];
  END IF;
  FOREACH _key IN ARRAY _keys LOOP
    IF TG_OP = 'UPDATE' AND (NEW.payload -> _key) IS DISTINCT FROM (OLD.payload -> _key) THEN
      NEW.payload := CASE WHEN OLD.payload ? _key THEN jsonb_set(NEW.payload, ARRAY[_key], OLD.payload -> _key) ELSE NEW.payload - _key END;
    ELSIF TG_OP = 'INSERT' AND NEW.payload ? _key THEN
      NEW.payload := NEW.payload - _key;
    END IF;
  END LOOP;
  RETURN NEW;
END $function$;

-- 4. Gift cards are spent only while the plan is live and includes gift cards.
create or replace function public.redeem_gift_card(_restaurant uuid, _code text, _amount numeric, _bill_no text default null::text)
returns gift_cards language plpgsql security definer set search_path to 'public' as $function$
DECLARE _acc uuid; _card gift_cards;
BEGIN
  IF NOT public.is_member(_restaurant, auth.uid()) THEN RAISE EXCEPTION 'Not a member of this outlet'; END IF;
  SELECT account_id INTO _acc FROM restaurants WHERE id = _restaurant;
  IF _acc IS NULL OR NOT public.account_is_live(_acc) OR NOT public.account_feature(_acc, 'gift_cards') THEN
    RAISE EXCEPTION 'Gift cards are not part of this outlet''s current plan' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO _card FROM gift_cards WHERE code = upper(trim(_code)) AND account_id = _acc FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No gift card with that code in this brand'; END IF;
  IF _card.status <> 'active' THEN RAISE EXCEPTION 'This gift card has been cancelled'; END IF;
  IF _card.expires_on IS NOT NULL AND _card.expires_on < current_date THEN RAISE EXCEPTION 'This gift card expired on %', _card.expires_on; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Enter an amount above 0'; END IF;
  IF round(_amount, 2) > _card.balance THEN RAISE EXCEPTION 'Only % left on this card', _card.balance; END IF;
  UPDATE gift_cards SET balance = balance - round(_amount, 2) WHERE id = _card.id RETURNING * INTO _card;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, bill_no, by_user)
  VALUES (_card.id, _acc, _restaurant, 'redeem', round(_amount, 2), nullif(trim(_bill_no), ''), auth.uid());
  RETURN _card;
END $function$;
