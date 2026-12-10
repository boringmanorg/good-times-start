-- Throwaway PostgreSQL only. Stand-ins for the parts of the cloud the rule relies on.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('test.super', true) = 'yes' $$;
CREATE FUNCTION public.account_of(_r uuid) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT _r $$;
CREATE FUNCTION public.account_feature(_a uuid, _f text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('test.recipes', true) = 'on' $$;
CREATE FUNCTION public.log_qr_scan(_slug text, _source text DEFAULT '') RETURNS void LANGUAGE sql AS $$ SELECT $$;
GRANT EXECUTE ON FUNCTION public.log_qr_scan(text, text) TO anon, authenticated;
CREATE TABLE public.restaurant_records (restaurant_id uuid, kind text, record_id text, payload jsonb, PRIMARY KEY (restaurant_id, kind, record_id));
\i supabase/migrations/20261210110000_recipe_plan_guard_and_scan_counting.sql

CREATE FUNCTION pg_temp.refused(_sql text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE _sql; RETURN false; EXCEPTION WHEN insufficient_privilege THEN RETURN true; END $$;
CREATE FUNCTION pg_temp.ok(_what text, _pass boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF NOT coalesce(_pass, false) THEN RAISE EXCEPTION 'FAILED: %', _what; END IF; RAISE NOTICE 'ok: %', _what; END $$;

\set r '''00000000-0000-0000-0000-000000000001'''
\set rec '[{"materialId":"paneer","qty":0.15}]'
SELECT set_config('test.uid', '00000000-0000-0000-0000-0000000000aa', false);

-- Plan with recipe costing: everything saves.
SELECT set_config('test.recipes', 'on', false);
INSERT INTO restaurant_records VALUES (:r, 'menu', 'd1', '{"name":"Tikka","recipe":[{"materialId":"paneer","qty":0.15}],"variants":[{"id":"v1","recipe":[{"materialId":"oil","qty":1}]}]}');
INSERT INTO restaurant_records VALUES (:r, 'menu', 'd2', '{"name":"Roti","recipe":[]}');

-- Plan without it.
SELECT set_config('test.recipes', 'off', false);
SELECT pg_temp.ok('price change on a dish that keeps its recipe', NOT pg_temp.refused($$UPDATE restaurant_records SET payload = payload || '{"price":250}' WHERE record_id = 'd1'$$));
SELECT pg_temp.ok('removing a portion with a recipe', NOT pg_temp.refused($$UPDATE restaurant_records SET payload = payload - 'variants' WHERE record_id = 'd1'$$));
SELECT pg_temp.ok('removing the recipe', NOT pg_temp.refused($$UPDATE restaurant_records SET payload = payload - 'recipe' WHERE record_id = 'd1'$$));
SELECT pg_temp.ok('new dish without a recipe', NOT pg_temp.refused($$INSERT INTO restaurant_records VALUES ('00000000-0000-0000-0000-000000000001', 'menu', 'd3', '{"name":"Tea","recipe":[],"variants":[{"id":"a"}],"addons":null}')$$));
SELECT pg_temp.ok('new dish with a recipe refused', pg_temp.refused($$INSERT INTO restaurant_records VALUES ('00000000-0000-0000-0000-000000000001', 'menu', 'd4', '{"name":"Dal","recipe":[{"materialId":"dal","qty":1}]}')$$));
SELECT pg_temp.ok('adding a recipe refused', pg_temp.refused($$UPDATE restaurant_records SET payload = payload || '{"recipe":[{"materialId":"atta","qty":1}]}' WHERE record_id = 'd2'$$));
SELECT pg_temp.ok('adding a portion recipe refused', pg_temp.refused($$UPDATE restaurant_records SET payload = payload || '{"variants":[{"id":"x","recipe":[{"materialId":"atta","qty":2}]}]}' WHERE record_id = 'd2'$$));
SELECT pg_temp.ok('adding an add-on recipe refused', pg_temp.refused($$UPDATE restaurant_records SET payload = payload || '{"addons":[{"id":"x","recipe":[{"materialId":"atta","qty":2}]}]}' WHERE record_id = 'd2'$$));
SELECT pg_temp.ok('other records untouched', NOT pg_temp.refused($$INSERT INTO restaurant_records VALUES ('00000000-0000-0000-0000-000000000001', 'material', 'm1', '{"recipe":[{"materialId":"x","qty":1}]}')$$));
-- The server and the console are not held back.
SELECT set_config('test.uid', '', false);
SELECT pg_temp.ok('server may write', NOT pg_temp.refused($$UPDATE restaurant_records SET payload = payload || '{"recipe":[{"materialId":"atta","qty":1}]}' WHERE record_id = 'd2'$$));
SELECT set_config('test.uid', '00000000-0000-0000-0000-0000000000aa', false);
SELECT set_config('test.super', 'yes', false);
SELECT pg_temp.ok('console may write', NOT pg_temp.refused($$UPDATE restaurant_records SET payload = payload || '{"recipe":[{"materialId":"atta","qty":3}]}' WHERE record_id = 'd2'$$));

SELECT pg_temp.ok('visitors cannot count scans', NOT has_function_privilege('anon', 'public.log_qr_scan(text,text)', 'EXECUTE'));
SELECT pg_temp.ok('staff cannot count scans', NOT has_function_privilege('authenticated', 'public.log_qr_scan(text,text)', 'EXECUTE'));
