-- Bill discounts skip combos (owner, 29 Dec 2026): the discount check counts only the items a discount covers.
CREATE OR REPLACE FUNCTION public.guard_staff_bill_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid(); r text; s jsonb; bill text;
  new_pct numeric; old_pct numeric := 0; standing numeric; act text; mode text; lim numeric;
  k text; cancelled boolean := false; old_qty numeric; new_qty numeric; sent_qty numeric; settled_delta numeric; split_qty numeric; skipped numeric := 0;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status', '') IN ('settled', 'void', 'cancelled') THEN RETURN NEW; END IF;
  IF is_platform_admin() THEN RETURN NEW; END IF;
  SELECT m.role::text INTO r FROM restaurant_members m WHERE m.restaurant_id = NEW.restaurant_id AND m.user_id = uid LIMIT 1;
  IF r IS NULL OR r NOT IN ('cashier', 'captain', 'kitchen') THEN RETURN NEW; END IF;

  SELECT payload INTO s FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  s := coalesce(s, '{}'::jsonb);
  IF TG_OP = 'UPDATE' AND NEW.payload->>'splitOf' IS DISTINCT FROM OLD.payload->>'splitOf' THEN
    RAISE EXCEPTION 'The original bill of a split cannot be changed' USING ERRCODE = '42501';
  END IF;
  bill := coalesce(nullif(NEW.payload->>'splitOf', ''), NEW.record_id);

  IF r = 'kitchen' AND (TG_OP = 'INSERT' OR NEW.deleted IS DISTINCT FROM OLD.deleted
       OR NEW.payload->'lines' IS DISTINCT FROM OLD.payload->'lines'
       OR NEW.payload->>'status' IS DISTINCT FROM OLD.payload->>'status'
       OR NEW.payload->'kotSubmittedQty' IS DISTINCT FROM OLD.payload->'kotSubmittedQty'
       OR NEW.payload->'kotSettledQty' IS DISTINCT FROM OLD.payload->'kotSettledQty'
       OR NEW.payload->>'discountPct' IS DISTINCT FROM OLD.payload->>'discountPct') THEN
    RAISE EXCEPTION 'The kitchen can''t change bills' USING ERRCODE = '42501';
  END IF;
  IF r = 'captain' AND TG_OP = 'UPDATE'
     AND (NEW.deleted OR coalesce(NEW.payload->>'status', '') IN ('void', 'cancelled'))
     AND jsonb_typeof(OLD.payload->'kotSubmittedQty') = 'object' AND OLD.payload->'kotSubmittedQty' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Only the counter or an admin can cancel a bill the kitchen already has' USING ERRCODE = '42501';
  END IF;

  IF NOT NEW.deleted AND coalesce(NEW.payload->>'status', '') <> 'void' THEN
    -- Combos carry no other discount (100% is NC and covers everything).
    IF guard_num(NEW.payload->>'discountPct') < 100 AND jsonb_typeof(NEW.payload->'lines') = 'array' THEN
      SELECT coalesce(sum(guard_num(l->>'price') * guard_num(l->>'qty')), 0) INTO skipped
        FROM jsonb_array_elements(NEW.payload->'lines') l WHERE l->'noDiscount' = 'true'::jsonb;
    END IF;
    IF jsonb_typeof(NEW.payload->'discountPct') <> 'number'
       OR guard_num(NEW.payload->>'discountPct') NOT BETWEEN 0 AND 100
       OR abs(guard_num(NEW.payload->>'discountAmt') - round((guard_num(NEW.payload->>'subtotal') - skipped) * guard_num(NEW.payload->>'discountPct') / 100, 2)) > 0.01 THEN
      RAISE EXCEPTION 'The discount amount must match the bill percentage' USING ERRCODE = '42501';
    END IF;
  END IF;

  new_pct := guard_num(NEW.payload->>'discountPct');
  IF TG_OP = 'UPDATE' THEN
    old_pct := guard_num(OLD.payload->>'discountPct');
  ELSIF nullif(NEW.payload->>'splitOf', '') IS NOT NULL THEN
    SELECT guard_num(p.payload->>'discountPct') INTO old_pct FROM restaurant_records p
     WHERE p.restaurant_id = NEW.restaurant_id AND p.kind = 'order' AND p.record_id = NEW.payload->>'splitOf';
    old_pct := coalesce(old_pct, 0);
  END IF;
  IF new_pct <> old_pct AND coalesce(NEW.payload->>'status', '') <> 'void' THEN
    SELECT guard_num(c.payload->>'discountPct') INTO standing FROM restaurant_records c
     WHERE c.restaurant_id = NEW.restaurant_id AND c.kind = 'customer' AND NOT c.deleted
       AND c.record_id = nullif(NEW.payload->>'customerId', '');
    IF standing IS NULL OR standing <> new_pct THEN
      act := CASE WHEN new_pct >= 100 THEN 'nc' ELSE 'discount' END;
      mode := coalesce(s #>> ARRAY['rolePolicy', r, 'actions', act],
                       CASE WHEN r = 'cashier' AND act = 'discount' THEN 'on' ELSE 'off' END);
      IF mode = 'off' THEN
        RAISE EXCEPTION '% is switched off for this role. Ask the owner or a manager.', CASE WHEN act = 'nc' THEN 'NC (complimentary)' ELSE 'Discount' END USING ERRCODE = '42501';
      END IF;
      lim := CASE WHEN s->>'staffDiscountLimit' ~ '^[0-9]+(\.[0-9]+)?$' THEN (s->>'staffDiscountLimit')::numeric ELSE 10 END;
      IF act = 'discount' AND new_pct > lim THEN
        RAISE EXCEPTION 'A % percent discount is above the staff limit of % percent. Ask the owner or a manager.', new_pct, lim USING ERRCODE = '42501';
      END IF;
      IF mode = 'pin' AND NOT use_staff_approval(NEW.payload->>'discountApproval', 'discount', NEW.restaurant_id, uid, bill) THEN
        RAISE EXCEPTION 'This discount needs the admin code, checked online' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    mode := CASE WHEN r = 'kitchen' THEN 'off' ELSE coalesce(s #>> ARRAY['rolePolicy', r, 'actions', 'kotEdit'], 'on') END;
    IF mode <> 'on' THEN
      FOR k IN SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(OLD.payload->'kotSubmittedQty') = 'object' THEN OLD.payload->'kotSubmittedQty' ELSE '{}'::jsonb END) LOOP
        SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO old_qty
          FROM jsonb_array_elements(coalesce(OLD.payload->'lines', '[]'::jsonb)) l WHERE l->>'itemId' = k;
        SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO new_qty
          FROM jsonb_array_elements(coalesce(NEW.payload->'lines', '[]'::jsonb)) l WHERE l->>'itemId' = k;
        IF NEW.deleted THEN new_qty := 0; END IF;
        sent_qty := least(old_qty, greatest(0, guard_num(OLD.payload #>> ARRAY['kotSubmittedQty', k])));
        settled_delta := greatest(0, guard_num(NEW.payload #>> ARRAY['kotSettledQty', k]) - guard_num(OLD.payload #>> ARRAY['kotSettledQty', k]));
        IF settled_delta > 0 THEN
          SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO split_qty
            FROM restaurant_records p CROSS JOIN LATERAL jsonb_array_elements(coalesce(p.payload->'lines', '[]'::jsonb)) l
            WHERE p.restaurant_id = NEW.restaurant_id AND p.kind = 'order' AND NOT p.deleted
              AND p.payload->>'splitOf' = OLD.record_id AND p.payload->>'status' = 'settled' AND l->>'itemId' = k;
          IF split_qty < guard_num(NEW.payload #>> ARRAY['kotSettledQty', k]) THEN
            settled_delta := 0;
          END IF;
        END IF;
        IF new_qty + settled_delta < sent_qty THEN cancelled := true; EXIT; END IF;
        IF guard_num(NEW.payload #>> ARRAY['kotSubmittedQty', k]) + guard_num(NEW.payload #>> ARRAY['kotSettledQty', k])
           < guard_num(OLD.payload #>> ARRAY['kotSubmittedQty', k]) + guard_num(OLD.payload #>> ARRAY['kotSettledQty', k]) THEN
          cancelled := true; EXIT;
        END IF;
      END LOOP;
      IF cancelled THEN
        IF mode = 'off' THEN
          RAISE EXCEPTION 'Cancelling items the kitchen already has is switched off for this role. Ask the owner or a manager.' USING ERRCODE = '42501';
        END IF;
        IF NOT use_staff_approval(NEW.payload->>'kotEditApproval', 'kot_edit', NEW.restaurant_id, uid, bill) THEN
          RAISE EXCEPTION 'Cancelling items the kitchen already has needs the admin code, checked online' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$;
