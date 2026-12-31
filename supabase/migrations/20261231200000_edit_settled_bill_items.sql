-- An owner or manager may edit a settled bill's items and order type for 45 minutes after it was
-- settled (owner, 31 Dec 2026). Payments and discount keep their 48 hours. Every edit adds one
-- entry with the items before and after; the bill number and times never change. This also closes a
-- gap (devices recognise a refusal by the words "A correction can change only", so every message keeps them): an admin device could change the items of a settled bill without any entry when the total stayed the same.
CREATE OR REPLACE FUNCTION public.guard_settled_bill_amendment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _o jsonb := OLD.payload; _n jsonb := NEW.payload;
  _first bigint; _old_n int; _new_n int; _reason text; _edited boolean; _last jsonb; _sum numeric := 0; _l jsonb;
BEGIN
  IF TG_OP <> 'UPDATE' OR NEW.kind <> 'order' OR NEW.deleted
     OR _o->>'status' IS DISTINCT FROM 'settled' OR _n->>'status' IS DISTINCT FROM 'settled' THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;  -- maintenance

  -- Not a money change (feedback, guest name, a re-push of the same bill): nothing to check.
  _edited := (_n->'lines') IS DISTINCT FROM (_o->'lines') OR (_n->'orderType') IS DISTINCT FROM (_o->'orderType');
  IF NOT _edited AND (_n->'payments') IS NOT DISTINCT FROM (_o->'payments')
     AND (_n->'total') IS NOT DISTINCT FROM (_o->'total')
     AND (_n->'discountPct') IS NOT DISTINCT FROM (_o->'discountPct')
     AND (_n->'discountAmt') IS NOT DISTINCT FROM (_o->'discountAmt')
     AND (_n->'roundOff') IS NOT DISTINCT FROM (_o->'roundOff')
     AND (_n->'taxable') IS NOT DISTINCT FROM (_o->'taxable')
     AND (_n->'amendments') IS NOT DISTINCT FROM (_o->'amendments') THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_restaurant_admin_of(NEW.restaurant_id) THEN
    RAISE EXCEPTION 'Only the owner or a manager can correct a settled bill' USING ERRCODE = '42501';
  END IF;

  IF (_n->>'billNo') IS DISTINCT FROM (_o->>'billNo')
     OR (_n->'createdAt') IS DISTINCT FROM (_o->'createdAt')
     OR (_n->'settledAt') IS DISTINCT FROM (_o->'settledAt') THEN
    RAISE EXCEPTION 'A correction can change only the items, payments, discount and round-off, never the bill number or its times' USING ERRCODE = '23514';
  END IF;

  _old_n := CASE WHEN jsonb_typeof(_o->'amendments') = 'array' THEN jsonb_array_length(_o->'amendments') ELSE 0 END;
  _new_n := CASE WHEN jsonb_typeof(_n->'amendments') = 'array' THEN jsonb_array_length(_n->'amendments') ELSE 0 END;
  IF _new_n <> _old_n + 1
     OR (_n->'amendments') - (_new_n - 1) IS DISTINCT FROM coalesce(_o->'amendments', '[]'::jsonb) THEN
    RAISE EXCEPTION 'Each correction must add one entry and keep the earlier ones' USING ERRCODE = '23514';
  END IF;
  _reason := btrim(coalesce(_n->'amendments'->(_new_n - 1)->>'reason', ''));
  IF length(_reason) < 3 OR length(_reason) > 500 THEN
    RAISE EXCEPTION 'A correction needs a reason' USING ERRCODE = '23514';
  END IF;

  IF coalesce(_o->>'originalSettledAt', _o->>'settledAt', '') !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'This bill has no settlement time' USING ERRCODE = '23514';
  END IF;
  _first := coalesce(_o->>'originalSettledAt', _o->>'settledAt')::bigint;
  IF (_n->>'originalSettledAt') IS DISTINCT FROM _first::text THEN
    RAISE EXCEPTION 'The first settlement time must be kept' USING ERRCODE = '23514';
  END IF;
  IF clock_timestamp() > to_timestamp(_first / 1000.0) + interval '48 hours' THEN
    RAISE EXCEPTION 'Settled bills can be corrected only within 48 hours' USING ERRCODE = '23514';
  END IF;

  -- Items and order type: 45 minutes from the first settlement, with the before and after kept.
  IF _edited THEN
    IF clock_timestamp() > to_timestamp(_first / 1000.0) + interval '45 minutes' THEN
      RAISE EXCEPTION 'A correction can change only the payments, discount and round-off once 45 minutes have passed since settling' USING ERRCODE = '23514';
    END IF;
    _last := _n->'amendments'->(_new_n - 1);
    IF (_last->'from'->'lines') IS DISTINCT FROM (_o->'lines') OR (_last->'to'->'lines') IS DISTINCT FROM (_n->'lines')
       OR (_last->'from'->'orderType') IS DISTINCT FROM (_o->'orderType') OR (_last->'to'->'orderType') IS DISTINCT FROM (_n->'orderType') THEN
      RAISE EXCEPTION 'A correction can change only items it records before and after' USING ERRCODE = '23514';
    END IF;
    IF coalesce(_n->>'orderType', '') NOT IN ('dine-in', 'takeaway', 'delivery') AND (_n->'orderType') IS DISTINCT FROM (_o->'orderType') THEN
      RAISE EXCEPTION 'A correction can change only to dine-in, takeaway or delivery' USING ERRCODE = '23514';
    END IF;
    IF jsonb_typeof(_n->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(_n->'lines') = 0 THEN
      RAISE EXCEPTION 'A correction can change only a bill that keeps at least one item' USING ERRCODE = '23514';
    END IF;
    FOR _l IN SELECT * FROM jsonb_array_elements(_n->'lines') LOOP
      IF coalesce(_l->>'qty', '') !~ '^[0-9]+(\.[0-9]+)?$' OR coalesce(_l->>'price', '') !~ '^[0-9]+(\.[0-9]+)?$'
         OR (_l->>'qty')::numeric <= 0 OR (_l->>'qty')::numeric > 999 THEN
        RAISE EXCEPTION 'A correction can change only to items with a price and a quantity from 1 to 999' USING ERRCODE = '23514';
      END IF;
      _sum := _sum + (_l->>'qty')::numeric * (_l->>'price')::numeric;
    END LOOP;
    IF coalesce(_n->>'subtotal', '') !~ '^[0-9]+(\.[0-9]+)?$' OR abs((_n->>'subtotal')::numeric - _sum) > 1 THEN
      RAISE EXCEPTION 'A correction can change only to a subtotal that matches its items' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(_o->'payments', '[]') || coalesce(_n->'payments', '[]')) p
             WHERE p->>'mode' IN ('gift_card', 'points')) THEN
    RAISE EXCEPTION 'Bills paid by gift card or loyalty points can''t be corrected here' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$;
