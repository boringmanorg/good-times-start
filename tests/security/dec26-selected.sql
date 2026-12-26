\set ON_ERROR_STOP on
CREATE SCHEMA auth;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TYPE restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text);
CREATE TABLE restaurant_members(restaurant_id uuid,user_id uuid,role restaurant_role,display_name text,email text,PRIMARY KEY(restaurant_id,user_id));
CREATE TABLE restaurant_invites(id uuid PRIMARY KEY,restaurant_id uuid,invited_by uuid,email text,role restaurant_role);
CREATE TABLE staff_logins(restaurant_id uuid,user_id uuid,active boolean);
CREATE TABLE restaurant_records(restaurant_id uuid,kind text,record_id text,deleted boolean,payload jsonb,updated_at timestamptz DEFAULT now());
CREATE TABLE guest_orders(id uuid PRIMARY KEY,status text,order_uid text);
CREATE FUNCTION is_member(r uuid,u uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u) $$;
CREATE FUNCTION has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(rs)) $$;
CREATE FUNCTION readable_restaurant_ids() RETURNS SETOF uuid LANGUAGE sql SECURITY DEFINER STABLE AS $$ SELECT restaurant_id FROM restaurant_members WHERE user_id=auth.uid() $$;
ALTER TABLE restaurant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY team_read ON restaurant_members FOR SELECT TO authenticated USING (is_member(restaurant_id,auth.uid()));
CREATE POLICY records_read ON restaurant_records FOR SELECT TO authenticated USING (is_member(restaurant_id,auth.uid()));
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT ON restaurant_members,restaurant_records TO authenticated;
GRANT UPDATE,SELECT ON guest_orders TO authenticated;
\ir ../../docs/migrations/2026-12-26-selected-security-fixes.sql
CREATE FUNCTION expect(ok boolean,what text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %',what; END IF; END $$;
CREATE FUNCTION refused(q text) RETURNS void LANGUAGE plpgsql AS $$ DECLARE blocked boolean:=false; BEGIN BEGIN EXECUTE q; EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END; IF NOT blocked THEN RAISE EXCEPTION 'Expected refusal: %',q; END IF; END $$;
\set R '''11111111-1111-1111-1111-111111111111'''
\set OWNER '''22222222-2222-2222-2222-222222222222'''
\set MANAGER '''33333333-3333-3333-3333-333333333333'''
\set CASHIER '''44444444-4444-4444-4444-444444444444'''
\set GUEST '''55555555-5555-5555-5555-555555555555'''
INSERT INTO restaurant_members VALUES (:R,:OWNER,'owner','Owner','owner@x.pos'),(:R,:MANAGER,'manager','Manager','manager@x.pos'),(:R,:CASHIER,'cashier','Cashier','cashier@x.pos');
INSERT INTO restaurant_records VALUES (:R,'customer','9876543210',true,'{"name":"Deleted guest","phone":"9876543210"}',now()),(:R,'customer','9123456789',false,'{"name":"Visible guest"}',now());
INSERT INTO guest_orders VALUES (:GUEST,'completed','bill-1');
SELECT set_config('test.user',:CASHIER,false);
SET ROLE authenticated;
SELECT expect((SELECT count(*) FROM restaurant_members)=1,'cashier reads only self');
SELECT expect((SELECT count(*) FROM restaurant_records)=1,'deleted guest including phone key hidden');
SELECT expect((SELECT key_hash=encode(sha256(convert_to('9876543210','UTF8')),'hex') FROM deleted_guest_keys('11111111-1111-1111-1111-111111111111')),'deletion notice is digest only');
SELECT refused($q$UPDATE guest_orders SET status='new' WHERE id='55555555-5555-5555-5555-555555555555'$q$);
SELECT refused($q$SELECT * FROM deleted_guest_keys('99999999-9999-9999-9999-999999999999')$q$);
RESET ROLE;
SELECT set_config('test.user',:OWNER,false);
SET ROLE authenticated;
SELECT expect((SELECT count(*) FROM restaurant_members)=3,'owner still manages team');
SELECT expect((SELECT count(*) FROM restaurant_records)=1,'deleted guest hidden from admin too');
RESET ROLE;
-- All closed states are terminal; normal progress and an unlinked failed claim still work.
UPDATE guest_orders SET status='new',order_uid=null WHERE false;
INSERT INTO guest_orders VALUES ('66666666-6666-6666-6666-666666666666','new',null);
UPDATE guest_orders SET status='accepted' WHERE id='66666666-6666-6666-6666-666666666666';
UPDATE guest_orders SET status='new' WHERE id='66666666-6666-6666-6666-666666666666';
UPDATE guest_orders SET status='accepted',order_uid='bill-2' WHERE id='66666666-6666-6666-6666-666666666666';
SELECT refused($q$UPDATE guest_orders SET status='new',order_uid=null WHERE id='66666666-6666-6666-6666-666666666666'$q$);
UPDATE guest_orders SET status='ready' WHERE id='66666666-6666-6666-6666-666666666666';
SELECT refused($q$UPDATE guest_orders SET status='accepted' WHERE id='66666666-6666-6666-6666-666666666666'$q$);
UPDATE guest_orders SET status='cancelled' WHERE id='66666666-6666-6666-6666-666666666666';
SELECT refused($q$UPDATE guest_orders SET status='new' WHERE id='66666666-6666-6666-6666-666666666666'$q$);
INSERT INTO guest_orders VALUES ('77777777-7777-7777-7777-777777777777','rejected',null);
SELECT refused($q$UPDATE guest_orders SET status='new' WHERE id='77777777-7777-7777-7777-777777777777'$q$);
-- A removed or demoted issuer cannot grant membership; a current manager still can.
INSERT INTO auth.users VALUES (:GUEST,'invitee@x.pos',now());
INSERT INTO restaurant_invites VALUES (gen_random_uuid(),:R,:MANAGER,'invitee@x.pos','cashier');
DELETE FROM restaurant_members WHERE user_id=:MANAGER;
SELECT set_config('test.user',:GUEST,false);
SELECT accept_restaurant_invites();
SELECT expect(NOT EXISTS(SELECT 1 FROM restaurant_members WHERE user_id='55555555-5555-5555-5555-555555555555'),'removed issuer invitation denied');
INSERT INTO restaurant_members VALUES (:R,:MANAGER,'cashier','Demoted','manager@x.pos');
SELECT accept_restaurant_invites();
SELECT expect(NOT EXISTS(SELECT 1 FROM restaurant_members WHERE user_id='55555555-5555-5555-5555-555555555555'),'demoted issuer invitation denied');
UPDATE restaurant_members SET role='manager' WHERE user_id=:MANAGER;
INSERT INTO staff_logins VALUES (:R,:MANAGER,false);
SELECT accept_restaurant_invites();
SELECT expect(NOT EXISTS(SELECT 1 FROM restaurant_members WHERE user_id='55555555-5555-5555-5555-555555555555'),'disabled issuer invitation denied');
UPDATE staff_logins SET active=true;
SELECT accept_restaurant_invites();
SELECT expect(EXISTS(SELECT 1 FROM restaurant_members WHERE user_id='55555555-5555-5555-5555-555555555555'),'current manager invitation accepted');
SELECT expect((SELECT count(*) FROM restaurant_invites)=0,'accepted invitation consumed');
SELECT accept_restaurant_invites();
SELECT expect((SELECT count(*) FROM restaurant_members WHERE user_id='55555555-5555-5555-5555-555555555555')=1,'accept is idempotent');
