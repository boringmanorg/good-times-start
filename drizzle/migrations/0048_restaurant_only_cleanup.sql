DO $$
DECLARE
  _r uuid := '8112f89d-9c38-4880-8ed5-69b7bd27d315';
  _a uuid := '3bbdddb7-9caf-48bb-9b6d-6d8c0c482cf3';
  _owner uuid := 'd2a334d5-4f72-4419-b55f-7be4d0f8b814';
BEGIN
  IF EXISTS (SELECT 1 FROM public.restaurant_members WHERE user_id = _owner AND restaurant_id <> _r) THEN
    RAISE EXCEPTION 'hostel owner login belongs to another outlet; stopping';
  END IF;
  IF EXISTS (SELECT 1 FROM public.restaurants WHERE account_id = _a AND id <> _r) THEN
    RAISE EXCEPTION 'hostel account has another outlet; stopping';
  END IF;
  DROP TRIGGER IF EXISTS restaurant_records_pms_guard ON public.restaurant_records;
  DROP TRIGGER IF EXISTS restaurant_records_night_audit_guard ON public.restaurant_records;
  DELETE FROM public.counter_numbering WHERE restaurant_id = _r;
  DELETE FROM public.guest_reservations WHERE restaurant_id = _r;
  DELETE FROM public.staff_logins WHERE restaurant_id = _r;
  DELETE FROM public.restaurants WHERE id = _r;
  DELETE FROM public.gift_card_events WHERE account_id = _a;
  DELETE FROM public.gift_cards WHERE account_id = _a;
  DELETE FROM public.accounts WHERE id = _a;
  DELETE FROM auth.users WHERE id = _owner;
END $$;

DELETE FROM public.restaurant_records WHERE kind IN ('unit_type', 'unit', 'stay', 'night_audit');
ALTER TABLE public.restaurant_records DROP CONSTRAINT IF EXISTS restaurant_records_kind_check;
ALTER TABLE public.restaurant_records ADD CONSTRAINT restaurant_records_kind_check CHECK (kind = ANY (ARRAY[
  'settings', 'menu', 'table', 'order', 'kot', 'inventory', 'material', 'supplier',
  'stock_entry', 'customer', 'day_close', 'ledger'
]));
DROP FUNCTION IF EXISTS public.guard_pms_record();
DROP FUNCTION IF EXISTS public.guard_night_audit();
DELETE FROM public.plans WHERE id IN ('stay_pilot', 'hostel_essential', 'hostel_connect', 'hostel_group');

DROP TABLE IF EXISTS public.sandbox_events;
DROP TABLE IF EXISTS public.sandbox_partner_keys;

DROP FUNCTION IF EXISTS public.platform_send_test_order(uuid, text, jsonb, text);
DROP FUNCTION IF EXISTS public.platform_set_integration(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.platform_integrations(uuid);
DROP FUNCTION IF EXISTS public.platform_menu_dishes(uuid);
DROP TABLE IF EXISTS public.restaurant_integrations;
UPDATE public.plans SET features = features - 'aggregators' WHERE features ? 'aggregators';
UPDATE public.accounts SET feature_overrides = feature_overrides - 'aggregators' - 'pms' - 'sandbox'
  WHERE feature_overrides ?| ARRAY['aggregators', 'pms', 'sandbox'];