\set ON_ERROR_STOP on
-- Run ONLY on a disposable local database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA auth; CREATE SCHEMA IF NOT EXISTS extensions;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE TABLE restaurants(id uuid PRIMARY KEY, account_id uuid, name text DEFAULT 'Outlet');
CREATE TABLE restaurant_members(restaurant_id uuid, user_id uuid, role restaurant_role, created_at timestamptz DEFAULT now());
CREATE TABLE staff_logins(user_id uuid, whatsapp text);
CREATE TABLE restaurant_records(restaurant_id uuid, kind text, record_id text, payload jsonb, deleted boolean DEFAULT false, updated_at timestamptz DEFAULT now(), PRIMARY KEY(restaurant_id,kind,record_id));
CREATE TABLE restaurant_audit_log(id bigserial, restaurant_id uuid, at timestamptz DEFAULT now(), kind text, record_id text, action text, changes jsonb);
CREATE TABLE gift_cards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid, code text UNIQUE, initial_amount numeric, balance numeric, issued_restaurant_id uuid, guest_name text, guest_phone text, expires_on date, status text NOT NULL DEFAULT 'active' CHECK (status = ANY (ARRAY['active','void'])), created_by uuid, created_at timestamptz DEFAULT now());
CREATE TABLE gift_card_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), card_id uuid, account_id uuid, restaurant_id uuid, kind text CHECK (kind = ANY (ARRAY['issue','redeem','void'])), amount numeric, by_user uuid, pay_mode text, pay_ref text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE FUNCTION is_platform_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('test.user',true) = '99999999-9999-9999-9999-999999999999' $$;
CREATE FUNCTION has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(rs)) $$;
CREATE FUNCTION is_restaurant_admin(r uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT has_restaurant_role(r,auth.uid(),ARRAY['owner','manager']::restaurant_role[]) $$;
CREATE FUNCTION account_feature(a uuid, f text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,INSERT,UPDATE ON restaurant_records TO authenticated;
\ir ../../docs/migrations/2026-12-08-menu-price-floor-and-gift-card-check.sql

CREATE FUNCTION expect_refused(statement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE ok boolean := false;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN insufficient_privilege OR check_violation OR raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'Expected refusal: %', statement; END IF;
END $$;
\set R '''22222222-2222-2222-2222-222222222222'''
INSERT INTO restaurants VALUES (:R,'11111111-1111-1111-1111-111111111111');
INSERT INTO restaurant_members VALUES
(:R,'33333333-3333-3333-3333-333333333333','cashier', now() - interval '30 days'),
(:R,'66666666-6666-6666-6666-666666666666','owner', now() - interval '30 days'),
(:R,'77777777-7777-7777-7777-777777777777','manager', now() - interval '30 days');
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
(:R,'menu','tea','{"price":100,"prices":{"takeaway":90}}'),
(:R,'menu','roti','{"price":40,"variants":[{"name":"Plain","price":40},{"name":"Butter","price":60}]}'),
(:R,'menu','fries','{"price":150}'),
(:R,'menu','old','{"price":200}');
UPDATE restaurant_records SET deleted=true WHERE record_id='old';
-- fries cost 140 three days ago; tea cost 50 a month ago.
INSERT INTO restaurant_audit_log(restaurant_id,at,kind,record_id,action,changes) VALUES
(:R, now()-interval '3 days','menu','fries','changed','[{"field":"price","from":140,"to":150}]'),
(:R, now()-interval '30 days','menu','tea','changed','[{"field":"price","from":50,"to":100}]'),
(:R, now()-interval '2 days','menu','roti','changed','[{"field":"variants","from":[{"name":"Plain","price":35},{"name":"Butter","price":60}],"to":[]}]');

CREATE FUNCTION bill(id text, ot text, lines jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload)
  VALUES ('22222222-2222-2222-2222-222222222222','order',id, jsonb_build_object('status','settled','orderType',ot,'lines',lines)) $$;

SET ROLE authenticated;
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
-- Menu price, add-on on top, order-type price, portion price: allowed.
SELECT bill('b1','dine-in','[{"itemId":"tea","qty":1,"price":100},{"itemId":"tea|a:x","menuItemId":"tea","qty":1,"price":120}]');
SELECT bill('b2','takeaway','[{"itemId":"tea","qty":1,"price":90}]');
SELECT bill('b3','dine-in','[{"itemId":"roti|v:b","menuItemId":"roti","variant":"Butter","qty":2,"price":60}]');
-- Last week's price still passes (bill opened before the change, or an offline counter).
SELECT bill('b4','dine-in','[{"itemId":"fries","qty":1,"price":140}]');
SELECT bill('b5','dine-in','[{"itemId":"roti|v:p","menuItemId":"roti","variant":"Plain","qty":1,"price":35}]');
-- A removed dish can still be settled.
SELECT bill('b6','dine-in','[{"itemId":"old","qty":1,"price":200}]');
-- Below menu price: refused.
SELECT expect_refused($q$SELECT bill('x1','dine-in','[{"itemId":"tea","qty":1,"price":1}]')$q$);
SELECT expect_refused($q$SELECT bill('x2','dine-in','[{"itemId":"tea","qty":1,"price":90}]')$q$);   -- takeaway price on a dine-in bill
SELECT expect_refused($q$SELECT bill('x3','dine-in','[{"itemId":"tea","qty":1,"price":50}]')$q$);   -- a month-old price
SELECT expect_refused($q$SELECT bill('x4','dine-in','[{"itemId":"fries","qty":1,"price":139}]')$q$);
SELECT expect_refused($q$SELECT bill('x5','dine-in','[{"itemId":"roti|v:b","menuItemId":"roti","variant":"Butter","qty":1,"price":40}]')$q$);
SELECT expect_refused($q$SELECT bill('x6','dine-in','[{"itemId":"roti|v:z","menuItemId":"roti","variant":"Mini","qty":1,"price":5}]')$q$);
SELECT expect_refused($q$SELECT bill('x7','dine-in','[{"itemId":"made-up","qty":1,"price":1}]')$q$);
SELECT expect_refused($q$SELECT bill('x8','dine-in','[{"itemId":"old","qty":1,"price":20}]')$q$);
-- Held at a low price then settled: refused at settlement.
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES (:R,'order','h1','{"status":"held","orderType":"dine-in","lines":[{"itemId":"tea","qty":1,"price":1}]}');
SELECT expect_refused($q$UPDATE restaurant_records SET payload=payload||'{"status":"settled"}' WHERE record_id='h1'$q$);
-- The owner is not checked.
SELECT set_config('test.user','66666666-6666-6666-6666-666666666666',false);
SELECT bill('o1','dine-in','[{"itemId":"tea","qty":1,"price":1}]');

-- Gift cards.
RESET ROLE;
DO $$ DECLARE c gift_cards; BEGIN
  PERFORM set_config('test.user','66666666-6666-6666-6666-666666666666',false);
  c := issue_gift_card_paid('22222222-2222-2222-2222-222222222222',500,'Asha','9876543210','cash');
  IF c.status <> 'pending' THEN RAISE EXCEPTION 'New card must wait for a payment check'; END IF;
  PERFORM expect_refused(format('SELECT confirm_gift_card_payment(%L)', c.id));          -- issuer
  PERFORM set_config('test.user','33333333-3333-3333-3333-333333333333',false);
  PERFORM expect_refused(format('SELECT confirm_gift_card_payment(%L)', c.id));          -- cashier
  PERFORM expect_refused('SELECT platform_pending_gift_cards()');
  -- a manager login added after the card was issued
  INSERT INTO restaurant_members VALUES ('22222222-2222-2222-2222-222222222222','88888888-8888-8888-8888-888888888888','manager', now() + interval '1 minute');
  PERFORM set_config('test.user','88888888-8888-8888-8888-888888888888',false);
  PERFORM expect_refused(format('SELECT confirm_gift_card_payment(%L)', c.id));
  PERFORM set_config('test.user','77777777-7777-7777-7777-777777777777',false);
  c := confirm_gift_card_payment(c.id);
  IF c.status <> 'active' OR c.confirmed_by IS NULL THEN RAISE EXCEPTION 'Manager confirmation failed'; END IF;
  PERFORM expect_refused(format('SELECT confirm_gift_card_payment(%L)', c.id));          -- already confirmed
  -- XTSY confirms, and a waiting card can be cancelled.
  PERFORM set_config('test.user','66666666-6666-6666-6666-666666666666',false);
  c := issue_gift_card_paid('22222222-2222-2222-2222-222222222222',700,'Ravi','9876500000','upi','UTR12345');
  PERFORM set_config('test.user','99999999-9999-9999-9999-999999999999',false);
  IF jsonb_array_length(platform_pending_gift_cards()) <> 1 THEN RAISE EXCEPTION 'Console list wrong'; END IF;
  c := confirm_gift_card_payment(c.id);
  IF c.status <> 'active' THEN RAISE EXCEPTION 'XTSY confirmation failed'; END IF;
  PERFORM set_config('test.user','66666666-6666-6666-6666-666666666666',false);
  c := issue_gift_card_paid('22222222-2222-2222-2222-222222222222',300,'Mina','9876511111','cash');
  c := void_gift_card('22222222-2222-2222-2222-222222222222', c.id);
  IF c.status <> 'void' THEN RAISE EXCEPTION 'Cancel of a waiting card failed'; END IF;
END $$;
SELECT 'ALL CHECKS PASSED' AS result;
