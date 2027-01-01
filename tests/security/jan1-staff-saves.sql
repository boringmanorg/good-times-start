-- Staff saves with all of the 1 Jan privacy rules on. Same scaffold as jan1-costing-privacy.sql.
\set ON_ERROR_STOP on
\ir jan1-costing-privacy.sql
CREATE FUNCTION is_member(r uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT r IN (SELECT readable_restaurant_ids()) $$;
CREATE FUNCTION is_restaurant_member(r uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT r IN (SELECT readable_restaurant_ids()) $$;
ALTER TABLE restaurant_records ADD PRIMARY KEY (restaurant_id,kind,record_id), ADD updated_by uuid;
CREATE TABLE kot_submission_tickets(restaurant_id uuid,submission_id text,station text,ticket_kind text,record_id text);
CREATE TABLE bill_payments(restaurant_id uuid,order_uid text,payment_key text,mode text,amount numeric,settled_at timestamptz,recorded_by uuid,UNIQUE(restaurant_id,order_uid,payment_key));
CREATE POLICY w ON restaurant_records FOR INSERT TO authenticated WITH CHECK (is_member(restaurant_id, auth.uid()) AND (kind <> ALL (ARRAY['settings','menu','material','supplier']) OR is_restaurant_admin_of(restaurant_id) OR (kind='material' AND has_restaurant_role(restaurant_id,auth.uid(),ARRAY['cashier']::restaurant_role[]))));
CREATE POLICY u ON restaurant_records FOR UPDATE TO authenticated USING (is_member(restaurant_id, auth.uid())) WITH CHECK (is_member(restaurant_id, auth.uid()) AND (kind <> ALL (ARRAY['settings','menu','material','supplier']) OR is_restaurant_admin_of(restaurant_id)));
GRANT ALL ON restaurant_records, kot_submission_tickets, bill_payments TO authenticated;
CREATE FUNCTION bump() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.version:=CASE WHEN TG_OP='INSERT' THEN 1 ELSE OLD.version+1 END; NEW.updated_at:=clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER b BEFORE INSERT OR UPDATE ON restaurant_records FOR EACH ROW EXECUTE FUNCTION bump();
\ir ../../supabase/migrations/20270101121000_deleted_record_privacy.sql
\ir ../../supabase/migrations/20270101230000_staff_add_purchase_item.sql

CREATE FUNCTION push(who text, units text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN
  PERFORM set_config('test.user', who, false);
  RETURN (SELECT string_agg(x->>'status', ',') FROM jsonb_array_elements(push_restaurant_records('11111111-1111-1111-1111-111111111111', units::jsonb)) x);
END $$;
SELECT set_config('xtsy.device', 'test-device-1', false);
UPDATE restaurant_records SET payload = jsonb_set(payload, '{rolePolicy,cashier,actions,dishCosting}', '"off"') WHERE kind='settings';
SET ROLE authenticated;
\set item '{"rows":[{"kind":"material","record_id":"m9","payload":{"id":"m9","name":"Salt","unit":"kg","costPerUnit":20}},{"kind":"stock_entry","record_id":"s1","payload":{"id":"s1"}}]}'
SELECT expect(push('33333333-3333-3333-3333-333333333333', '[' || :'item' || ']') = 'applied,applied', 'bill desk saves a purchase with a new item');
SELECT expect(push('33333333-3333-3333-3333-333333333333', '[' || :'item' || ']') = 'applied,applied', 'sending it again is harmless');
SELECT expect((SELECT count(*) FROM restaurant_records WHERE kind='material') = 0, 'and still cannot read costs');
SELECT expect(push('33333333-3333-3333-3333-333333333333', '[{"rows":[{"kind":"material","record_id":"m1","payload":{"id":"m1","name":"Paneer","unit":"kg","costPerUnit":1}}]}]') = 'applied', 'an item that exists is accepted without a change');
SELECT expect(push('33333333-3333-3333-3333-333333333333', '[{"rows":[{"kind":"menu","record_id":"d1","payload":{"id":"d1","price":1}}]}]') = 'error', 'bill desk cannot change a dish');
SELECT rejected($q$SELECT push('44444444-4444-4444-4444-444444444444', '[]')$q$);
SELECT set_config('test.user', '44444444-4444-4444-4444-444444444444', false);
SELECT rejected($q$SELECT add_staff_purchase_item('11111111-1111-1111-1111-111111111111', 'x', '{}')$q$);
SELECT expect(push('22222222-2222-2222-2222-222222222222', '[{"rows":[{"kind":"material","record_id":"m9","payload":{},"deleted":true}]}]') = 'applied', 'an admin deletes an item');
SELECT set_config('test.user', '33333333-3333-3333-3333-333333333333', false);
SELECT expect((SELECT count(*) FROM deleted_record_notices('11111111-1111-1111-1111-111111111111') WHERE record_id='m9') = 1, 'staff devices are told it is gone');
RESET ROLE;
SELECT expect((SELECT payload->>'costPerUnit' FROM restaurant_records WHERE kind='material' AND record_id='m1') = '300', 'the real standard cost is untouched');
SELECT 'ALL STAFF SAVE CHECKS PASSED';
