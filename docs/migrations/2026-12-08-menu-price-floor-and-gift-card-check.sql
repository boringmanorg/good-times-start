-- 8 Dec 2026. Two rules.
-- 1. A cashier or captain cannot settle a bill whose item prices are below the menu price.
--    Prices the menu had in the last 7 days still pass, so bills opened before a price change
--    and counters that were offline keep settling. Owners and managers are not checked.
-- 2. A newly issued gift card cannot be spent until a second person confirms the money came in:
--    another owner/manager who was already on the team, or XTSY.

CREATE INDEX IF NOT EXISTS restaurant_audit_log_record_idx
  ON public.restaurant_audit_log (restaurant_id, kind, record_id, at DESC);

CREATE OR REPLACE FUNCTION public.guard_cashier_line_prices()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  uid uuid := auth.uid(); l jsonb; mid text; ot text; var text; p numeric; cur numeric; hist numeric; floor_p numeric;
  mp jsonb; mdel boolean; num constant text := '^[0-9]+(\.[0-9]+)?$';
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR NEW.deleted OR coalesce(NEW.payload->>'status','') <> 'settled' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status','') = 'settled' THEN RETURN NEW; END IF;
  IF is_platform_admin() OR has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;
  IF jsonb_typeof(NEW.payload->'lines') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
  ot := coalesce(NEW.payload->>'orderType', '');
  FOR l IN SELECT * FROM jsonb_array_elements(NEW.payload->'lines') LOOP
    IF coalesce(l->>'price','') !~ num THEN CONTINUE; END IF; -- guard_cashier_bill_lines refuses it
    p := (l->>'price')::numeric;
    var := nullif(l->>'variant', '');
    mid := coalesce(nullif(l->>'menuItemId', ''), split_part(coalesce(l->>'itemId', ''), '|', 1));
    SELECT m.payload, m.deleted INTO mp, mdel FROM restaurant_records m
     WHERE m.restaurant_id = NEW.restaurant_id AND m.kind = 'menu' AND m.record_id = mid;
    IF NOT FOUND THEN
      RAISE EXCEPTION '"%" is not on the menu, so this bill can''t be settled here. Ask the owner or a manager to settle it.', left(coalesce(l->>'name', mid), 60) USING ERRCODE = '23514';
    END IF;
    mp := coalesce(mp, '{}'::jsonb);
    IF var IS NOT NULL THEN
      SELECT min((x->>'price')::numeric) INTO cur
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(mp->'variants') = 'array' THEN mp->'variants' ELSE '[]'::jsonb END) x
       WHERE x->>'name' = var AND coalesce(x->>'price','') ~ num;
    ELSE
      cur := CASE WHEN coalesce(mp #>> ARRAY['prices', ot], '') ~ num THEN (mp #>> ARRAY['prices', ot])::numeric
                  WHEN coalesce(mp->>'price', '') ~ num THEN (mp->>'price')::numeric END;
    END IF;
    -- What the dish cost at any point in the last 7 days (the cloud's own change log).
    SELECT min(q.v) INTO hist FROM (
      SELECT CASE
        WHEN var IS NULL AND c->>'field' = 'price' AND jsonb_typeof(c->'from') = 'number' THEN (c->>'from')::numeric
        WHEN var IS NULL AND c->>'field' = 'prices' THEN
          least(CASE WHEN coalesce(c->'from'->>ot, '') ~ num THEN (c->'from'->>ot)::numeric END,
                CASE WHEN coalesce(mp->>'price', '') ~ num THEN (mp->>'price')::numeric END)
        WHEN var IS NOT NULL AND c->>'field' = 'variants' THEN
          (SELECT min((x->>'price')::numeric)
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c->'from') = 'array' THEN c->'from' ELSE '[]'::jsonb END) x
            WHERE x->>'name' = var AND coalesce(x->>'price','') ~ num)
      END AS v
      FROM restaurant_audit_log a
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.changes) = 'array' THEN a.changes ELSE '[]'::jsonb END) c
      WHERE a.restaurant_id = NEW.restaurant_id AND a.kind = 'menu' AND a.record_id = mid
        AND a.action = 'changed' AND a.at > now() - interval '7 days') q;
    floor_p := least(cur, hist); -- least() skips nulls
    IF floor_p IS NULL THEN
      IF mdel OR var IS NULL THEN CONTINUE; END IF; -- removed dish or no price on record: nothing to compare with
      RAISE EXCEPTION '"%" is not a portion on the menu, so this bill can''t be settled here. Ask the owner or a manager to settle it.', left(coalesce(l->>'name', mid), 60) USING ERRCODE = '23514';
    END IF;
    IF p < floor_p - 0.01 THEN
      RAISE EXCEPTION '"%" is billed at % but the menu price is %. Ask the owner or a manager to settle this bill.', left(coalesce(l->>'name', mid), 60), p, floor_p USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_cashier_line_prices() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_cashier_line_prices ON public.restaurant_records;
