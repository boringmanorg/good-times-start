\set ON_ERROR_STOP on
-- Run ONLY on a disposable local database. The runner pins loopback and port.
CREATE SCHEMA auth;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE TABLE public.accounts(id uuid PRIMARY KEY, status text);
CREATE TABLE public.restaurants(id uuid PRIMARY KEY, account_id uuid);
CREATE TABLE public.restaurant_members(restaurant_id uuid, user_id uuid, role restaurant_role);
CREATE TABLE public.restaurant_records(restaurant_id uuid, kind text, record_id text, payload jsonb, deleted boolean DEFAULT false, updated_at timestamptz DEFAULT now(), PRIMARY KEY(restaurant_id,kind,record_id));
CREATE TABLE public.settle_approvals(id uuid DEFAULT gen_random_uuid(),restaurant_id uuid,user_id uuid,purpose text,bill_key text,created_at timestamptz DEFAULT now());
CREATE TABLE public.guest_orders(id uuid PRIMARY KEY,restaurant_id uuid,code text,channel text,token uuid,created_at timestamptz DEFAULT now(),qr_no bigint,source text,order_type text,lines jsonb,subtotal numeric,note text,pickup_at timestamptz,customer_name text,customer_phone text,whatsapp_opt_in boolean,opt_in_at timestamptz,delivery_address text,delivery_landmark text,upi_ref text,pay_proof text,platform text,external_id text,is_test boolean,payment text,pay_state text,paid_at timestamptz,confirmed_at timestamptz,ready_notified_at timestamptz,status text,handled_by text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(rs)) $$;
CREATE FUNCTION public.is_member(r uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u) $$;
CREATE FUNCTION public.is_restaurant_admin_of(r uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT has_restaurant_role(r,auth.uid(),ARRAY['owner','manager']::restaurant_role[]) $$;
CREATE FUNCTION public.account_is_live(a uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT status='active' FROM accounts WHERE id=a $$;
CREATE FUNCTION public.readable_restaurant_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT m.restaurant_id FROM restaurant_members m JOIN restaurants r ON r.id=m.restaurant_id WHERE m.user_id=auth.uid() AND (account_is_live(r.account_id) OR m.role IN ('owner','manager')) $$;
CREATE FUNCTION public.admin_code_step(r uuid,c text) RETURNS bigint LANGUAGE sql AS $$ SELECT CASE WHEN c='test-valid-code' THEN 1::bigint END $$;
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,INSERT,UPDATE ON restaurant_records TO authenticated;
GRANT SELECT,UPDATE ON guest_orders TO authenticated;
ALTER TABLE restaurant_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON restaurant_records FOR SELECT TO authenticated USING (restaurant_id IN (SELECT readable_restaurant_ids()));
CREATE POLICY fixture_guest_read ON guest_orders FOR SELECT TO authenticated USING (has_restaurant_role(restaurant_id,auth.uid(),ARRAY['owner','manager','cashier','captain']::restaurant_role[]));
CREATE POLICY fixture_guest_update ON guest_orders FOR UPDATE TO authenticated USING (has_restaurant_role(restaurant_id,auth.uid(),ARRAY['owner','manager','cashier','captain']::restaurant_role[]));
\ir ../../docs/migrations/2026-12-04-staff-action-guards.sql
\ir ../../docs/migrations/2026-11-27-guest-order-field-guard.sql
\ir ../../docs/migrations/2026-12-06-bill-action-bypass-hardening.sql

CREATE FUNCTION public.expect_denied(statement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE denied boolean := false;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Expected permission refusal: %', statement; END IF;
END $$;

INSERT INTO accounts VALUES ('11111111-1111-1111-1111-111111111111','active');
INSERT INTO restaurants VALUES ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111');
INSERT INTO restaurant_members VALUES
('22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','cashier'),
('22222222-2222-2222-2222-222222222222','44444444-4444-4444-4444-444444444444','captain'),
('22222222-2222-2222-2222-222222222222','55555555-5555-5555-5555-555555555555','kitchen'),
('22222222-2222-2222-2222-222222222222','66666666-6666-6666-6666-666666666666','owner');
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
('22222222-2222-2222-2222-222222222222','settings','settings','{"rolePolicy":{"cashier":{"actions":{"discount":"pin","kotEdit":"pin"}},"captain":{"actions":{"kotEdit":"pin"}}}}'),
('22222222-2222-2222-2222-222222222222','order','bill','{"status":"held","discountPct":0,"discountAmt":0,"subtotal":400,"lines":[{"itemId":"tea","qty":4,"price":100}],"kotSubmittedQty":{"tea":4}}');
INSERT INTO guest_orders(id,restaurant_id,status,pay_state,customer_phone,whatsapp_opt_in) VALUES ('77777777-7777-7777-7777-777777777777','22222222-2222-2222-2222-222222222222','new','awaiting_confirm','919999999999',true);

SET ROLE authenticated;
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
-- Both discount findings: direct writes cannot skip a required approval.
SELECT expect_denied($q$UPDATE restaurant_records SET payload=payload||'{"discountPct":10,"discountAmt":40}' WHERE record_id='bill'$q$);
-- Changing just the amount cannot bypass the percentage guard.
SELECT expect_denied($q$UPDATE restaurant_records SET payload=payload||'{"discountAmt":40}' WHERE record_id='bill'$q$);
DO $$ DECLARE a uuid; BEGIN
  a:=approve_admin_action('22222222-2222-2222-2222-222222222222','test-valid-code','discount');
  UPDATE restaurant_records SET payload=payload||jsonb_build_object('discountPct',10,'discountAmt',40,'discountApproval',a) WHERE record_id='bill';
  IF NOT EXISTS(SELECT 1 FROM restaurant_records WHERE record_id='bill' AND payload->>'discountPct'='10') THEN RAISE EXCEPTION 'Approved discount not saved'; END IF;
END $$;
SELECT set_config('test.user','44444444-4444-4444-4444-444444444444',false);
-- Captain cannot reduce actual served lines while leaving kitchen counters unchanged.
SELECT expect_denied($q$UPDATE restaurant_records SET payload=payload||'{"subtotal":200,"discountAmt":20,"lines":[{"itemId":"tea","qty":2,"price":100}]}' WHERE record_id='bill'$q$);
-- A forged settled counter cannot disguise a cancellation as a split.
SELECT expect_denied($q$UPDATE restaurant_records SET payload=payload||'{"subtotal":200,"discountAmt":20,"lines":[{"itemId":"tea","qty":2,"price":100}],"kotSubmittedQty":{"tea":2},"kotSettledQty":{"tea":2}}' WHERE record_id='bill'$q$);
SELECT expect_denied($q$UPDATE restaurant_records SET deleted=true WHERE record_id='bill'$q$);
DO $$ DECLARE a uuid; BEGIN
  a:=approve_admin_action('22222222-2222-2222-2222-222222222222','test-valid-code','kot_edit');
  UPDATE restaurant_records SET payload=payload||jsonb_build_object('subtotal',300,'discountAmt',30,'lines','[{"itemId":"tea","qty":3,"price":100}]'::jsonb,'kotSubmittedQty','{"tea":3}'::jsonb,'kotEditApproval',a) WHERE record_id='bill';
  IF NOT EXISTS(SELECT 1 FROM restaurant_records WHERE record_id='bill' AND payload->>'subtotal'='300') THEN RAISE EXCEPTION 'Approved kitchen cancellation not saved'; END IF;
END $$;
-- Immutable guest recipient and consent cannot be replaced by staff.
SELECT expect_denied($q$UPDATE guest_orders SET customer_phone='918888888888' WHERE id='77777777-7777-7777-7777-777777777777'$q$);
SELECT expect_denied($q$UPDATE guest_orders SET whatsapp_opt_in=false WHERE id='77777777-7777-7777-7777-777777777777'$q$);
-- Authorized handlers can ask for payment.
DO $$ BEGIN IF confirm_guest_order_payment('77777777-7777-7777-7777-777777777777') <> 'awaiting_payment' THEN RAISE EXCEPTION 'Handler payment confirmation failed'; END IF; END $$;
SELECT set_config('test.user','55555555-5555-5555-5555-555555555555',false);
SELECT expect_denied($q$SELECT confirm_guest_order_payment('77777777-7777-7777-7777-777777777777')$q$);
RESET ROLE;
-- Legitimate split: child is saved before the parent's kitchen allocation changes.
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES ('22222222-2222-2222-2222-222222222222','order','child','{"splitOf":"bill","status":"settled","lines":[{"itemId":"tea","qty":1,"price":100}],"discountPct":10,"discountAmt":10,"subtotal":100}');
SET ROLE authenticated;
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
UPDATE restaurant_records SET payload=payload||'{"subtotal":200,"discountAmt":20,"lines":[{"itemId":"tea","qty":2,"price":100}],"kotSubmittedQty":{"tea":2},"kotSettledQty":{"tea":1}}' WHERE record_id='bill';
RESET ROLE;
UPDATE accounts SET status='paused';
SET ROLE authenticated;
SELECT expect_denied($q$INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES ('22222222-2222-2222-2222-222222222222','table','paused-write','{}')$q$);
DO $$ DECLARE n integer; BEGIN
  UPDATE restaurant_records SET payload='{}' WHERE record_id='bill'; GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Paused cashier changed a record'; END IF;
END $$;
RESET ROLE;
SELECT 'All isolated selected-finding database tests passed' AS result;