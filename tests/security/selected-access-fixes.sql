\set ON_ERROR_STOP on
-- Disposable fixture only. No production connection or business data.
CREATE SCHEMA auth;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE TABLE public.accounts(id uuid PRIMARY KEY, owner_id uuid, status text, name text DEFAULT '', billing_email text DEFAULT '', billing_phone text DEFAULT '', billing_gstin text DEFAULT '');
CREATE TABLE public.restaurants(id uuid PRIMARY KEY, account_id uuid);
CREATE TABLE public.restaurant_members(restaurant_id uuid, user_id uuid, role restaurant_role);
CREATE TABLE public.terminals(restaurant_id uuid, device_id text, user_id uuid, status text, PRIMARY KEY(restaurant_id,device_id));
CREATE TABLE public.counter_print_routes(restaurant_id uuid, device_id text, PRIMARY KEY(restaurant_id,device_id));
CREATE TABLE public.restaurant_number_sequences(restaurant_id uuid, series text, last_sequence bigint, updated_at timestamptz DEFAULT now(), PRIMARY KEY(restaurant_id,series));
CREATE TABLE public.restaurant_number_allocations(restaurant_id uuid, series text, request_id uuid, sequence_number bigint, PRIMARY KEY(restaurant_id,series,request_id));
CREATE TABLE public.settle_approvals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid, user_id uuid, purpose text, bill_key text, created_at timestamptz DEFAULT now());
CREATE TABLE public.account_events(account_id uuid, kind text, detail jsonb DEFAULT '{}', by_user uuid);
CREATE TABLE public.restaurant_records(restaurant_id uuid, kind text, record_id text, payload jsonb, deleted boolean DEFAULT false, PRIMARY KEY(restaurant_id,kind,record_id));
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(rs)) $$;
CREATE FUNCTION public.is_member(r uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u) $$;
CREATE FUNCTION public.account_is_live(a uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT status='active' FROM accounts WHERE id=a $$;
CREATE FUNCTION public.admin_code_step(r uuid,c text) RETURNS bigint LANGUAGE sql AS $$ SELECT CASE WHEN c='test-valid-code' THEN 1::bigint END $$;
CREATE FUNCTION public.update_account_billing(_account uuid,_name text,_email text,_phone text,_gstin text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_account_owner(_account) THEN RAISE EXCEPTION 'Only the owner can change billing details' USING ERRCODE='42501'; END IF;
  UPDATE accounts SET name=coalesce(nullif(trim(_name),''),name),billing_email=trim(coalesce(_email,'')),billing_phone=trim(coalesce(_phone,'')),billing_gstin=upper(trim(coalesce(_gstin,''))) WHERE id=_account;
END $$;
-- The real create_outlet has this same guard before any insert. The fixture stops after it.
CREATE FUNCTION public.create_outlet(_account uuid,_name text,_city text DEFAULT '',_copy_from uuid DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE='42501'; END IF;
  IF NOT is_account_owner(_account) THEN RAISE EXCEPTION 'Only the owner can add outlets' USING ERRCODE='42501'; END IF;
  RAISE EXCEPTION 'Guard passed; fixture does not create outlets';
END $$;

\ir ../../docs/migrations/2026-12-17-selected-access-fixes.sql

CREATE FUNCTION public.expect_denied(statement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE denied boolean := false;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Expected permission refusal: %', statement; END IF;
END $$;

GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
GRANT SELECT ON public.account_events TO authenticated;
ALTER TABLE public.account_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY owners_read_account_events ON public.account_events FOR SELECT TO authenticated USING (public.is_account_owner(account_id) OR public.is_platform_admin());

INSERT INTO accounts VALUES ('11111111-1111-1111-1111-111111111111','66666666-6666-6666-6666-666666666666','active','Original');
INSERT INTO restaurants VALUES ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111');
INSERT INTO restaurant_members VALUES
('22222222-2222-2222-2222-222222222222','66666666-6666-6666-6666-666666666666','owner'),
('22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','cashier'),
('22222222-2222-2222-2222-222222222222','44444444-4444-4444-4444-444444444444','cashier');
INSERT INTO terminals VALUES
('22222222-2222-2222-2222-222222222222','counter-one','33333333-3333-3333-3333-333333333333','active'),
('22222222-2222-2222-2222-222222222222','counter-two','44444444-4444-4444-4444-444444444444','active'),
('22222222-2222-2222-2222-222222222222','waiting-counter','33333333-3333-3333-3333-333333333333','pending');
INSERT INTO counter_print_routes VALUES
('22222222-2222-2222-2222-222222222222','counter-one'),
('22222222-2222-2222-2222-222222222222','counter-two'),
('22222222-2222-2222-2222-222222222222','waiting-counter');
INSERT INTO account_events VALUES ('11111111-1111-1111-1111-111111111111','payment_recorded','{"amount":100}','66666666-6666-6666-6666-666666666666');
INSERT INTO restaurant_records VALUES
('22222222-2222-2222-2222-222222222222','order','bill','{"uid":"bill","status":"settled","settledAt":1000,"createdAt":1000}',false),
('22222222-2222-2222-2222-222222222222','kot','kot','{"uid":"kot","orderUid":"bill","createdAt":1000}',false),
('22222222-2222-2222-2222-222222222222','stock_entry','purchase','{"at":1000,"type":"purchase"}',false),
('22222222-2222-2222-2222-222222222222','menu','tea','{"id":"tea","name":"Tea"}',false),
('22222222-2222-2222-2222-222222222222','material','leaf','{"id":"leaf","name":"Tea leaf"}',false);

SET ROLE authenticated;
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
SELECT public.expect_denied($q$SELECT public.claim_offline_number('22222222-2222-2222-2222-222222222222','POS','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',1,'waiting-counter')$q$);
DO $$ BEGIN
  IF public.claim_offline_number('22222222-2222-2222-2222-222222222222','POS','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',1,'counter-one') <> 'POS/0001' THEN RAISE EXCEPTION 'Own active counter refused'; END IF;
END $$;
SELECT set_config('test.user','44444444-4444-4444-4444-444444444444',false);
SELECT public.expect_denied($q$SELECT public.claim_offline_number('22222222-2222-2222-2222-222222222222','POS','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',2,'counter-one')$q$);
DO $$ BEGIN
  IF public.claim_offline_number('22222222-2222-2222-2222-222222222222','POS','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',2,'counter-two') <> 'POS/0002' THEN RAISE EXCEPTION 'Second own counter refused'; END IF;
END $$;

SELECT set_config('test.user','66666666-6666-6666-6666-666666666666',false);
DO $$ BEGIN
  IF NOT public.is_account_owner('11111111-1111-1111-1111-111111111111') THEN RAISE EXCEPTION 'Current owner lost access'; END IF;
  IF (SELECT count(*) FROM public.account_events) <> 1 THEN RAISE EXCEPTION 'Current owner cannot read account history'; END IF;
  PERFORM public.update_account_billing('11111111-1111-1111-1111-111111111111','Current','a@example.test','','');
END $$;
RESET ROLE;
DELETE FROM public.restaurant_members WHERE user_id='66666666-6666-6666-6666-666666666666';
SET ROLE authenticated;
DO $$ BEGIN
  IF public.is_account_owner('11111111-1111-1111-1111-111111111111') THEN RAISE EXCEPTION 'Removed owner still owns account'; END IF;
  IF (SELECT count(*) FROM public.account_events) <> 0 THEN RAISE EXCEPTION 'Removed owner still reads account history'; END IF;
END $$;
SELECT public.expect_denied($q$SELECT public.update_account_billing('11111111-1111-1111-1111-111111111111','Taken','x@example.test','','')$q$);
SELECT public.expect_denied($q$SELECT public.create_outlet('11111111-1111-1111-1111-111111111111','Taken','')$q$);

SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
DO $$ DECLARE approval uuid; answer jsonb; BEGIN
  approval:=public.approve_admin_action('22222222-2222-2222-2222-222222222222','test-valid-code','dashboard');
  PERFORM set_config('test.dashboard_approval',approval::text,false);
  answer:=public.approved_staff_records(approval,0,10000);
  IF jsonb_array_length(answer->'orders')<>1 OR jsonb_array_length(answer->'kots')<>1 OR jsonb_array_length(answer->'stock')<>1 THEN RAISE EXCEPTION 'Approved dashboard records missing'; END IF;
  IF jsonb_array_length(answer->'menu')<>0 OR jsonb_array_length(answer->'materials')<>0 THEN RAISE EXCEPTION 'Dashboard exposed costing records'; END IF;
END $$;
SELECT set_config('test.user','44444444-4444-4444-4444-444444444444',false);
SELECT public.expect_denied($q$SELECT public.approved_staff_records(current_setting('test.dashboard_approval')::uuid,0,10000)$q$);
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
DO $$ DECLARE approval uuid; answer jsonb; BEGIN
  approval:=public.approve_admin_action('22222222-2222-2222-2222-222222222222','test-valid-code','costing');
  answer:=public.approved_staff_records(approval,0,10000);
  IF jsonb_array_length(answer->'menu')<>1 OR jsonb_array_length(answer->'materials')<>1 THEN RAISE EXCEPTION 'Approved costing records missing'; END IF;
  approval:=public.approve_admin_action('22222222-2222-2222-2222-222222222222','test-valid-code','discount');
  PERFORM public.expect_denied(format('SELECT public.approved_staff_records(%L,0,10000)',approval));
END $$;
RESET ROLE;
UPDATE public.settle_approvals SET created_at=now()-interval '15 minutes' WHERE purpose='dashboard';
SET ROLE authenticated;
SELECT public.expect_denied($q$SELECT public.approved_staff_records(current_setting('test.dashboard_approval')::uuid,0,10000)$q$);
RESET ROLE;
SELECT 'All six selected access fixes passed isolated database tests' AS result;
