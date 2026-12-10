\set ON_ERROR_STOP on
-- Disposable database only. Pass guard_file pointing to the exact
-- guard_customer_points_adjustment definition extracted from the saved baseline.
CREATE SCHEMA auth;
CREATE TYPE public.restaurant_role AS ENUM ('owner','manager','cashier','captain','kitchen');
CREATE TABLE restaurant_members(restaurant_id uuid, user_id uuid, role restaurant_role);
CREATE TABLE restaurant_records(restaurant_id uuid, kind text, record_id text PRIMARY KEY, payload jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('test.user',true),'')::uuid
$$;
CREATE FUNCTION has_restaurant_role(r uuid,u uuid,rs restaurant_role[]) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM restaurant_members WHERE restaurant_id=r AND user_id=u AND role=ANY(rs))
$$;
\i :guard_file
CREATE TRIGGER guard_customer_points_adjustment BEFORE INSERT OR UPDATE ON restaurant_records
FOR EACH ROW EXECUTE FUNCTION guard_customer_points_adjustment();
INSERT INTO restaurant_members VALUES
('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','manager'),
('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','owner');
SELECT set_config('test.user','22222222-2222-2222-2222-222222222222',false);
INSERT INTO restaurant_records VALUES
('11111111-1111-1111-1111-111111111111','customer','new','{"pointsAdjustment":1000}');
DO $$ BEGIN
  IF (SELECT payload ? 'pointsAdjustment' FROM restaurant_records WHERE record_id='new') THEN
    RAISE EXCEPTION 'Manager minted credit on insert';
  END IF;
END $$;
SELECT set_config('test.user','33333333-3333-3333-3333-333333333333',false);
UPDATE restaurant_records SET payload='{"pointsAdjustment":25}' WHERE record_id='new';
SELECT set_config('test.user','22222222-2222-2222-2222-222222222222',false);
UPDATE restaurant_records SET payload='{"pointsAdjustment":1000}' WHERE record_id='new';
DO $$ BEGIN
  IF (SELECT payload->>'pointsAdjustment' FROM restaurant_records WHERE record_id='new') IS DISTINCT FROM '25' THEN
    RAISE EXCEPTION 'Manager changed existing credit';
  END IF;
END $$;
UPDATE restaurant_records SET payload='{}' WHERE record_id='new';
DO $$ BEGIN
  IF (SELECT payload->>'pointsAdjustment' FROM restaurant_records WHERE record_id='new') IS DISTINCT FROM '25' THEN
    RAISE EXCEPTION 'Manager removed existing credit';
  END IF;
END $$;
SELECT 'Manager credit insert, update and removal blocked; owner adjustment preserved' AS result;