\set ON_ERROR_STOP on
CREATE SCHEMA auth;
DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE TABLE restaurants(id uuid PRIMARY KEY,account_id uuid);
CREATE TABLE accounts(id uuid PRIMARY KEY,status text);
CREATE TABLE restaurant_members(restaurant_id uuid,user_id uuid,role restaurant_role);
CREATE TABLE restaurant_records(restaurant_id uuid,kind text,record_id text,payload jsonb,deleted boolean DEFAULT false,version bigint DEFAULT 1,updated_by uuid,updated_at timestamptz DEFAULT now(),PRIMARY KEY(restaurant_id,kind,record_id));
CREATE TABLE bill_payments(id uuid DEFAULT gen_random_uuid(),restaurant_id uuid,order_uid text,recorded_by uuid,settled_at timestamptz,created_at timestamptz DEFAULT now());
CREATE TABLE account_events(account_id uuid,kind text,detail jsonb,by_user uuid);
CREATE FUNCTION public.account_of(r uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT account_id FROM restaurants WHERE id=r $$;
CREATE FUNCTION public.account_is_live(a uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT status='active' FROM accounts WHERE id=a $$;
CREATE FUNCTION public.has_restaurant_role(r uuid,u uuid,roles restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(roles)) $$;
CREATE FUNCTION public.is_restaurant_member(r uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=auth.uid()) $$;
CREATE FUNCTION public.is_restaurant_admin_of(r uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT public.has_restaurant_role(r,auth.uid(),ARRAY['owner','manager']::restaurant_role[]) $$;
CREATE FUNCTION public.admin_restaurant_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT restaurant_id FROM restaurant_members WHERE user_id=auth.uid() AND role IN ('owner','manager') $$;
CREATE FUNCTION public.readable_restaurant_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT restaurant_id FROM restaurant_members WHERE user_id=auth.uid() AND account_is_live(account_of(restaurant_id)) $$;
CREATE FUNCTION public.admin_code_step(r uuid,c text) RETURNS bigint LANGUAGE sql AS $$ SELECT CASE WHEN c='valid' THEN 1::bigint END $$;
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,INSERT,UPDATE ON restaurant_records TO authenticated;
GRANT SELECT ON bill_payments TO authenticated;
ALTER TABLE restaurant_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE bill_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read records while live; owners after expiry" ON restaurant_records FOR SELECT TO authenticated USING(is_restaurant_member(restaurant_id) AND account_is_live(account_of(restaurant_id)));
CREATE POLICY fixture_write ON restaurant_records FOR INSERT TO authenticated WITH CHECK(is_restaurant_member(restaurant_id));
CREATE POLICY fixture_update ON restaurant_records FOR UPDATE TO authenticated USING(is_restaurant_member(restaurant_id));
CREATE POLICY fixture_payments ON bill_payments FOR SELECT TO authenticated USING(is_restaurant_member(restaurant_id));
\ir ../../docs/migrations/2026-12-20-receipt-access.sql
INSERT INTO accounts VALUES('11111111-1111-1111-1111-111111111111','active');
INSERT INTO restaurants VALUES('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111');
INSERT INTO restaurant_members VALUES
('22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','cashier'),
('22222222-2222-2222-2222-222222222222','44444444-4444-4444-4444-444444444444','cashier'),
('22222222-2222-2222-2222-222222222222','55555555-5555-5555-5555-555555555555','owner');
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
SET ROLE authenticated;
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
('22222222-2222-2222-2222-222222222222','order','own',jsonb_build_object('status','held','billNo','POS/0001')),
('22222222-2222-2222-2222-222222222222','order','running',jsonb_build_object('status','held','total',123));
UPDATE restaurant_records SET payload=jsonb_build_object('status','settled','billNo','POS/0001','total',100,'settledAt',extract(epoch FROM now())*1000) WHERE record_id='own';
DO $$ BEGIN IF (SELECT count(*) FROM restaurant_records)<>2 THEN RAISE EXCEPTION 'Own close or running read failed'; END IF; END $$;
RESET ROLE;
INSERT INTO bill_payments(restaurant_id,order_uid,recorded_by) VALUES('22222222-2222-2222-2222-222222222222','own','33333333-3333-3333-3333-333333333333');
SELECT set_config('test.user','44444444-4444-4444-4444-444444444444',false);
SET ROLE authenticated;
DO $$ DECLARE s jsonb; BEGIN
IF EXISTS(SELECT 1 FROM restaurant_records WHERE record_id='own') THEN RAISE EXCEPTION 'Other receipt exposed'; END IF;
IF EXISTS(SELECT 1 FROM bill_payments) THEN RAISE EXCEPTION 'Other payments exposed'; END IF;
IF NOT EXISTS(SELECT 1 FROM restaurant_records WHERE record_id='running') THEN RAISE EXCEPTION 'Running bill lost'; END IF;
s:=receipt_access_state('22222222-2222-2222-2222-222222222222',ARRAY['own']);
IF s->0->>'closed'<>'true' OR s->0->>'readable'<>'false' OR s->0 ? 'payload' OR s->0 ? 'total' THEN RAISE EXCEPTION 'Unsafe closure response'; END IF;
IF open_receipt_with_code('22222222-2222-2222-2222-222222222222','POS/0001','bad') IS NOT NULL THEN RAISE EXCEPTION 'Wrong code passed'; END IF;
IF open_receipt_with_code('22222222-2222-2222-2222-222222222222','POS/0001','valid')->>'total'<>'100' THEN RAISE EXCEPTION 'Approved receipt lost'; END IF;
BEGIN PERFORM open_receipt_with_code('22222222-2222-2222-2222-222222222222','POS/%','valid'); RAISE EXCEPTION 'Wildcard lookup passed'; EXCEPTION WHEN no_data_found THEN NULL; END;
BEGIN PERFORM receipt_access_state('22222222-2222-2222-2222-222222222222',array_fill('x'::text,ARRAY[201])); RAISE EXCEPTION 'Oversized request passed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
BEGIN UPDATE receipt_owners SET user_id=auth.uid(); RAISE EXCEPTION 'Ownership writable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Metadata edits cannot transfer the immutable owner or restart the 36-hour clock.
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
UPDATE receipt_owners SET closed_at=now()-interval '36 hours' WHERE order_uid='own';
UPDATE restaurant_records SET updated_by='44444444-4444-4444-4444-444444444444',updated_at=now(),payload=payload||jsonb_build_object('settledAt',extract(epoch FROM now())*1000) WHERE record_id='own';
SET ROLE authenticated;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM restaurant_records WHERE record_id='own') OR EXISTS(SELECT 1 FROM bill_payments) THEN RAISE EXCEPTION 'Expiry refreshed by edit'; END IF; END $$;
RESET ROLE;
SELECT set_config('test.user','55555555-5555-5555-5555-555555555555',false);
SET ROLE authenticated;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM restaurant_records WHERE record_id='own') THEN RAISE EXCEPTION 'Admin history lost'; END IF; END $$;
RESET ROLE;
SELECT set_config('test.user','66666666-6666-6666-6666-666666666666',false);
SET ROLE authenticated;
DO $$ BEGIN BEGIN PERFORM receipt_access_state('22222222-2222-2222-2222-222222222222',ARRAY['own']); RAISE EXCEPTION 'Nonmember read passed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN BEGIN PERFORM open_receipt_with_code('22222222-2222-2222-2222-222222222222','POS/0001','valid'); RAISE EXCEPTION 'Anon read passed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $$;
RESET ROLE;
SELECT 'Receipt SQL rules passed; no production writes.';