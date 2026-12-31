-- Pluxee (meal card) as a way to pay a bill. The cloud lists the accepted payment modes in three
-- places: the settled-bill check, the loyalty points balance (Pluxee is money really received, so it
-- earns points like cash) and the bill_payments table. Existing bills are not touched.
DO $$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.validate_settled_order_payload()'::regprocedure);
  IF strpos(d, '''pluxee''') = 0 THEN
    n := replace(d, '(''cash'',''upi'',''card'',''wallet'',', '(''cash'',''upi'',''card'',''pluxee'',''wallet'',');
    IF n = d THEN RAISE EXCEPTION 'validate_settled_order_payload is not as expected'; END IF;
    EXECUTE n;
  END IF;
  SELECT pg_get_functiondef(p.oid) INTO STRICT d FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'loyalty_balance';
  IF strpos(d, '''pluxee''') = 0 THEN
    n := replace(d, '(''cash'', ''upi'', ''card'', ''wallet'')', '(''cash'', ''upi'', ''card'', ''pluxee'', ''wallet'')');
    IF n = d THEN RAISE EXCEPTION 'loyalty_balance is not as expected'; END IF;
    EXECUTE n;
  END IF;
END $$;
ALTER TABLE public.bill_payments DROP CONSTRAINT bill_payments_mode_valid;
ALTER TABLE public.bill_payments ADD CONSTRAINT bill_payments_mode_valid
  CHECK (mode IN ('cash','upi','card','pluxee','wallet','credit','points','gift_card')) NOT VALID;
