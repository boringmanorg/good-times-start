-- Dishes marked posOnly are for staff: never sent to the guest page, never accepted in a guest order (owner, 29 Dec 2026).
CREATE OR REPLACE FUNCTION public.place_guest_order(_slug text, _channel text, _table_id text, _name text, _phone text, _note text, _lines jsonb, _payment text DEFAULT 'counter'::text, _pickup_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  rr restaurants; enabled boolean; tlabel text; line jsonb; item jsonb; variant jsonb; addon jsonb; addon_id text;
  qty integer; price numeric; lname text; out_lines jsonb := '[]'::jsonb; subtotal numeric := 0; order_type text;
  digits text := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g'); new_id uuid; new_token uuid; new_code text; min_order numeric;
  addon_names text; addon_ids jsonb;
BEGIN
  SELECT * INTO rr FROM restaurants WHERE slug = lower(trim(_slug));
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  IF _channel NOT IN ('table', 'online') THEN RAISE EXCEPTION 'Unknown order type'; END IF;
  enabled := CASE WHEN _channel = 'table'
    THEN coalesce((rr.ordering ->> 'table')::boolean, false) AND account_feature(rr.account_id, 'qr_ordering')
    ELSE coalesce((rr.ordering ->> 'online')::boolean, false) AND account_feature(rr.account_id, 'online_ordering') END;
  IF NOT enabled OR coalesce((rr.ordering ->> 'paused')::boolean, false) THEN
    RAISE EXCEPTION 'This restaurant is not taking orders here right now. Please ask the staff.';
  END IF;
  IF _payment NOT IN ('counter', 'upi') THEN RAISE EXCEPTION 'Unknown payment option'; END IF;
  IF _channel = 'table' THEN
    SELECT payload ->> 'label' INTO tlabel FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted;
    IF tlabel IS NULL THEN RAISE EXCEPTION 'This table QR code is out of date. Please ask the staff.'; END IF;
    IF EXISTS (SELECT 1 FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted AND trim(coalesce(payload ->> 'section', '')) ~* '^rooms?$')
       AND NOT (coalesce(rr.ordering #> '{rooms,on}', '[]'::jsonb) ? _table_id OR coalesce(rr.ordering #> '{rooms,priority}', '[]'::jsonb) ? _table_id) THEN
      RAISE EXCEPTION 'Room service by QR is off for this room. Please call reception to order.';
    END IF;
    order_type := 'dine-in';
  ELSE
    IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Please enter your name'; END IF;
    IF length(digits) < 10 OR length(digits) > 13 THEN RAISE EXCEPTION 'Please enter a valid mobile number'; END IF;
    order_type := 'takeaway';
  END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) = 0 THEN RAISE EXCEPTION 'Your order is empty'; END IF;
  IF jsonb_array_length(_lines) > 40 THEN RAISE EXCEPTION 'Too many dishes in one order'; END IF;
  -- Waiting (not yet accepted) orders: a busy table may send several in a row from different phones;
  -- a pickup phone stays tightly limited. Accepted orders never count.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND status = 'new'
        AND ((_channel = 'table' AND table_id = _table_id AND created_at > now() - interval '10 minutes')
          OR (_channel = 'online' AND customer_phone = digits AND created_at > now() - interval '3 minutes')))
     >= (CASE WHEN _channel = 'table' THEN 8 ELSE 3 END) THEN
    RAISE EXCEPTION 'You already have orders waiting. The staff will confirm them shortly.';
  END IF;
  -- Whole-restaurant flood guard grows with the floor: 3 orders a minute per table or room (at least 60),
  -- so tables added later raise it automatically.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND created_at > now() - interval '1 minute')
     >= greatest(60, 3 * (SELECT count(*) FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND NOT deleted)) THEN
    RAISE EXCEPTION 'The kitchen is very busy. Please try again in a minute.';
  END IF;
  FOR line IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    qty := CASE WHEN (line ->> 'qty') ~ '^[0-9]{1,3}$' THEN (line ->> 'qty')::integer ELSE 0 END;
    IF qty < 1 OR qty > 30 THEN RAISE EXCEPTION 'Choose between 1 and 30 of each dish'; END IF;
    SELECT payload INTO item FROM restaurant_records
      WHERE restaurant_id = rr.id AND kind = 'menu' AND record_id = line ->> 'itemId' AND NOT deleted;
    IF item IS NULL OR NOT coalesce((item ->> 'available')::boolean, true) OR coalesce((item ->> 'posOnly')::boolean, false) THEN
      RAISE EXCEPTION 'A dish in your order is no longer available. Please refresh the menu.';
    END IF;
    variant := NULL;
    IF jsonb_array_length(coalesce(item -> 'variants', '[]'::jsonb)) > 0 THEN
      SELECT v INTO variant FROM jsonb_array_elements(item -> 'variants') v WHERE v ->> 'id' = line ->> 'variantId';
      IF variant IS NULL THEN RAISE EXCEPTION 'Choose a portion for %', item ->> 'name'; END IF;
      price := (variant ->> 'price')::numeric;
    ELSE
      price := coalesce((item #>> ARRAY['prices', order_type])::numeric, (item ->> 'price')::numeric);
    END IF;
    addon_names := '';
    addon_ids := '[]'::jsonb;
    FOR addon_id IN SELECT DISTINCT jsonb_array_elements_text(coalesce(line -> 'addonIds', '[]'::jsonb)) ORDER BY 1 LOOP
      SELECT a INTO addon FROM jsonb_array_elements(coalesce(item -> 'addons', '[]'::jsonb)) a WHERE a ->> 'id' = addon_id;
      IF addon IS NULL THEN RAISE EXCEPTION 'An extra for % is no longer offered. Please refresh the menu.', item ->> 'name'; END IF;
      price := price + (addon ->> 'price')::numeric;
      addon_names := addon_names || ' + ' || (addon ->> 'name');
      addon_ids := addon_ids || to_jsonb(addon_id);
    END LOOP;
    lname := CASE WHEN variant IS NULL THEN item ->> 'name' ELSE (item ->> 'name') || ' (' || (variant ->> 'name') || ')' END || addon_names;
    out_lines := out_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'itemId', item ->> 'id', 'variantId', variant ->> 'id', 'addonIds', addon_ids, 'qty', qty,
      'note', nullif(left(trim(coalesce(line ->> 'note', '')), 120), ''), 'name', lname, 'price', price,
      'veg', coalesce((variant ->> 'veg')::boolean, (item ->> 'veg')::boolean, false))));
    subtotal := subtotal + price * qty;
  END LOOP;
  min_order := coalesce((rr.ordering ->> 'minOrder')::numeric, 0);
  IF _channel = 'online' AND subtotal < min_order THEN RAISE EXCEPTION 'The minimum order for pickup is Rs %', min_order; END IF;
  new_code := CASE WHEN _channel = 'table' THEN 'Q' ELSE 'W' END || '-' || lpad((floor(random() * 10000))::integer::text, 4, '0');
  INSERT INTO guest_orders (restaurant_id, code, channel, table_id, table_label, customer_name, customer_phone, note, pickup_at, lines, subtotal, payment)
  VALUES (rr.id, new_code, _channel, CASE WHEN _channel = 'table' THEN _table_id END, tlabel,
          left(trim(coalesce(_name, '')), 60), digits, left(trim(coalesce(_note, '')), 240),
          CASE WHEN _channel = 'online' THEN _pickup_at END, out_lines, subtotal, _payment)
  RETURNING id, token INTO new_id, new_token;
  RETURN jsonb_build_object('id', new_id, 'token', new_token, 'code', new_code, 'subtotal', subtotal);
