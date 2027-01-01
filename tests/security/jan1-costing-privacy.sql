\set ON_ERROR_STOP on
CREATE SCHEMA auth;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TYPE restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;

GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;

CREATE TABLE restaurant_records(
  restaurant_id uuid NOT NULL,
  kind text NOT NULL,
  record_id text NOT NULL,
  payload jsonb NOT NULL,
  deleted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  version bigint NOT NULL DEFAULT 1
);
CREATE FUNCTION has_restaurant_role(r uuid, u uuid, rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT r = '11111111-1111-1111-1111-111111111111'::uuid AND (
    (u = '22222222-2222-2222-2222-222222222222'::uuid AND 'owner' = ANY(rs)) OR
    (u = '33333333-3333-3333-3333-333333333333'::uuid AND 'cashier' = ANY(rs))
  )
$$;
CREATE FUNCTION is_restaurant_admin_of(r uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT r = '11111111-1111-1111-1111-111111111111'::uuid AND auth.uid() = '22222222-2222-2222-2222-222222222222'::uuid
$$;
CREATE FUNCTION readable_restaurant_ids() RETURNS SETOF uuid LANGUAGE sql STABLE AS $$
  SELECT '11111111-1111-1111-1111-111111111111'::uuid
  WHERE auth.uid() IN ('22222222-2222-2222-2222-222222222222'::uuid, '33333333-3333-3333-3333-333333333333'::uuid)
$$;
ALTER TABLE restaurant_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY member_read ON restaurant_records FOR SELECT TO authenticated USING (restaurant_id IN (SELECT readable_restaurant_ids()));
GRANT SELECT ON restaurant_records TO authenticated;

\ir ../../docs/migrations/2027-01-01-costing-record-privacy.sql

CREATE FUNCTION expect(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; END; $$;
CREATE FUNCTION rejected(q text) RETURNS void LANGUAGE plpgsql AS $$ DECLARE blocked boolean := false; BEGIN BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN blocked := true; END; IF NOT blocked THEN RAISE EXCEPTION 'Expected refusal: %', q; END IF; END; $$;

INSERT INTO restaurant_records(restaurant_id,kind,record_id,payload) VALUES
('11111111-1111-1111-1111-111111111111','settings','restaurant','{"name":"Test","rolePolicy":{"cashier":{"actions":{"dishCosting":"off"}}}}'),
('11111111-1111-1111-1111-111111111111','menu','d1','{"id":"d1","name":"Dish","price":100,"recipe":[{"materialId":"m1","qty":0.2}],"variants":[{"id":"v1","price":120,"recipe":[{"materialId":"m1","qty":0.3}]}],"addons":[{"id":"a1","price":20,"recipe":[{"materialId":"m2","qty":1}]}]}'),
('11111111-1111-1111-1111-111111111111','material','m1','{"id":"m1","name":"Paneer","unit":"kg","costPerUnit":300}');

SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
SET ROLE authenticated;
SELECT expect((SELECT count(*) FROM restaurant_records) = 1, 'staff direct reads expose only non-costing records');
SELECT expect((SELECT count(*) FROM staff_operational_records('11111111-1111-1111-1111-111111111111')) = 2, 'staff still receive menu and purchase items');
SELECT expect((SELECT payload->>'price' FROM staff_operational_records('11111111-1111-1111-1111-111111111111') WHERE kind='menu') = '100', 'selling price remains available');
SELECT expect((SELECT payload ? 'recipe' FROM staff_operational_records('11111111-1111-1111-1111-111111111111') WHERE kind='menu') = false, 'dish recipe is removed');
SELECT expect((SELECT payload->'variants'->0 ? 'recipe' FROM staff_operational_records('11111111-1111-1111-1111-111111111111') WHERE kind='menu') = false, 'portion recipe is removed');
SELECT expect((SELECT payload->'addons'->0 ? 'recipe' FROM staff_operational_records('11111111-1111-1111-1111-111111111111') WHERE kind='menu') = false, 'add-on recipe is removed');
SELECT expect((SELECT payload ? 'costPerUnit' FROM staff_operational_records('11111111-1111-1111-1111-111111111111') WHERE kind='material') = false, 'standard ingredient cost is removed');
RESET ROLE;

SELECT set_config('test.user','22222222-2222-2222-2222-222222222222',false);
SET ROLE authenticated;
SELECT expect((SELECT count(*) FROM restaurant_records) = 3, 'admin retains full direct reads');
RESET ROLE;

UPDATE restaurant_records SET payload = jsonb_set(payload, '{rolePolicy,cashier,actions,dishCosting}', '"on"') WHERE kind='settings';
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
SET ROLE authenticated;
SELECT expect((SELECT payload ? 'recipe' FROM staff_operational_records('11111111-1111-1111-1111-111111111111') WHERE kind='menu') = true, 'explicitly enabled cashier costing can read recipes');
SELECT expect((SELECT payload->>'costPerUnit' FROM staff_operational_records('11111111-1111-1111-1111-111111111111') WHERE kind='material') = '300', 'explicitly enabled cashier costing can read standard costs');
SELECT expect((SELECT count(*) FROM restaurant_records) = 1, 'enabled cashier still has no direct full-record read');
RESET ROLE;

SELECT set_config('test.user','44444444-4444-4444-4444-444444444444',false);
SET ROLE authenticated;
SELECT rejected($q$SELECT * FROM staff_operational_records('11111111-1111-1111-1111-111111111111')$q$);
RESET ROLE;
SELECT 'ALL COSTING PRIVACY CHECKS PASSED';
