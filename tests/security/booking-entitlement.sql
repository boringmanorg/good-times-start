-- Run only in a fresh disposable database, passing -v guard_file=<migration>.
\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('test.user', true), '')::uuid
$$;
CREATE TABLE public.accounts(id uuid PRIMARY KEY, live boolean, bookings boolean);
CREATE TABLE public.restaurants(id uuid PRIMARY KEY, account_id uuid);
CREATE TABLE public.guest_reservations(id uuid PRIMARY KEY, restaurant_id uuid, status text, table_id text, note text);
CREATE FUNCTION public.account_is_live(a uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT live FROM accounts WHERE id=a $$;
CREATE FUNCTION public.account_feature(a uuid, f text) RETURNS boolean LANGUAGE sql AS $$ SELECT live AND bookings AND f='bookings' FROM accounts WHERE id=a $$;
\i :guard_file
INSERT INTO accounts VALUES ('00000000-0000-0000-0000-000000000001',true,true);
INSERT INTO restaurants VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001');
INSERT INTO guest_reservations VALUES ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','pending',null,'');
SELECT set_config('test.user','00000000-0000-0000-0000-000000000004',false);
DO $$ BEGIN
  UPDATE guest_reservations SET status='confirmed', table_id='T1';
  IF NOT EXISTS(SELECT 1 FROM guest_reservations WHERE status='confirmed' AND table_id='T1') THEN RAISE EXCEPTION 'Eligible booking did not read back'; END IF;
END $$;
-- Lapsed account cannot arrive, cancel, or change its allotted table.
UPDATE accounts SET live=false;
DO $$ DECLARE changes text[] := ARRAY['arrived','cancelled']; s text; BEGIN
  FOREACH s IN ARRAY changes LOOP
    BEGIN
      UPDATE guest_reservations SET status=s;
      RAISE EXCEPTION 'Lapsed account changed booking to %', s;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  BEGIN
    UPDATE guest_reservations SET table_id='T2';
    RAISE EXCEPTION 'Lapsed account allotted table';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF NOT EXISTS(SELECT 1 FROM guest_reservations WHERE status='confirmed' AND table_id='T1') THEN RAISE EXCEPTION 'Refused changes leaked into stored booking'; END IF;
END $$;
-- Live account still needs the bookings feature.
UPDATE accounts SET live=true, bookings=false;
DO $$ BEGIN
  BEGIN
    UPDATE guest_reservations SET status='arrived';
    RAISE EXCEPTION 'Off-plan account handled booking';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- No account is fail-closed, even if a legacy feature helper fails open.
UPDATE restaurants SET account_id=null;
DO $$ BEGIN
  BEGIN
    UPDATE guest_reservations SET status='arrived';
    RAISE EXCEPTION 'Unlinked outlet handled booking';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- The entitlement trigger does not change metadata-only writes or guest/server paths.
UPDATE guest_reservations SET note='preserved metadata';
SELECT set_config('test.user','',false);
UPDATE guest_reservations SET status='cancelled';
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM guest_reservations WHERE status='cancelled' AND note='preserved metadata') THEN RAISE EXCEPTION 'Server/guest path changed'; END IF;
  IF has_function_privilege('anon','public.guard_booking_entitlement()','EXECUTE') OR has_function_privilege('authenticated','public.guard_booking_entitlement()','EXECUTE') THEN RAISE EXCEPTION 'Trigger helper is client-callable'; END IF;
END $$;
\echo 'Booking entitlement regressions passed: eligible readback, lapse, allotment, off-plan, missing account, guest/server continuity, trigger privileges.'