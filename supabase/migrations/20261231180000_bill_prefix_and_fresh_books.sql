-- Fresh books from 1 Jan 2027 (owner, 31 Dec 2026).
-- 1. A restaurant's bill numbers can start with its own letters (TAB/0001). The allocator still counts the
--    'POS' series; a trigger puts the restaurant's letters on every stored bill, so a counter that hasn't
--    taken the app update keeps billing (it shows POS/0001 until the bill comes back as TAB/0001).
-- 2. start_fresh_books(): copies the old books to books_archive, then empties them. Only the database owner
--    can run it. Running bills and their kitchen tickets are carried over without a number.
ALTER TABLE public.restaurants ADD COLUMN IF NOT EXISTS bill_prefix text NOT NULL DEFAULT 'POS';
ALTER TABLE public.restaurants DROP CONSTRAINT IF EXISTS restaurants_bill_prefix_check;
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_bill_prefix_check CHECK (bill_prefix ~ '^[A-Z]{2,6}$' AND bill_prefix NOT IN ('KOT', 'QR', 'STAY'));

CREATE OR REPLACE FUNCTION public.apply_bill_prefix()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public' AS $f$
DECLARE r public.restaurants;
BEGIN
  IF NEW.deleted OR NEW.kind NOT IN ('order', 'kot', 'settings') THEN RETURN NEW; END IF;
  SELECT * INTO r FROM public.restaurants WHERE id = NEW.restaurant_id;
  IF r.bill_prefix IS NULL OR r.bill_prefix = 'POS' THEN RETURN NEW; END IF;
  IF NEW.kind = 'settings' THEN
    NEW.payload := NEW.payload || jsonb_build_object('billPrefix', r.bill_prefix, 'booksFrom', (extract(epoch FROM r.launched_at) * 1000)::bigint);
  ELSIF NEW.payload->>'billNo' ~ '^POS(-C[0-9]{1,3})?/' THEN
    NEW.payload := jsonb_set(NEW.payload, '{billNo}', to_jsonb(r.bill_prefix || substr(NEW.payload->>'billNo', 4)));
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.apply_bill_prefix() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_bill_prefix ON public.restaurant_records;
CREATE TRIGGER a_bill_prefix BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.apply_bill_prefix();

DO $do$
DECLARE d text; a text;
BEGIN
  -- The number guard reads the restaurant's letters as the POS series.
  d := pg_get_functiondef('public.guard_restaurant_numbered_records()'::regprocedure);
  IF position('bill_prefix' IN d) = 0 THEN
    a := $a$prior.payload->>'billNo' ~ '^POS(-C[0-9]+)?/'$a$;
    IF position(a IN d) = 0 THEN RAISE EXCEPTION 'guard changed (1)'; END IF;
    d := replace(d, a, $a$prior.payload->>'billNo' ~ '^[A-Z]{2,6}(-C[0-9]+)?/'$a$);
    a := $a$    number_text := NEW.payload->>'billNo';$a$;
    IF position(a IN d) = 0 THEN RAISE EXCEPTION 'guard changed (2)'; END IF;
    d := replace(d, a, $a$    number_text := regexp_replace(NEW.payload->>'billNo',
      '^' || (SELECT bill_prefix FROM public.restaurants WHERE id = NEW.restaurant_id) || '((-C[0-9]{1,3})?/)', 'POS\1');$a$);
    EXECUTE d;
  END IF;
  -- Numbers of records from before the current books don't push the new series up.
  d := pg_get_functiondef('public.allocate_restaurant_number(uuid,text,uuid)'::regprocedure);
  IF position('launched_at' IN d) = 0 THEN
    a := $a$payload->>'billNo', '') !~ '^POS-C[0-9]+/'$a$;
    IF position(a IN d) = 0 THEN RAISE EXCEPTION 'allocator changed (1)'; END IF;
    d := replace(d, a, $a$payload->>'billNo', '') !~ '^[A-Z]+-C[0-9]+/'$a$);
    a := $a$      AND coalesce(payload->>'kotNo', '') !~ '^KOT-C[0-9]+/'$a$;
    IF position(a IN d) = 0 THEN RAISE EXCEPTION 'allocator changed (2)'; END IF;
    d := replace(d, a, a || $a$
      AND coalesce((payload->>'createdAt')::numeric, 0) >= coalesce((SELECT extract(epoch FROM launched_at) * 1000 FROM public.restaurants WHERE id = _restaurant_id), 0)$a$);
    EXECUTE d;
  END IF;
  -- A running bill carried into new books keeps working although it was opened before them.
  d := pg_get_functiondef('public.reject_prelaunch_records()'::regprocedure);
  IF position('carried' IN d) = 0 THEN
    a := $a$    RAISE EXCEPTION 'Made before launch$a$;
    IF position(a IN d) = 0 THEN RAISE EXCEPTION 'cutoff changed'; END IF;
    d := replace(d, a, $a$    -- carried: already in the current books
    IF EXISTS (SELECT 1 FROM public.restaurant_records r WHERE r.restaurant_id = NEW.restaurant_id AND r.kind = NEW.kind AND r.record_id = NEW.record_id AND NOT r.deleted) THEN RETURN NEW; END IF;
$a$ || a);
    EXECUTE d;
  END IF;
