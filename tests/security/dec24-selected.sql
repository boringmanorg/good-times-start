\set ON_ERROR_STOP on
-- Run ONLY on a disposable local database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA auth;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE TABLE restaurants(id uuid PRIMARY KEY, account_id uuid);
CREATE TABLE restaurant_members(restaurant_id uuid, user_id uuid, role restaurant_role);
CREATE TABLE restaurant_records(restaurant_id uuid, kind text, record_id text, payload jsonb, deleted boolean DEFAULT false, updated_at timestamptz DEFAULT now(), PRIMARY KEY(restaurant_id,kind,record_id));
CREATE TABLE staff_logins(login text PRIMARY KEY, whatsapp text NOT NULL DEFAULT '', role restaurant_role NOT NULL, restaurant_id uuid, user_id uuid);
CREATE TABLE settle_approvals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL, user_id uuid NOT NULL, bill_key text, created_at timestamptz NOT NULL DEFAULT now(), purpose text NOT NULL DEFAULT 'settle');
CREATE TABLE terminals(restaurant_id uuid NOT NULL, device_id text NOT NULL, series text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '',
  app text NOT NULL DEFAULT '', device_kind text NOT NULL DEFAULT '', login_email text NOT NULL DEFAULT '', user_id uuid, status text NOT NULL DEFAULT 'active',
  first_seen timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now(), last_ip text, last_location text, network_seen_at timestamptz,
  approved_at timestamptz, approved_by uuid, approved_via text, PRIMARY KEY(restaurant_id, device_id));
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('email', current_setting('test.user',true) || '@x.pos') $$;
CREATE FUNCTION is_platform_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION account_is_live(a uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(rs)) $$;
CREATE FUNCTION is_member(r uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u) $$;
-- Stand-in for the time-based code: "123456" is the code showing now.
CREATE FUNCTION admin_code_step(r uuid, c text) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT CASE WHEN c = '123456' THEN 1::bigint END $$;
CREATE FUNCTION use_staff_approval(_id text, _purpose text, _restaurant uuid, _user uuid, _bill text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE appr uuid;
BEGIN
  IF coalesce(_id, '') = '' THEN RETURN false; END IF;
  SELECT a.id INTO appr FROM settle_approvals a WHERE a.id::text = _id AND a.purpose = _purpose AND a.restaurant_id = _restaurant AND a.user_id = _user
     AND a.created_at > now() - interval '15 minutes' AND (a.bill_key IS NULL OR a.bill_key = _bill) FOR UPDATE;
  IF appr IS NULL THEN RETURN false; END IF;
  UPDATE settle_approvals SET bill_key = _bill WHERE id = appr AND bill_key IS NULL;
  RETURN true;
END $$;
\ir ../../docs/migrations/2026-12-08-loyalty-manager-redemption-guard.sql
\ir ../../docs/migrations/2026-12-09-terminal-claims-and-points-approval.sql
\ir ../../docs/migrations/2026-12-24-selected-security-fixes.sql
\ir ../../docs/migrations/2026-12-26-owner-self-points.sql
DROP TRIGGER IF EXISTS guard_customer_points_adjustment ON restaurant_records;
CREATE TRIGGER guard_customer_points_adjustment BEFORE INSERT OR UPDATE ON restaurant_records FOR EACH ROW EXECUTE FUNCTION guard_customer_points_adjustment();
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,INSERT,UPDATE ON restaurant_records TO authenticated;
GRANT EXECUTE ON FUNCTION loyalty_balance(uuid,text,text) TO authenticated;

CREATE FUNCTION expect_refused(statement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE ok boolean := false;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN check_violation OR raise_exception OR insufficient_privilege THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'Expected refusal: %', statement; END IF;
END $$;
CREATE FUNCTION expect(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; END $$;

\set R '''22222222-2222-2222-2222-222222222222'''
\set OWNER '''66666666-6666-6666-6666-666666666666'''
\set CASHIER '''33333333-3333-3333-3333-333333333333'''
\set CASHIER2 '''44444444-4444-4444-4444-444444444444'''
\set CAPTAIN '''55555555-5555-5555-5555-555555555555'''
INSERT INTO restaurants VALUES (:R,'11111111-1111-1111-1111-111111111111');
INSERT INTO restaurant_members VALUES (:R,:OWNER,'owner'),(:R,:CASHIER,'cashier'),(:R,:CASHIER2,'cashier'),(:R,:CAPTAIN,'captain');
INSERT INTO staff_logins VALUES ('billdesk','+91 90000 11111','cashier',:R,:CASHIER),('admin','9000022222','owner',:R,:OWNER);
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
(:R,'settings','settings','{"loyaltyPct":10}'),
(:R,'customer','9876543210','{"id":"9876543210","phone":"9876543210","pointsAdjustment":0}'),
(:R,'customer','9000011111','{"id":"9000011111","phone":"9000011111","pointsAdjustment":0}');

CREATE FUNCTION sale(id text, n integer, phone text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
  ('22222222-2222-2222-2222-222222222222','order',id,jsonb_build_object(
    'status','settled','billNo','POS/' || id,'createdAt',n,'customer',jsonb_build_object('phone',phone),
    'lines',jsonb_build_array(jsonb_build_object('qty',1,'price',100)),'subtotal',100,'discountAmt',0,
    'taxable',100,'total',100,'payments',jsonb_build_array(jsonb_build_object('mode','cash','amount',100))))
$$;
CREATE FUNCTION redeem(id text, n integer, points numeric, approval text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
  ('22222222-2222-2222-2222-222222222222','order',id,jsonb_build_object(
    'status','settled','billNo','POS/' || id,'createdAt',n,'customer',jsonb_build_object('phone','9876543210'),'pointsApproval',approval,
    'lines',jsonb_build_array(jsonb_build_object('qty',1,'price',100)),'subtotal',100,'discountAmt',0,
    'taxable',100,'total',100,'payments',jsonb_build_array(jsonb_build_object('mode','points','amount',points),jsonb_build_object('mode','cash','amount',100-points))))
$$;

----------------------------------------------------------------- loyalty
SELECT set_config('test.user',:CASHIER,false);
SELECT sale('g' || n, n, '9876543210') FROM generate_series(1,8) n;      -- a real guest: 3 earning visits = 30 points
SELECT sale('s' || n, 20 + n, '90000 11111') FROM generate_series(1,8) n; -- the cashier's own number
SELECT expect(loyalty_balance('22222222-2222-2222-2222-222222222222','9876543210','') = 30, 'guest earns 30');
SELECT expect(loyalty_balance('22222222-2222-2222-2222-222222222222','9000011111','') = 0, 'staff number earns nothing');
SELECT expect((SELECT bool_and(payload->>'loyaltyEligible' = 'false') FROM restaurant_records WHERE record_id LIKE 's%' AND kind='order'), 'staff-number sales stamped ineligible');

-- No approval, a made-up approval, a wrong code: refused.
SELECT expect_refused($q$SELECT redeem('r-none',40,10,'')$q$);
SELECT expect_refused($q$SELECT redeem('r-fake',41,10,gen_random_uuid()::text)$q$);
SELECT expect(approve_admin_action('22222222-2222-2222-2222-222222222222','000000','points') IS NULL, 'wrong code gives no approval');
-- A discount approval can't stand in for a points approval.
SELECT approve_admin_action('22222222-2222-2222-2222-222222222222','123456','discount') AS disc \gset
SELECT expect_refused(format($q$SELECT redeem('r-disc',42,10,%L)$q$, :'disc'));
-- The right code: accepted once, for that bill only.
SELECT approve_admin_action('22222222-2222-2222-2222-222222222222','123456','points') AS ok \gset
SELECT redeem('r-ok',43,10,:'ok');
SELECT expect_refused(format($q$SELECT redeem('r-again',44,10,%L)$q$, :'ok'));
-- Another cashier can't use this cashier's approval.
SELECT approve_admin_action('22222222-2222-2222-2222-222222222222','123456','points') AS mine \gset
SELECT set_config('test.user',:CASHIER2,false);
SELECT expect_refused(format($q$SELECT redeem('r-other',45,10,%L)$q$, :'mine'));
-- The owner needs no code, and the balance rule still holds.
SELECT set_config('test.user',:OWNER,false);
SELECT redeem('r-owner',46,10,'');
SELECT expect_refused($q$SELECT redeem('r-owner-over',47,50,'')$q$);
RESET ROLE;

----------------------------------------------------------------- terminals
SELECT set_config('test.user',:CASHIER,false);
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','pos','desktop') = 'pending', 'new device waits');
SELECT expect(approve_this_terminal(:R,'device-aaaa-1111','Counter 1','123456') = 'active', 'code approves own device');
UPDATE terminals SET last_ip = '1.2.3.4';

-- Another staff login names that device: the device stays approved and with its holder.
SELECT set_config('test.user',:CAPTAIN,false);
SELECT expect(touch_terminal(:R,'DEVICE-aaaa-1111','B','waiter','android') = 'pending', 'other login is told to wait');
SELECT expect((SELECT status = 'active' AND user_id = :CASHIER AND app = 'pos' AND last_ip = '1.2.3.4' AND claim_user_id = :CAPTAIN FROM terminals), 'holder untouched, request recorded');
SELECT expect(terminal_is_blocked(:R,'device-aaaa-1111'), 'the asking login cannot sync as that device');
SELECT expect_refused($q$SELECT approve_this_terminal('22222222-2222-2222-2222-222222222222','device-aaaa-1111','Mine','000000')$q$);
SELECT expect((SELECT user_id = '33333333-3333-3333-3333-333333333333' FROM terminals), 'wrong code hands nothing over');
SELECT expect_refused($q$SELECT decide_terminal('22222222-2222-2222-2222-222222222222','device-aaaa-1111','Mine',true)$q$);

-- The holder carries on and the request stays for the admin.
SELECT set_config('test.user',:CASHIER,false);
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','pos','desktop') = 'active', 'holder still active');
SELECT expect(NOT terminal_is_blocked(:R,'device-aaaa-1111'), 'holder still syncs');
SELECT expect((SELECT claim_user_id = :CAPTAIN FROM terminals), 'request kept');

-- The admin turns the request away: nothing changes for the device.
SELECT set_config('test.user',:OWNER,false);
SELECT expect(decide_terminal(:R,'device-aaaa-1111','x',false) = 'active', 'turning a request away keeps the device active');
SELECT expect((SELECT claim_user_id IS NULL AND user_id = :CASHIER AND status = 'active' FROM terminals), 'request dropped only');

-- A real shift change: the request is approved with the admin code on the device.
SELECT set_config('test.user',:CASHIER2,false);
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','pos','desktop') = 'pending', 'next cashier asks');
SELECT expect(approve_this_terminal(:R,'device-aaaa-1111','Counter 1','123456') = 'active', 'code hands the device over');
SELECT expect((SELECT user_id = :CASHIER2 AND claim_user_id IS NULL AND last_ip IS NULL AND status = 'active' FROM terminals), 'handed over, network cleared');
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','pos','desktop') = 'active', 'new holder active');

-- ...or by the admin in Settings.
SELECT set_config('test.user',:CASHIER,false);
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','pos','desktop') = 'pending', 'first cashier asks back');
SELECT set_config('test.user',:OWNER,false);
SELECT expect(decide_terminal(:R,'device-aaaa-1111','Counter 1',true) = 'active', 'admin hands over');
SELECT expect((SELECT user_id = :CASHIER AND claim_user_id IS NULL FROM terminals), 'handed back');
-- The admin signing in on a device takes it directly, and staff follow an admin without waiting.
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','manager','desktop') = 'active', 'admin takes over');
SELECT set_config('test.user',:CASHIER,false);
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','pos','desktop') = 'active', 'staff after admin');
-- Outsiders get nothing.
SELECT set_config('test.user','88888888-8888-8888-8888-888888888888',false);
SELECT expect(touch_terminal(:R,'device-aaaa-1111','A','pos','desktop') = 'unknown', 'non-member');
SELECT expect((SELECT user_id = :CASHIER FROM terminals), 'non-member changed nothing');

----------------------------------------------------------------- new guest approval and settings scrub
SELECT set_config('test.user',:CASHIER,false);
INSERT INTO restaurant_records VALUES (:R,'customer','7777777777','{"id":"7777777777","phone":"7777777777","createdAt":1,"pointsApproved":true}',false,now());
SELECT expect((SELECT payload->>'pointsApproved' = 'false' FROM restaurant_records WHERE kind='customer' AND record_id='7777777777'), 'counter-added guest starts unapproved even when the caller claims approval');
SELECT sale('n' || n, 100 + n, '7777777777') FROM generate_series(1,8) n;
SELECT expect(loyalty_balance(:R,'7777777777','') = 0, 'unapproved guest earns nothing');
UPDATE restaurant_records SET payload = payload || '{"pointsApproved":true}'::jsonb WHERE kind='customer' AND record_id='7777777777';
SELECT expect((SELECT payload->>'pointsApproved' = 'false' FROM restaurant_records WHERE kind='customer' AND record_id='7777777777'), 'cashier cannot approve their own guest');
SELECT set_config('test.user',:OWNER,false);
UPDATE restaurant_records SET payload = payload || '{"pointsApproved":true}'::jsonb WHERE kind='customer' AND record_id='7777777777';
SELECT expect((SELECT payload->>'pointsApproved' = 'true' FROM restaurant_records WHERE kind='customer' AND record_id='7777777777'), 'owner approves points');
SELECT sale('a' || n, 200 + n, '7777777777') FROM generate_series(1,8) n;
SELECT expect(loyalty_balance(:R,'7777777777','') = 80, 'only post-approval bills earn points');
INSERT INTO restaurant_records VALUES (:R,'customer','6666666666','{"id":"6666666666","phone":"6666666666","createdAt":1,"pointsApproved":false,"pointsAdjustment":12}',false,now());
SELECT expect(loyalty_balance(:R,'6666666666','') = 12, 'manual points remain usable before guest approval');
INSERT INTO restaurant_records VALUES (:R,'settings','settings','{"name":"Outlet","loyaltyPct":10,"adminCode":{"secret":"legacy"},"adminPin":{"hash":"legacy"}}',false,now())
ON CONFLICT (restaurant_id,kind,record_id) DO UPDATE SET payload=EXCLUDED.payload;
SELECT expect((SELECT NOT payload ? 'adminCode' AND NOT payload ? 'adminPin' AND payload->>'loyaltyPct' = '10' FROM restaurant_records WHERE kind='settings'), 'settings keep operations but strip old admin credentials');

----------------------------------------------------------------- owner self-adjustment
\set OTHEROWNER '''77777777-7777-7777-7777-777777777777'''
INSERT INTO restaurant_members VALUES (:R,:OTHEROWNER,'owner');
INSERT INTO staff_logins VALUES ('owner2','9333344444','owner',:R,:OTHEROWNER);
SELECT set_config('test.user','',false); -- Seed existing balances as maintenance, not as an owner self-adjustment.
INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
(:R,'customer','9000022222','{"id":"9000022222","phone":"9000022222","pointsAdjustment":10}'),
(:R,'customer','9000033333','{"id":"9000033333","phone":"9000033333","pointsAdjustment":0}');
SELECT set_config('test.user',:OWNER,false);
UPDATE restaurant_records SET payload = payload || '{"pointsAdjustment":60,"name":"Owner"}'::jsonb WHERE kind='customer' AND record_id='9000022222';
SELECT expect((SELECT payload->>'pointsAdjustment' = '10' AND payload->>'name' = 'Owner' FROM restaurant_records WHERE kind='customer' AND record_id='9000022222'), 'owner cannot add points to their own formatted mobile number, but can edit other fields');
UPDATE restaurant_records SET payload = payload || '{"pointsAdjustment":4}'::jsonb WHERE kind='customer' AND record_id='9000022222';
SELECT expect((SELECT payload->>'pointsAdjustment' = '4' FROM restaurant_records WHERE kind='customer' AND record_id='9000022222'), 'owner can still remove points from their own number');
UPDATE restaurant_records SET payload = payload || '{"pointsAdjustment":50}'::jsonb WHERE kind='customer' AND record_id='9000033333';
SELECT expect((SELECT payload->>'pointsAdjustment' = '50' FROM restaurant_records WHERE kind='customer' AND record_id='9000033333'), 'owner can still add points for another guest');
SELECT set_config('test.user',:OTHEROWNER,false);
UPDATE restaurant_records SET payload = payload || '{"pointsAdjustment":14}'::jsonb WHERE kind='customer' AND record_id='9000022222';
SELECT expect((SELECT payload->>'pointsAdjustment' = '14' FROM restaurant_records WHERE kind='customer' AND record_id='9000022222'), 'another owner can adjust the first owner guest record');
SELECT set_config('test.user',:OWNER,false);
UPDATE staff_logins SET whatsapp='9000022223' WHERE login='admin';
INSERT INTO restaurant_records VALUES (:R,'customer','9000022223','{"id":"9000022223","phone":"9000022223","pointsAdjustment":100}',false,now());
SELECT expect((SELECT NOT payload ? 'pointsAdjustment' FROM restaurant_records WHERE kind='customer' AND record_id='9000022223'), 'owner cannot create their own guest record with free points');
INSERT INTO restaurant_records VALUES (:R,'customer','9000033334','{"id":"9000033334","phone":"9000033334","pointsAdjustment":100}',false,now());
SELECT expect((SELECT payload->>'pointsAdjustment' = '100' FROM restaurant_records WHERE kind='customer' AND record_id='9000033334'), 'owner can create another guest with a manual adjustment');
SELECT 'ALL TERMINAL, POINTS, GUEST APPROVAL, SETTINGS AND OWNER SELF-ADJUSTMENT CHECKS PASSED' AS result;