END $function$;

CREATE OR REPLACE FUNCTION public.place_guest_order_v2(_slug text, _channel text, _table_id text, _name text, _phone text, _note text, _lines jsonb, _payment text DEFAULT 'counter'::text, _pickup_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _order_type text DEFAULT NULL::text, _address text DEFAULT NULL::text, _landmark text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  rr restaurants; enabled boolean; tlabel text; line jsonb; item jsonb; variant jsonb; addon jsonb; addon_id text;
  qty integer; price numeric; lname text; out_lines jsonb := '[]'::jsonb; subtotal numeric := 0; order_type text;
  digits text := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g'); new_id uuid; new_token uuid; new_code text; min_order numeric;
  addon_names text; addon_ids jsonb; address text := left(trim(coalesce(_address, '')), 240); landmark text := left(trim(coalesce(_landmark, '')), 120);
BEGIN
  SELECT * INTO rr FROM restaurants WHERE slug = lower(trim(_slug));
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  IF _channel NOT IN ('table', 'online') THEN RAISE EXCEPTION 'Unknown order type'; END IF;
  enabled := CASE WHEN _channel = 'table'
    THEN coalesce((rr.ordering ->> 'table')::boolean, false) AND account_feature(rr.account_id, 'qr_ordering')
    ELSE coalesce((rr.ordering ->> 'online')::boolean, false) AND account_feature(rr.account_id, 'online_ordering') END;
  IF NOT enabled OR coalesce((rr.ordering ->> 'paused')::boolean, false) THEN
    RAISE EXCEPTION 'This restaurant is not taking orders here right now. Please ask the staff.';
  END IF;
  IF _payment NOT IN ('counter', 'upi') THEN RAISE EXCEPTION 'Unknown payment option'; END IF;
  IF _channel = 'table' THEN
    SELECT payload ->> 'label' INTO tlabel FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted;
    IF tlabel IS NULL THEN RAISE EXCEPTION 'This table QR code is out of date. Please ask the staff.'; END IF;
    IF EXISTS (SELECT 1 FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted AND trim(coalesce(payload ->> 'section', '')) ~* '^rooms?$')
       AND NOT (coalesce(rr.ordering #> '{rooms,on}', '[]'::jsonb) ? _table_id OR coalesce(rr.ordering #> '{rooms,priority}', '[]'::jsonb) ? _table_id) THEN
      RAISE EXCEPTION 'Room service by QR is off for this room. Please call reception to order.';
    END IF;
    order_type := 'dine-in';
  ELSE
    IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Please enter your name'; END IF;
    IF length(digits) < 10 OR length(digits) > 13 THEN RAISE EXCEPTION 'Please enter a valid mobile number'; END IF;
    -- Public QR: dine-in without a table (staff seat the guest), takeaway or delivery.
    order_type := coalesce(nullif(_order_type, ''), 'takeaway');
    IF order_type NOT IN ('dine-in', 'takeaway', 'delivery') THEN RAISE EXCEPTION 'Unknown order type'; END IF;
    IF order_type = 'delivery' AND length(address) < 10 THEN RAISE EXCEPTION 'Please enter your full delivery address'; END IF;
  END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) = 0 THEN RAISE EXCEPTION 'Your order is empty'; END IF;
  IF jsonb_array_length(_lines) > 40 THEN RAISE EXCEPTION 'Too many dishes in one order'; END IF;
  -- Waiting (not yet accepted) orders: a busy table may send several in a row from different phones;
  -- a pickup phone stays tightly limited. Accepted orders never count.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND status = 'new'
        AND ((_channel = 'table' AND table_id = _table_id AND created_at > now() - interval '10 minutes')
          OR (_channel = 'online' AND customer_phone = digits AND created_at > now() - interval '3 minutes')))
     >= (CASE WHEN _channel = 'table' THEN 8 ELSE 3 END) THEN
    RAISE EXCEPTION 'You already have orders waiting. The staff will confirm them shortly.';
  END IF;
  -- Whole-restaurant flood guard grows with the floor: 3 orders a minute per table or room (at least 60),
  -- so tables added later raise it automatically.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND created_at > now() - interval '1 minute')
     >= greatest(60, 3 * (SELECT count(*) FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND NOT deleted)) THEN
    RAISE EXCEPTION 'The kitchen is very busy. Please try again in a minute.';
  END IF;
  FOR line IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    qty := CASE WHEN (line ->> 'qty') ~ '^[0-9]{1,3}$' THEN (line ->> 'qty')::integer ELSE 0 END;
    IF qty < 1 OR qty > 30 THEN RAISE EXCEPTION 'Choose between 1 and 30 of each dish'; END IF;
    SELECT payload INTO item FROM restaurant_records
      WHERE restaurant_id = rr.id AND kind = 'menu' AND record_id = line ->> 'itemId' AND NOT deleted;
    IF item IS NULL OR NOT coalesce((item ->> 'available')::boolean, true) OR coalesce((item ->> 'posOnly')::boolean, false) THEN
      RAISE EXCEPTION 'A dish in your order is no longer available. Please refresh the menu.';
    END IF;
    variant := NULL;
    IF jsonb_array_length(coalesce(item -> 'variants', '[]'::jsonb)) > 0 THEN
      SELECT v INTO variant FROM jsonb_array_elements(item -> 'variants') v WHERE v ->> 'id' = line ->> 'variantId';
      IF variant IS NULL THEN RAISE EXCEPTION 'Choose a portion for %', item ->> 'name'; END IF;
      price := (variant ->> 'price')::numeric;
    ELSE
      price := coalesce((item #>> ARRAY['prices', order_type])::numeric, (item ->> 'price')::numeric);
    END IF;
    addon_names := '';
    addon_ids := '[]'::jsonb;
    FOR addon_id IN SELECT DISTINCT jsonb_array_elements_text(coalesce(line -> 'addonIds', '[]'::jsonb)) ORDER BY 1 LOOP
      SELECT a INTO addon FROM jsonb_array_elements(coalesce(item -> 'addons', '[]'::jsonb)) a WHERE a ->> 'id' = addon_id;
      IF addon IS NULL THEN RAISE EXCEPTION 'An extra for % is no longer offered. Please refresh the menu.', item ->> 'name'; END IF;
      price := price + (addon ->> 'price')::numeric;
      addon_names := addon_names || ' + ' || (addon ->> 'name');
      addon_ids := addon_ids || to_jsonb(addon_id);
    END LOOP;
    lname := CASE WHEN variant IS NULL THEN item ->> 'name' ELSE (item ->> 'name') || ' (' || (variant ->> 'name') || ')' END || addon_names;
    out_lines := out_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'itemId', item ->> 'id', 'variantId', variant ->> 'id', 'addonIds', addon_ids, 'qty', qty,
      'note', nullif(left(trim(coalesce(line ->> 'note', '')), 120), ''), 'name', lname, 'price', price,
      'veg', coalesce((variant ->> 'veg')::boolean, (item ->> 'veg')::boolean, false))));
    subtotal := subtotal + price * qty;
  END LOOP;
  min_order := coalesce((rr.ordering ->> 'minOrder')::numeric, 0);
  IF _channel = 'online' AND order_type <> 'dine-in' AND subtotal < min_order THEN RAISE EXCEPTION 'The minimum order for pickup or delivery is Rs %', min_order; END IF;
  new_code := CASE WHEN _channel = 'table' THEN 'Q' ELSE 'W' END || '-' || lpad((floor(random() * 10000))::integer::text, 4, '0');
  INSERT INTO guest_orders (restaurant_id, code, channel, table_id, table_label, customer_name, customer_phone, note, pickup_at, lines, subtotal, payment, order_type, delivery_address, delivery_landmark)
  VALUES (rr.id, new_code, _channel, CASE WHEN _channel = 'table' THEN _table_id END, tlabel,
          left(trim(coalesce(_name, '')), 60), digits, left(trim(coalesce(_note, '')), 240),
          CASE WHEN _channel = 'online' AND order_type = 'takeaway' THEN _pickup_at END, out_lines, subtotal, _payment, order_type,
          CASE WHEN order_type = 'delivery' THEN address END, CASE WHEN order_type = 'delivery' THEN nullif(landmark, '') END)
  RETURNING id, token INTO new_id, new_token;
  RETURN jsonb_build_object('id', new_id, 'token', new_token, 'code', new_code, 'subtotal', subtotal);
