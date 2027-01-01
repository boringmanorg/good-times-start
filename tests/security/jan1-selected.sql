\set ON_ERROR_STOP on
CREATE SCHEMA auth;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE TABLE restaurant_invites(id uuid DEFAULT gen_random_uuid(),restaurant_id uuid,invited_by uuid);
ALTER TABLE restaurant_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY permissive_invite ON restaurant_invites FOR ALL TO authenticated USING(true) WITH CHECK(true);
CREATE TABLE marketing_campaigns(id uuid PRIMARY KEY,restaurant_id uuid,sent bigint DEFAULT 0,failed bigint DEFAULT 0);
CREATE TABLE marketing_sends(campaign_id uuid,restaurant_id uuid,phone text,status text);
CREATE TABLE restaurants(id uuid PRIMARY KEY,account_id uuid);
CREATE TABLE gift_cards(id uuid PRIMARY KEY,account_id uuid,code text,status text,balance numeric,expires_on date);
CREATE TABLE gift_card_events(card_id uuid,account_id uuid,restaurant_id uuid,kind text,amount numeric,bill_no text,by_user uuid);
CREATE FUNCTION is_member(r uuid,u uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT r='11111111-1111-1111-1111-111111111111'::uuid AND u='22222222-2222-2222-2222-222222222222'::uuid $$;
CREATE FUNCTION account_is_live(a uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION account_feature(a uuid,f text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
\ir ../../docs/migrations/2027-01-01-selected-security-fixes.sql
CREATE TRIGGER marketing_sends_count AFTER INSERT OR UPDATE OR DELETE ON marketing_sends FOR EACH ROW EXECUTE FUNCTION count_campaign_sends();
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT INSERT,SELECT ON restaurant_invites TO authenticated;
CREATE FUNCTION expect(ok boolean,what text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %',what; END IF; END $$;
CREATE FUNCTION rejected(q text) RETURNS void LANGUAGE plpgsql AS $$ DECLARE blocked boolean:=false; BEGIN BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN blocked:=true; END; IF NOT blocked THEN RAISE EXCEPTION 'Expected refusal: %',q; END IF; END $$;
SELECT set_config('test.user','22222222-2222-2222-2222-222222222222',false);
SET ROLE authenticated;
SELECT rejected($q$INSERT INTO restaurant_invites(restaurant_id,invited_by) VALUES ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333')$q$);
INSERT INTO restaurant_invites(restaurant_id,invited_by) VALUES ('11111111-1111-1111-1111-111111111111',auth.uid());
SELECT expect((SELECT count(*) FROM restaurant_invites)=1,'real issuer retained, forged issuer refused');
RESET ROLE;
INSERT INTO marketing_campaigns(id,restaurant_id) VALUES ('44444444-4444-4444-4444-444444444444','11111111-1111-1111-1111-111111111111'),('55555555-5555-5555-5555-555555555555','66666666-6666-6666-6666-666666666666'),('77777777-7777-7777-7777-777777777777','11111111-1111-1111-1111-111111111111');
SELECT rejected($q$INSERT INTO marketing_sends VALUES ('55555555-5555-5555-5555-555555555555','11111111-1111-1111-1111-111111111111','1','sent')$q$);
INSERT INTO marketing_sends VALUES ('44444444-4444-4444-4444-444444444444','11111111-1111-1111-1111-111111111111','1','sent');
SELECT expect((SELECT sent FROM marketing_campaigns WHERE id='44444444-4444-4444-4444-444444444444')=1,'same outlet send counted');
SELECT rejected($q$UPDATE marketing_sends SET campaign_id='55555555-5555-5555-5555-555555555555'$q$);
SELECT expect((SELECT sent FROM marketing_campaigns WHERE id='55555555-5555-5555-5555-555555555555')=0,'other outlet unchanged');
UPDATE marketing_sends SET campaign_id='77777777-7777-7777-7777-777777777777',status='failed';
SELECT expect((SELECT sent FROM marketing_campaigns WHERE id='44444444-4444-4444-4444-444444444444')=0,'old campaign recomputed');
SELECT expect((SELECT failed FROM marketing_campaigns WHERE id='77777777-7777-7777-7777-777777777777')=1,'new campaign recomputed');
DELETE FROM marketing_sends;
SELECT expect((SELECT failed FROM marketing_campaigns WHERE id='77777777-7777-7777-7777-777777777777')=0,'deletion recomputed');
INSERT INTO restaurants VALUES ('11111111-1111-1111-1111-111111111111','88888888-8888-8888-8888-888888888888');
INSERT INTO gift_cards VALUES ('99999999-9999-9999-9999-999999999999','88888888-8888-8888-8888-888888888888','GC1','active',100,NULL);
SELECT redeem_gift_card('11111111-1111-1111-1111-111111111111',' gc1 ',40,' POS/0001 ');
SELECT redeem_gift_card('11111111-1111-1111-1111-111111111111','GC1',40,'POS/0001');
SELECT expect((SELECT balance FROM gift_cards)=60,'retry debits once');
SELECT expect((SELECT count(*) FROM gift_card_events)=1,'retry creates one event');
SELECT rejected($q$SELECT redeem_gift_card('11111111-1111-1111-1111-111111111111','GC1',45,'POS/0001')$q$);
SELECT rejected($q$SELECT redeem_gift_card('11111111-1111-1111-1111-111111111111','GC1',40,NULL)$q$);
SELECT redeem_gift_card('11111111-1111-1111-1111-111111111111','GC1',60,'POS/0002');
SELECT redeem_gift_card('11111111-1111-1111-1111-111111111111','GC1',60,'POS/0002');
SELECT expect((SELECT balance FROM gift_cards)=0,'emptied card retry remains safe');
SELECT expect((SELECT count(*) FROM gift_card_events)=2,'distinct spend creates one new event');
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
SELECT rejected($q$SELECT redeem_gift_card('11111111-1111-1111-1111-111111111111','GC1',40,'POS/0001')$q$);
SELECT 'ALL SELECTED JANUARY SECURITY CHECKS PASSED';
-- Removed payloads stay hidden, but non-admin sync still gets deletion identities.
CREATE TYPE restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE TABLE restaurant_records(restaurant_id uuid,kind text,record_id text,deleted boolean,payload jsonb,updated_at timestamptz DEFAULT now(),version bigint DEFAULT 1);
CREATE FUNCTION has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='22222222-2222-2222-2222-222222222222'::uuid $$;
CREATE FUNCTION readable_restaurant_ids() RETURNS SETOF uuid LANGUAGE sql STABLE AS $$ SELECT '11111111-1111-1111-1111-111111111111'::uuid WHERE auth.uid() IN ('22222222-2222-2222-2222-222222222222'::uuid,'33333333-3333-3333-3333-333333333333'::uuid) $$;
ALTER TABLE restaurant_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY test_member_read ON restaurant_records FOR SELECT TO authenticated USING (restaurant_id IN (SELECT readable_restaurant_ids()));
GRANT SELECT ON restaurant_records TO authenticated;
\ir ../../docs/migrations/2027-01-01-deleted-record-privacy.sql
INSERT INTO restaurant_records(restaurant_id,kind,record_id,deleted,payload) VALUES
('11111111-1111-1111-1111-111111111111','menu','gone',true,'{"name":"Secret deleted dish","recipe":[1]}'),
('11111111-1111-1111-1111-111111111111','table','old-table',true,'{"label":"Removed table"}'),
('11111111-1111-1111-1111-111111111111','menu','live',false,'{"name":"Live dish"}'),
('11111111-1111-1111-1111-111111111111','ledger','payment',true,'{"amount":100}'),
('11111111-1111-1111-1111-111111111111','customer','9000000000',true,'{"name":"Removed guest"}');
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
SET ROLE authenticated;
SELECT expect((SELECT count(*) FROM restaurant_records)=1,'staff cannot select any removed payload');
SELECT expect((SELECT count(*) FROM deleted_record_notices('11111111-1111-1111-1111-111111111111'))=2,'staff notices exclude accounts and guests');
SELECT expect((SELECT count(*) FROM deleted_record_notices('11111111-1111-1111-1111-111111111111',now()+interval '1 day'))=0,'incremental deletion notices');
SELECT expect((SELECT count(*) FROM deleted_record_notices('11111111-1111-1111-1111-111111111111',NULL,1))=1,'notice pagination');
SELECT rejected($q$SELECT * FROM deleted_record_notices('66666666-6666-6666-6666-666666666666')$q$);
RESET ROLE;
SELECT set_config('test.user','22222222-2222-2222-2222-222222222222',false);
SET ROLE authenticated;
SELECT expect((SELECT count(*) FROM restaurant_records)=5,'admin keeps recovery access');
RESET ROLE;
SELECT 'ALL REMOVED RECORD PRIVACY CHECKS PASSED';