CREATE TRIGGER guard_cashier_line_prices BEFORE INSERT OR UPDATE ON public.restaurant_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_line_prices();

-- ---------------------------------------------------------------- gift cards
DO $do$ DECLARE c record; BEGIN
  FOR c IN SELECT conname, conrelid::regclass AS t FROM pg_constraint
            WHERE contype = 'c' AND ((conrelid = 'public.gift_cards'::regclass AND pg_get_constraintdef(oid) LIKE '%status%')
               OR (conrelid = 'public.gift_card_events'::regclass AND pg_get_constraintdef(oid) LIKE '%kind%')) LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.t, c.conname);
  END LOOP;
END $do$;
ALTER TABLE public.gift_cards ADD CONSTRAINT gift_cards_status_check CHECK (status IN ('pending', 'active', 'void'));
ALTER TABLE public.gift_card_events ADD CONSTRAINT gift_card_events_kind_check CHECK (kind IN ('issue', 'confirm', 'redeem', 'void'));
ALTER TABLE public.gift_cards ADD COLUMN IF NOT EXISTS confirmed_by uuid, ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

CREATE OR REPLACE FUNCTION public.issue_gift_card_paid(_restaurant uuid, _amount numeric, _guest_name text, _guest_phone text, _pay_mode text, _pay_ref text DEFAULT NULL::text, _expires_on date DEFAULT NULL::date)
RETURNS gift_cards LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $fn$
DECLARE _acc uuid; _code text; _card gift_cards; _phone text := regexp_replace(coalesce(_guest_phone,''), '\D', '', 'g');
BEGIN
  IF NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN RAISE EXCEPTION 'Only the owner can issue gift cards' USING ERRCODE = '42501'; END IF;
  SELECT account_id INTO _acc FROM restaurants WHERE id = _restaurant;
  IF _acc IS NULL THEN RAISE EXCEPTION 'Outlet not found'; END IF;
  IF NOT public.account_feature(_acc, 'gift_cards') THEN RAISE EXCEPTION 'Gift cards are not part of this plan'; END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 100000 THEN RAISE EXCEPTION 'Amount must be between 1 and 100000'; END IF;
  IF length(trim(coalesce(_guest_name,''))) < 2 OR length(_phone) < 10 THEN RAISE EXCEPTION 'Enter the buyer''s name and mobile number' USING ERRCODE = '22023'; END IF;
  IF _pay_mode IS NULL OR _pay_mode NOT IN ('cash','upi','card','bank') THEN RAISE EXCEPTION 'Choose how the guest paid for the card' USING ERRCODE = '22023'; END IF;
  IF _pay_mode <> 'cash' AND length(trim(coalesce(_pay_ref,''))) < 4 THEN RAISE EXCEPTION 'Enter the payment reference (UPI/card/bank)' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM staff_logins s JOIN restaurant_members m ON m.user_id = s.user_id
             WHERE m.restaurant_id IN (SELECT id FROM restaurants WHERE account_id = _acc)
               AND right(regexp_replace(coalesce(s.whatsapp,''), '\D', '', 'g'), 10) = right(_phone, 10)) THEN
    RAISE EXCEPTION 'Gift cards can''t be issued to staff' USING ERRCODE = '42501';
  END IF;
  IF _expires_on IS NOT NULL AND _expires_on < current_date THEN RAISE EXCEPTION 'Expiry date is in the past'; END IF;
  LOOP
    _code := 'GC' || upper(substr(translate(encode(gen_random_bytes(8), 'base64'), '+/=0O1Il', ''), 1, 8));
    EXIT WHEN length(_code) = 10 AND NOT EXISTS (SELECT 1 FROM gift_cards WHERE code = _code);
  END LOOP;
  -- Not spendable yet: a second person confirms the payment (confirm_gift_card_payment).
  INSERT INTO gift_cards(account_id, code, initial_amount, balance, issued_restaurant_id, guest_name, guest_phone, expires_on, created_by, status)
  VALUES (_acc, _code, round(_amount, 2), round(_amount, 2), _restaurant, trim(_guest_name), _phone, _expires_on, auth.uid(), 'pending')
  RETURNING * INTO _card;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, by_user, pay_mode, pay_ref)
  VALUES (_card.id, _acc, _restaurant, 'issue', _card.initial_amount, auth.uid(), _pay_mode, nullif(trim(_pay_ref), ''));
  RETURN _card;