END $do$;

-- Guests removed outright (so a returning guest can be saved again), kept only as a one-way key so devices drop their copy.
CREATE TABLE IF NOT EXISTS public.cleared_guests (restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE, key_hash text NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY (restaurant_id, key_hash));
ALTER TABLE public.cleared_guests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cleared_guests FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.deleted_guest_keys(_restaurant uuid, _since timestamptz DEFAULT NULL, _offset integer DEFAULT 0)
RETURNS TABLE(key_hash text, updated_at timestamptz) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_member(_restaurant, auth.uid())
     OR NOT EXISTS (SELECT 1 FROM public.readable_restaurant_ids() r WHERE r = _restaurant) THEN
    RAISE EXCEPTION 'Restaurant access required' USING ERRCODE = '42501';
  END IF;
  IF _offset IS NULL OR _offset < 0 THEN RAISE EXCEPTION 'Invalid page'; END IF;
  RETURN QUERY SELECT k.h, k.at FROM (
      SELECT encode(sha256(convert_to(r.record_id, 'UTF8')), 'hex') h, r.updated_at at FROM public.restaurant_records r
       WHERE r.restaurant_id = _restaurant AND r.kind = 'customer' AND r.deleted
      UNION ALL
      SELECT c.key_hash, c.updated_at FROM public.cleared_guests c WHERE c.restaurant_id = _restaurant
        -- a guest who came back is live again: never tell a device to drop them
        AND NOT EXISTS (SELECT 1 FROM public.restaurant_records r WHERE r.restaurant_id = _restaurant AND r.kind = 'customer' AND NOT r.deleted
                        AND encode(sha256(convert_to(r.record_id, 'UTF8')), 'hex') = c.key_hash)) k
    WHERE _since IS NULL OR k.at >= _since
    ORDER BY k.at, k.h LIMIT 500 OFFSET _offset;
END $f$;

