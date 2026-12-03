DO $do$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.issue_gift_card(uuid,numeric,text,text,date)'::regprocedure) INTO d;
  d := replace(d, $a$IF NOT public.is_restaurant_admin(_restaurant) THEN RAISE EXCEPTION 'Only the owner or a manager can issue gift cards'; END IF;$a$,
    $b$IF NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN RAISE EXCEPTION 'Only the owner can issue gift cards' USING ERRCODE = '42501'; END IF;$b$);
  IF position('Only the owner can issue' in d) = 0 THEN RAISE EXCEPTION 'issue_gift_card patch failed'; END IF;
  EXECUTE d;

  SELECT pg_get_functiondef('public.claim_offline_number(uuid,text,uuid,bigint,text)'::regprocedure) INTO d;
  d := replace(d, $a$IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant_id) THEN$a$,
    $b$IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier']::public.restaurant_role[]) THEN$b$);
  IF position('''cashier''' in d) = 0 THEN RAISE EXCEPTION 'claim_offline_number patch failed'; END IF;
  EXECUTE d;
END $do$;