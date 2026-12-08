\set ON_ERROR_STOP on
-- Run ONLY on a disposable local database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA auth;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE TABLE restaurants(id uuid PRIMARY KEY, account_id uuid);
CREATE TABLE restaurant_members(restaurant_id uuid, user_id uuid, role restaurant_role);
CREATE TABLE restaurant_records(restaurant_id uuid, kind text, record_id text, payload jsonb, deleted boolean DEFAULT false, updated_at timestamptz DEFAULT now(), PRIMARY KEY(restaurant_id,kind,record_id));
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE FUNCTION is_platform_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('test.user',true) = '99999999-9999-9999-9999-999999999999' $$;
CREATE FUNCTION has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(rs)) $$;
\ir ../../docs/migrations/2026-12-08-loyalty-manager-redemption-guard.sql
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,INSERT,UPDATE ON restaurant_records TO authenticated;
-- Direct balance assertions are test-only; the deployed function remains non-callable by clients.
GRANT EXECUTE ON FUNCTION loyalty_balance(uuid,text,text) TO authenticated;

CREATE FUNCTION expect_refused(statement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE ok boolean := false;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN check_violation OR raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'Expected refusal: %', statement; END IF;
END $$;
\set R '''22222222-2222-2222-2222-222222222222'''
\set OWNER '''66666666-6666-6666-6666-666666666666'''
\set MANAGER '''77777777-7777-7777-7777-777777777777'''
\set CASHIER '''33333333-3333-3333-3333-333333333333'''
INSERT INTO restaurants VALUES (:R,'11111111-1111-1111-1111-111111111111');
INSERT INTO restaurant_members VALUES (:R,:OWNER,'owner'),(:R,:MANAGER,'manager'),(:R,:CASHIER,'cashier');
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
(:R,'settings','settings','{"loyaltyPct":10}'),
(:R,'customer','9876543210','{"id":"9876543210","phone":"9876543210","pointsAdjustment":0}');

CREATE FUNCTION seed_sale(id text, n integer, amount numeric) RETURNS void LANGUAGE sql AS $$
  INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
  ('22222222-2222-2222-2222-222222222222','order',id,jsonb_build_object(
    'status','settled','billNo','POS/' || id,'createdAt',n,'customer',jsonb_build_object('phone','+91 98765 43210'),
    'lines',jsonb_build_array(jsonb_build_object('qty',1,'price',amount)),'subtotal',amount,'discountAmt',0,
    'taxable',amount,'total',amount,'payments',jsonb_build_array(jsonb_build_object('mode','cash','amount',amount))))
$$;
CREATE FUNCTION redeem(id text, n integer, points numeric) RETURNS void LANGUAGE sql AS $$
  INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
  ('22222222-2222-2222-2222-222222222222','order',id,jsonb_build_object(
    'status','settled','billNo','POS/' || id,'createdAt',n,'customer',jsonb_build_object('phone','9876543210'),
    'lines',jsonb_build_array(jsonb_build_object('qty',1,'price',100)),'subtotal',100,'discountAmt',0,
    'taxable',100,'total',100,'payments',jsonb_build_array(jsonb_build_object('mode','points','amount',points),jsonb_build_object('mode','cash','amount',100-points))))
$$;

SET ROLE authenticated;
SELECT set_config('test.user',:CASHIER,false);
SELECT seed_sale('c1',1,100); SELECT seed_sale('c2',2,100); SELECT seed_sale('c3',3,100);
SELECT seed_sale('c4',4,100); SELECT seed_sale('c5',5,100); SELECT seed_sale('c6',6,100);
DO $$ BEGIN
  IF loyalty_balance('22222222-2222-2222-2222-222222222222','9876543210','') <> 10 THEN
    RAISE EXCEPTION 'Sixth eligible visit should earn 10 points';
  END IF;
END $$;

-- A caller-supplied true stamp is overridden for a manager; the fake ₹1,000 sale earns nothing.
SELECT set_config('test.user',:MANAGER,false);
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
(:R,'order','fake-manager',jsonb_build_object('status','settled','billNo','POS/fake','createdAt',7,
  'loyaltyEligible',true,'customer',jsonb_build_object('phone','9876543210'),
  'lines',jsonb_build_array(jsonb_build_object('qty',1,'price',1000)),'subtotal',1000,'discountAmt',0,
  'taxable',1000,'total',1000,'payments',jsonb_build_array(jsonb_build_object('mode','cash','amount',1000))));
DO $$ BEGIN
  IF (SELECT payload->>'loyaltyEligible' FROM restaurant_records WHERE record_id='fake-manager') <> 'false' THEN
    RAISE EXCEPTION 'Manager sale was not stamped ineligible';
  END IF;
  IF loyalty_balance('22222222-2222-2222-2222-222222222222','9876543210','') <> 10 THEN
    RAISE EXCEPTION 'Manager sale minted points';
  END IF;
END $$;

-- The stamp cannot be rewritten after settlement.
UPDATE restaurant_records SET payload=jsonb_set(payload,'{loyaltyEligible}','true'::jsonb) WHERE record_id='fake-manager';
DO $$ BEGIN
  IF (SELECT payload->>'loyaltyEligible' FROM restaurant_records WHERE record_id='fake-manager') <> 'false' THEN
    RAISE EXCEPTION 'Eligibility stamp was changed';
  END IF;
END $$;

-- The genuine 10 points remain usable; 20 or a second redemption are refused.
SELECT redeem('valid-redeem',8,10);
SELECT expect_refused($q$SELECT redeem('too-many',9,20)$q$);
SELECT expect_refused($q$SELECT redeem('double-spend',10,1)$q$);

-- A later manager sale still cannot fund even one point.
SELECT seed_sale('fake-manager-2',11,5000);
SELECT expect_refused($q$SELECT redeem('fake-funded-redeem',12,1)$q$);

-- Owner/cashier sales still earn normally, and an owner's manual adjustment remains part of balance.
SELECT set_config('test.user',:OWNER,false);
SELECT seed_sale('owner-sale',13,100);
UPDATE restaurant_records SET payload=jsonb_set(payload,'{pointsAdjustment}','5'::jsonb) WHERE kind='customer';
DO $$ BEGIN
  IF loyalty_balance('22222222-2222-2222-2222-222222222222','9876543210','') <> 15 THEN
    RAISE EXCEPTION 'Owner sale or adjustment missing from balance';
  END IF;
END $$;

-- No phone and no saved guest cannot be used to spend points.
SELECT expect_refused($q$INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
('22222222-2222-2222-2222-222222222222','order','no-phone','{"status":"settled","billNo":"POS/no-phone","createdAt":14,"lines":[{"qty":1,"price":100}],"subtotal":100,"total":100,"payments":[{"mode":"points","amount":1},{"mode":"cash","amount":99}]}')$q$);

RESET ROLE;
SELECT 'ALL LOYALTY CHECKS PASSED' AS result;
