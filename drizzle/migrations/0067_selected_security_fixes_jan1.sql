-- Bind invitations to their real issuer even when another permissive policy admits them.
CREATE POLICY selected_invite_issuer ON public.restaurant_invites
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (invited_by = (SELECT auth.uid()));

-- A send must belong to the same outlet as its campaign.
CREATE OR REPLACE FUNCTION public.guard_campaign_send_outlet() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.marketing_campaigns c
    WHERE c.id = NEW.campaign_id AND c.restaurant_id = NEW.restaurant_id) THEN
    RAISE EXCEPTION 'The campaign does not belong to this outlet' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_campaign_send_outlet() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER selected_campaign_send_outlet BEFORE INSERT OR UPDATE ON public.marketing_sends
  FOR EACH ROW EXECUTE FUNCTION public.guard_campaign_send_outlet();
CREATE OR REPLACE FUNCTION public.count_campaign_sends() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE cid uuid; rid uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    cid := OLD.campaign_id; rid := OLD.restaurant_id;
    UPDATE public.marketing_campaigns c SET
      sent = (SELECT count(*) FROM public.marketing_sends s WHERE s.campaign_id = cid AND s.restaurant_id = rid AND s.status = 'sent'),
      failed = (SELECT count(*) FROM public.marketing_sends s WHERE s.campaign_id = cid AND s.restaurant_id = rid AND s.status = 'failed')
    WHERE c.id = cid AND c.restaurant_id = rid;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    cid := NEW.campaign_id; rid := NEW.restaurant_id;
    UPDATE public.marketing_campaigns c SET
      sent = (SELECT count(*) FROM public.marketing_sends s WHERE s.campaign_id = cid AND s.restaurant_id = rid AND s.status = 'sent'),
      failed = (SELECT count(*) FROM public.marketing_sends s WHERE s.campaign_id = cid AND s.restaurant_id = rid AND s.status = 'failed')
    WHERE c.id = cid AND c.restaurant_id = rid;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.count_campaign_sends() FROM PUBLIC, anon, authenticated;

-- Keep the existing signature. Standalone spends also require a stable reference.
CREATE OR REPLACE FUNCTION public.redeem_gift_card(_restaurant uuid, _code text, _amount numeric, _bill_no text DEFAULT NULL::text)
RETURNS public.gift_cards LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE _acc uuid; _card public.gift_cards; prior_amount numeric; reference text := nullif(trim(_bill_no), '');
BEGIN
  IF NOT public.is_member(_restaurant, auth.uid()) THEN
    RAISE EXCEPTION 'Not a member of this outlet' USING ERRCODE = '42501';
  END IF;
  SELECT account_id INTO _acc FROM public.restaurants WHERE id = _restaurant;
  IF _acc IS NULL OR NOT public.account_is_live(_acc) OR NOT public.account_feature(_acc, 'gift_cards') THEN
    RAISE EXCEPTION 'Gift cards are not part of this outlet''s current plan' USING ERRCODE = '42501';
  END IF;
  IF reference IS NULL OR length(reference) > 100 THEN RAISE EXCEPTION 'A spend reference is required'; END IF;
  IF _amount IS NULL OR _amount::text IN ('NaN','Infinity','-Infinity') OR round(_amount, 2) <= 0 THEN
    RAISE EXCEPTION 'Enter an amount above 0';
  END IF;
  SELECT * INTO _card FROM public.gift_cards WHERE code = upper(trim(_code)) AND account_id = _acc FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No gift card with that code in this brand'; END IF;
  -- The card lock serialises simultaneous retries, including retries of an emptied card.
  SELECT sum(amount) INTO prior_amount FROM public.gift_card_events
    WHERE card_id = _card.id AND restaurant_id = _restaurant AND kind = 'redeem' AND bill_no = reference;
  IF prior_amount IS NOT NULL THEN
    IF prior_amount <> round(_amount, 2) THEN RAISE EXCEPTION 'This spend reference already has a different amount'; END IF;
    RETURN _card;
  END IF;
  IF _card.status <> 'active' THEN RAISE EXCEPTION 'This gift card has been cancelled'; END IF;
  IF _card.expires_on IS NOT NULL AND _card.expires_on < current_date THEN RAISE EXCEPTION 'This gift card has expired'; END IF;
  IF round(_amount, 2) > _card.balance THEN RAISE EXCEPTION 'Not enough left on this card'; END IF;
  UPDATE public.gift_cards SET balance = balance - round(_amount, 2) WHERE id = _card.id RETURNING * INTO _card;
  INSERT INTO public.gift_card_events(card_id, account_id, restaurant_id, kind, amount, bill_no, by_user)
    VALUES (_card.id, _acc, _restaurant, 'redeem', round(_amount, 2), reference, auth.uid());
  RETURN _card;
END $$;
REVOKE ALL ON FUNCTION public.redeem_gift_card(uuid,text,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_gift_card(uuid,text,numeric,text) TO authenticated, service_role;
CREATE INDEX IF NOT EXISTS gift_card_redemption_reference ON public.gift_card_events(card_id, restaurant_id, bill_no) WHERE kind = 'redeem';