CREATE SCHEMA IF NOT EXISTS books_archive;
REVOKE ALL ON SCHEMA books_archive FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS books_archive.rows (label text NOT NULL, table_name text NOT NULL, row jsonb NOT NULL, archived_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS books_archive_rows_label ON books_archive.rows (label, table_name);

CREATE OR REPLACE FUNCTION books_archive.start_fresh_books(_restaurant uuid, _prefix text, _label text)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $f$
DECLARE
  acc uuid; t text; n bigint; m bigint; out jsonb := '{}'; carried text[];
  tables text[] := ARRAY['restaurant_records','bill_payments','restaurant_number_allocations','restaurant_number_sequences','guest_orders','guest_reservations','restaurant_audit_log','marketing_campaigns','marketing_sends','kot_submission_tickets','qr_scans'];
BEGIN
  IF EXISTS (SELECT 1 FROM books_archive.rows WHERE label = _label) THEN RAISE EXCEPTION 'Already done: %', _label; END IF;
  SELECT account_id INTO acc FROM restaurants WHERE id = _restaurant FOR UPDATE;
  IF acc IS NULL THEN RAISE EXCEPTION 'No such restaurant'; END IF;
  -- Nothing may be billed between the copy and the clean-up.
  LOCK TABLE restaurant_records, restaurant_number_allocations, restaurant_number_sequences, bill_payments IN SHARE ROW EXCLUSIVE MODE;

  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('INSERT INTO books_archive.rows (label, table_name, row) SELECT $1, $2, to_jsonb(x) FROM public.%I x WHERE restaurant_id = $3', t) USING _label, t, _restaurant;
    GET DIAGNOSTICS n = ROW_COUNT;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE restaurant_id = $1', t) INTO m USING _restaurant;
    IF n <> m THEN RAISE EXCEPTION 'Copy of % is incomplete (% of %)', t, n, m; END IF;
    out := out || jsonb_build_object(t, n);
  END LOOP;
  INSERT INTO books_archive.rows (label, table_name, row) SELECT _label, 'gift_cards', to_jsonb(g) FROM gift_cards g WHERE account_id = acc;
  INSERT INTO books_archive.rows (label, table_name, row) SELECT _label, 'gift_card_events', to_jsonb(g) FROM gift_card_events g WHERE account_id = acc;

  -- The guards stop exactly this kind of change, so they rest for this transaction only.
  PERFORM set_config('session_replication_role', 'replica', true);
  SELECT coalesce(array_agg(record_id), '{}') INTO carried FROM restaurant_records WHERE restaurant_id = _restaurant AND kind = 'order' AND NOT deleted AND payload->>'status' = 'held';

  INSERT INTO cleared_guests (restaurant_id, key_hash, updated_at)
    SELECT _restaurant, encode(sha256(convert_to(record_id, 'UTF8')), 'hex'), clock_timestamp() FROM restaurant_records WHERE restaurant_id = _restaurant AND kind = 'customer'
    ON CONFLICT (restaurant_id, key_hash) DO UPDATE SET updated_at = excluded.updated_at;
  DELETE FROM restaurant_records WHERE restaurant_id = _restaurant AND kind = 'customer';
  -- Everything else leaves an empty marker, which is what tells every device to remove its own copy.
  UPDATE restaurant_records SET deleted = true, payload = '{}', version = version + 1, updated_at = clock_timestamp(), updated_by = NULL
   WHERE restaurant_id = _restaurant AND NOT deleted
     AND (kind IN ('material', 'supplier', 'stock_entry', 'ledger', 'inventory', 'day_close')
       OR (kind = 'order' AND NOT record_id = ANY (carried))
       OR (kind = 'kot' AND NOT coalesce(payload->>'orderUid', '') = ANY (carried)));
  GET DIAGNOSTICS n = ROW_COUNT; out := out || jsonb_build_object('cleared', n);
  UPDATE restaurant_records SET payload = '{}' WHERE restaurant_id = _restaurant AND deleted AND payload <> '{}'::jsonb;
  UPDATE restaurant_records SET payload = (payload - 'numberRequestId') || '{"billNo": ""}', version = version + 1, updated_at = clock_timestamp()
   WHERE restaurant_id = _restaurant AND kind = 'order' AND record_id = ANY (carried);
  UPDATE restaurant_records SET payload = payload || '{"billNo": ""}', version = version + 1, updated_at = clock_timestamp()
   WHERE restaurant_id = _restaurant AND kind = 'kot' AND NOT deleted;

  DELETE FROM bill_payments WHERE restaurant_id = _restaurant;
  DELETE FROM restaurant_number_allocations WHERE restaurant_id = _restaurant;
  UPDATE restaurant_number_sequences SET last_sequence = 0, updated_at = clock_timestamp() WHERE restaurant_id = _restaurant;
  DELETE FROM kot_submission_tickets k WHERE restaurant_id = _restaurant AND NOT EXISTS (SELECT 1 FROM restaurant_records r WHERE r.restaurant_id = _restaurant AND r.kind = 'kot' AND r.record_id = k.record_id AND NOT r.deleted);
  DELETE FROM guest_orders WHERE restaurant_id = _restaurant AND NOT coalesce(order_uid, '') = ANY (carried);
  DELETE FROM guest_reservations WHERE restaurant_id = _restaurant AND NOT (arrival_at > now() AND status NOT IN ('rejected', 'cancelled'));
  DELETE FROM gift_card_events WHERE account_id = acc AND card_id IN (SELECT id FROM gift_cards WHERE account_id = acc AND status = 'void');
  DELETE FROM gift_cards WHERE account_id = acc AND status = 'void';
  DELETE FROM marketing_sends WHERE restaurant_id = _restaurant;
  DELETE FROM marketing_campaigns WHERE restaurant_id = _restaurant;
  DELETE FROM qr_scans WHERE restaurant_id = _restaurant;
  DELETE FROM restaurant_audit_log WHERE restaurant_id = _restaurant;

  UPDATE restaurants SET launched_at = clock_timestamp(), bill_prefix = _prefix WHERE id = _restaurant;
  PERFORM set_config('session_replication_role', 'origin', true);
  -- With the triggers back on: devices learn the letters and the start of the books, and the log says what happened.
  UPDATE restaurant_records SET payload = payload || '{"billPrefix": ""}' WHERE restaurant_id = _restaurant AND kind = 'settings' AND NOT deleted;
  DELETE FROM restaurant_audit_log WHERE restaurant_id = _restaurant;
  INSERT INTO restaurant_audit_log (restaurant_id, kind, record_id, action, label, changes)
    VALUES (_restaurant, 'settings', 'fresh-books', 'changed', 'New books started', jsonb_build_array(jsonb_build_object('field', 'Old records copied to the archive and cleared', 'from', NULL, 'to', _label)));
  RETURN out || jsonb_build_object('carried', to_jsonb(carried));
END $f$;
REVOKE ALL ON FUNCTION books_archive.start_fresh_books(uuid, text, text) FROM PUBLIC, anon, authenticated;