END $fn$;

CREATE OR REPLACE FUNCTION public.confirm_gift_card_payment(_card uuid)
RETURNS gift_cards LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE _row gift_cards; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _row FROM gift_cards WHERE id = _card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gift card not found' USING ERRCODE = '42501'; END IF;
  IF NOT is_platform_admin() THEN
    IF NOT EXISTS (SELECT 1 FROM restaurant_members m JOIN restaurants r ON r.id = m.restaurant_id
                    WHERE r.account_id = _row.account_id AND m.user_id = uid AND m.role IN ('owner', 'manager')) THEN
      RAISE EXCEPTION 'Gift card not found' USING ERRCODE = '42501';
    END IF;
    IF _row.created_by IS NOT DISTINCT FROM uid THEN
      RAISE EXCEPTION 'The person who issued a card can''t confirm its payment. Ask another owner or manager, or XTSY.' USING ERRCODE = '42501';
    END IF;
    -- A login added after the card was issued can't be used to wave it through.
    IF NOT EXISTS (SELECT 1 FROM restaurant_members m JOIN restaurants r ON r.id = m.restaurant_id
                    WHERE r.account_id = _row.account_id AND m.user_id = uid AND m.role IN ('owner', 'manager') AND m.created_at < _row.created_at) THEN
      RAISE EXCEPTION 'Only someone who was already an owner or manager when the card was issued can confirm it.' USING ERRCODE = '42501';
    END IF;
    IF NOT account_feature(_row.account_id, 'gift_cards') THEN RAISE EXCEPTION 'Gift cards are not part of this plan'; END IF;
  END IF;
  IF _row.status <> 'pending' THEN RAISE EXCEPTION 'This card is not waiting for a payment check'; END IF;
  UPDATE gift_cards SET status = 'active', confirmed_by = uid, confirmed_at = now() WHERE id = _card RETURNING * INTO _row;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, by_user)
  VALUES (_row.id, _row.account_id, _row.issued_restaurant_id, 'confirm', _row.initial_amount, uid);
  RETURN _row;
END $fn$;
REVOKE ALL ON FUNCTION public.confirm_gift_card_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_gift_card_payment(uuid) TO authenticated, service_role;

-- XTSY console: cards waiting for a payment check, every restaurant.
CREATE OR REPLACE FUNCTION public.platform_pending_gift_cards()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'code', g.code, 'amount', g.initial_amount, 'outlet', r.name,
      'buyer', g.guest_name, 'phone', g.guest_phone, 'issuedAt', g.created_at,
      'payMode', e.pay_mode, 'payRef', e.pay_ref) ORDER BY g.created_at)
    FROM gift_cards g JOIN restaurants r ON r.id = g.issued_restaurant_id
    LEFT JOIN gift_card_events e ON e.card_id = g.id AND e.kind = 'issue'
    WHERE g.status = 'pending'), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.platform_pending_gift_cards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_pending_gift_cards() TO authenticated, service_role;

-- A card that was never confirmed can still be cancelled.
CREATE OR REPLACE FUNCTION public.void_gift_card(_restaurant uuid, _card uuid)
RETURNS gift_cards LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE _acc uuid; _row gift_cards;
BEGIN
  IF NOT public.is_restaurant_admin(_restaurant) THEN RAISE EXCEPTION 'Only the owner or a manager can cancel gift cards'; END IF;
  SELECT account_id INTO _acc FROM restaurants WHERE id = _restaurant;
  UPDATE gift_cards SET status = 'void' WHERE id = _card AND account_id = _acc AND status IN ('active', 'pending') RETURNING * INTO _row;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gift card not found or already cancelled'; END IF;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, by_user) VALUES (_row.id, _acc, _restaurant, 'void', _row.balance, auth.uid());
  RETURN _row;
END $fn$;