END $function$;

CREATE OR REPLACE FUNCTION public.public_storefront(_slug text, _table text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rr restaurants; s jsonb; qr boolean; web boolean; menu jsonb; tbls jsonb;
BEGIN
  SELECT * INTO rr FROM restaurants WHERE slug = lower(trim(_slug));
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT payload INTO s FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'settings' AND NOT deleted LIMIT 1;
  s := coalesce(s, '{}'::jsonb);
  qr := coalesce((rr.ordering ->> 'table')::boolean, false) AND account_feature(rr.account_id, 'qr_ordering');
  web := coalesce((rr.ordering ->> 'online')::boolean, false) AND account_feature(rr.account_id, 'online_ordering');
  IF qr OR web THEN
    SELECT coalesce(jsonb_agg(
      (m.payload - 'recipe' - 'stockTracked' - 'prices') || jsonb_build_object(
        'id', m.record_id,
        'takeawayPrice', m.payload #> '{prices,takeaway}',
        'variants', (SELECT coalesce(jsonb_agg(v - 'recipe'), '[]'::jsonb) FROM jsonb_array_elements(coalesce(m.payload -> 'variants', '[]'::jsonb)) v),
        'addons', (SELECT coalesce(jsonb_agg(a - 'recipe'), '[]'::jsonb) FROM jsonb_array_elements(coalesce(m.payload -> 'addons', '[]'::jsonb)) a))
      ORDER BY m.payload ->> 'category', m.payload ->> 'name'), '[]'::jsonb)
    INTO menu
    FROM restaurant_records m
    WHERE m.restaurant_id = rr.id AND m.kind = 'menu' AND NOT m.deleted AND coalesce((m.payload ->> 'available')::boolean, true)
      AND NOT coalesce((m.payload ->> 'posOnly')::boolean, false);
  END IF;
  IF qr THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.record_id, 'label', t.payload ->> 'label', 'section', t.payload ->> 'section') ORDER BY t.payload ->> 'section', t.payload ->> 'label'), '[]'::jsonb)
    INTO tbls FROM restaurant_records t
    WHERE t.restaurant_id = rr.id AND t.kind = 'table' AND NOT t.deleted
      AND (trim(coalesce(t.payload ->> 'section', '')) ~* '^rooms?$'
           OR (_table IS NOT NULL AND t.record_id = left(_table, 120)));
  END IF;
  RETURN jsonb_build_object(
    'id', rr.id, 'slug', rr.slug,
    'name', coalesce(nullif(s ->> 'name', ''), rr.name),
    'address', coalesce(s ->> 'address', ''), 'phone', coalesce(s ->> 'phone', ''), 'fssai', coalesce(s ->> 'fssai', ''),
    'upiVpa', CASE WHEN coalesce((rr.ordering ->> 'upi')::boolean, false) THEN coalesce(s ->> 'upiVpa', '') ELSE '' END,
    'gstMode', coalesce(s ->> 'gstMode', 'regular'), 'pricesIncludeGst', coalesce((s ->> 'pricesIncludeGst')::boolean, false),
    'categoryOrder', coalesce(s -> 'categoryOrder', '[]'::jsonb),
    'qr', qr, 'online', web, 'paused', coalesce((rr.ordering ->> 'paused')::boolean, false),
    'prepMinutes', coalesce((rr.ordering ->> 'prepMinutes')::integer, 20),
    'minOrder', coalesce((rr.ordering ->> 'minOrder')::numeric, 0),
    'message', coalesce(rr.ordering ->> 'message', ''),
    'live', account_is_live(rr.account_id),
    'branding', coalesce(rr.branding, '{}'::jsonb),
    'menu', coalesce(menu, '[]'::jsonb), 'tables', coalesce(tbls, '[]'::jsonb), 'rooms', coalesce(rr.ordering -> 'rooms', '{}'::jsonb));
END $function$;

