\set ON_ERROR_STOP on
CREATE SCHEMA auth;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE TABLE public.plans(id text PRIMARY KEY,max_staff integer);
CREATE TABLE public.accounts(id uuid PRIMARY KEY,plan_id text,status text);
CREATE TABLE public.restaurants(id uuid PRIMARY KEY,account_id uuid);
CREATE TABLE public.restaurant_members(restaurant_id uuid,user_id uuid,role restaurant_role,display_name text,email text,PRIMARY KEY(restaurant_id,user_id));
CREATE TABLE public.restaurant_invites(restaurant_id uuid);
CREATE TABLE public.staff_logins(login text PRIMARY KEY,restaurant_id uuid,user_id uuid,active boolean,role restaurant_role,display_name text,email text,updated_at timestamptz);
CREATE TABLE public.guest_orders(id integer PRIMARY KEY,restaurant_id uuid,status text);
CREATE TABLE public.settle_approvals(id uuid DEFAULT gen_random_uuid(),restaurant_id uuid,user_id uuid,purpose text,bill_key text,created_at timestamptz DEFAULT now());
CREATE TABLE public.restaurant_records(restaurant_id uuid,kind text,payload jsonb,deleted boolean DEFAULT false);
CREATE FUNCTION public.account_of(r uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT account_id FROM restaurants WHERE id=r $$;
CREATE FUNCTION public.account_is_live(a uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT status='active' FROM accounts WHERE id=a $$;
CREATE FUNCTION public.has_restaurant_role(r uuid,u uuid,roles restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(roles)) $$;
CREATE FUNCTION public.admin_code_step(r uuid,c text) RETURNS bigint LANGUAGE sql AS $$ SELECT CASE WHEN c='valid' THEN 1::bigint END $$;
CREATE FUNCTION public.apply_staff_login() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
IF NEW.active THEN INSERT INTO restaurant_members VALUES(NEW.restaurant_id,NEW.user_id,NEW.role,NEW.display_name,NEW.email) ON CONFLICT(restaurant_id,user_id) DO UPDATE SET role=EXCLUDED.role;
ELSE DELETE FROM restaurant_members WHERE restaurant_id=NEW.restaurant_id AND user_id=NEW.user_id; END IF; RETURN NEW; END $$;
CREATE TRIGGER staff_logins_apply BEFORE INSERT OR UPDATE ON staff_logins FOR EACH ROW EXECUTE FUNCTION apply_staff_login();
ALTER TABLE guest_orders ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,UPDATE ON guest_orders TO authenticated;
CREATE POLICY fixture_read ON guest_orders FOR SELECT TO authenticated USING(true);
CREATE POLICY fixture_update ON guest_orders FOR UPDATE TO authenticated USING(true) WITH CHECK(true);
\ir ../../docs/migrations/2026-12-20-selected-security-fixes.sql
INSERT INTO plans VALUES ('basic',1);
INSERT INTO accounts VALUES('11111111-1111-1111-1111-111111111111','basic','active');
INSERT INTO restaurants VALUES('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111');
INSERT INTO staff_logins VALUES('owner','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333',true,'owner','Owner','owner',now());
INSERT INTO staff_logins VALUES('inactive','22222222-2222-2222-2222-222222222222','44444444-4444-4444-4444-444444444444',false,'cashier','Cashier','cashier',now());
DO $$ BEGIN
BEGIN UPDATE staff_logins SET active=true WHERE login='inactive'; RAISE EXCEPTION 'Activation bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
IF EXISTS(SELECT 1 FROM restaurant_members WHERE user_id='44444444-4444-4444-4444-444444444444') THEN RAISE EXCEPTION 'Membership leaked'; END IF;
UPDATE staff_logins SET display_name='Renamed' WHERE login='owner';
END $$;
UPDATE plans SET max_staff=2;
UPDATE staff_logins SET active=true WHERE login='inactive';
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM restaurant_members WHERE user_id='44444444-4444-4444-4444-444444444444') THEN RAISE EXCEPTION 'Activation under limit failed'; END IF; END $$;
INSERT INTO guest_orders VALUES(1,'22222222-2222-2222-2222-222222222222','new');
SET ROLE authenticated;
UPDATE guest_orders SET status='accepted' WHERE id=1;
RESET ROLE;
UPDATE accounts SET status='expired';
SET ROLE authenticated;
UPDATE guest_orders SET status='ready' WHERE id=1;
RESET ROLE;
DO $$ BEGIN IF (SELECT status FROM guest_orders WHERE id=1)<>'accepted' THEN RAISE EXCEPTION 'Expired guest processing bypass'; END IF; END $$;
SELECT set_config('test.user','44444444-4444-4444-4444-444444444444',false);
SELECT approve_admin_action('22222222-2222-2222-2222-222222222222','valid','reports') AS approval \gset
SELECT approved_staff_records(:'approval',1000,2000);
UPDATE settle_approvals SET created_at=now()-interval '14 minutes';
DO $$ BEGIN
BEGIN PERFORM approved_staff_records((SELECT id FROM settle_approvals LIMIT 1),1000,2000); RAISE EXCEPTION 'Expired reports approval bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT 'Selected SQL rules passed; no production writes.';
