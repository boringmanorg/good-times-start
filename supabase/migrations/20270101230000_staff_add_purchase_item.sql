-- Goes live together with 20270101122000_costing_record_privacy.sql, straight after it (1 Jan 2027).
-- That policy hides purchase items from staff reads. PostgreSQL checks the read rule on
-- INSERT ... ON CONFLICT / RETURNING too, so a purchase the bill desk entered with a NEW item was refused
-- whole. This adds the one write staff are allowed, checked here, and returns only its version.
CREATE OR REPLACE FUNCTION public.add_staff_purchase_item(_restaurant uuid, _id text, _payload jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _version bigint;
BEGIN
  -- Same rule as the "members write records" policy: a cashier of a live outlet, from a named terminal.
  IF auth.uid() IS NULL
     OR coalesce(current_setting('xtsy.device', true), '') = ''
     OR NOT EXISTS (SELECT 1 FROM public.readable_restaurant_ids() r WHERE r = _restaurant)
     OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['cashier']::public.restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the bill desk or an admin can add purchase items.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.restaurant_records (restaurant_id, kind, record_id, payload, deleted, updated_by)
  VALUES (_restaurant, 'material', _id, _payload, false, auth.uid())
  ON CONFLICT (restaurant_id, kind, record_id) DO NOTHING
  RETURNING version INTO _version;
  IF _version IS NULL THEN
    -- Already there (a retry, or an admin changed it since): staff never change an existing item, so the cloud copy stays.
    SELECT r.version INTO _version FROM public.restaurant_records r
     WHERE r.restaurant_id = _restaurant AND r.kind = 'material' AND r.record_id = _id;
  END IF;
  RETURN _version;
END;
$function$;
REVOKE ALL ON FUNCTION public.add_staff_purchase_item(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_staff_purchase_item(uuid, text, jsonb) TO authenticated;

-- Unchanged apart from the branch for a purchase item added by staff.
CREATE OR REPLACE FUNCTION public.push_restaurant_records(_restaurant_id uuid, _units jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _unit jsonb;
  _row jsonb;
  _results jsonb := '[]'::jsonb;
  _unit_results jsonb;
  _kind text;
  _id text;
  _payload jsonb;
  _deleted boolean;
  _base bigint;
  _cur record;
  _version bigint;
  _canonical text;
  _failed_kind text;
  _failed_id text;
  _code text;
  _msg text;
  _detail text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant_id) THEN
    RAISE EXCEPTION 'Not a member of this restaurant' USING ERRCODE = '42501';
  END IF;
  -- Only reachable through push_restaurant_records_from, which names the terminal and
  -- refuses blocked, waiting and over-plan devices. A direct call carries no terminal.
  IF coalesce(current_setting('xtsy.device', true), '') = '' THEN
    RAISE EXCEPTION 'Sync must name its terminal.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_units) <> 'array' OR jsonb_array_length(_units) > 200 THEN
    RAISE EXCEPTION 'Invalid push batch' USING ERRCODE = '22023';
  END IF;

  FOR _unit IN SELECT value FROM jsonb_array_elements(_units) LOOP
    _unit_results := '[]'::jsonb;
    _failed_kind := NULL; _failed_id := NULL;
    BEGIN
      FOR _row IN SELECT value FROM jsonb_array_elements(_unit->'rows') LOOP
        _kind := _row->>'kind';
        _id := _row->>'record_id';
        _payload := coalesce(_row->'payload', '{}'::jsonb);
        _deleted := coalesce((_row->>'deleted')::boolean, false);
        _base := nullif(_row->>'base_version', '')::bigint;
        _failed_kind := _kind; _failed_id := _id;

        -- Idempotent KOT: a ticket already stored for this submission wins.
        IF _kind = 'kot' AND NOT _deleted AND coalesce(_payload->>'submissionId', '') <> '' THEN
          SELECT t.record_id INTO _canonical FROM public.kot_submission_tickets t
           WHERE t.restaurant_id = _restaurant_id AND t.submission_id = _payload->>'submissionId'
             AND t.station = coalesce(_payload->>'station', '') AND t.ticket_kind = coalesce(_payload->>'kind', 'new');
          IF _canonical IS NOT NULL AND _canonical <> _id THEN
            _unit_results := _unit_results || jsonb_build_object('kind', _kind, 'record_id', _id, 'status', 'duplicate', 'canonical_record_id', _canonical);
            CONTINUE;
          END IF;
        END IF;

        SELECT r.version, r.payload, r.deleted INTO _cur FROM public.restaurant_records r
         WHERE r.restaurant_id = _restaurant_id AND r.kind = _kind AND r.record_id = _id
         FOR UPDATE;

        IF NOT FOUND AND _kind = 'material' AND NOT _deleted AND NOT public.is_restaurant_admin_of(_restaurant_id) THEN
          -- The bill desk may add a purchase item but can't read standard costs back, so a plain insert is refused.
          _version := public.add_staff_purchase_item(_restaurant_id, _id, _payload);
        ELSIF NOT FOUND THEN
          INSERT INTO public.restaurant_records (restaurant_id, kind, record_id, payload, deleted, updated_by)
          VALUES (_restaurant_id, _kind, _id, _payload, _deleted, auth.uid())
          ON CONFLICT (restaurant_id, kind, record_id) DO NOTHING
          RETURNING version INTO _version;
          IF _version IS NULL THEN
            -- Lost an insert race (or the KOT trigger skipped a duplicate): let the client retry.
            RAISE EXCEPTION 'record_conflict' USING ERRCODE = '40001',
              DETAIL = jsonb_build_object('kind', _kind, 'record_id', _id, 'race', true)::text;
          END IF;
        ELSE
          -- Stale write: the client edited an older copy. Identical content is a retry, not a conflict.
          -- Bills with no known base (first push from an upgraded device) are also checked.
          IF ((_base IS NOT NULL AND _cur.version <> _base) OR (_base IS NULL AND _kind = 'order'))
             AND NOT (_cur.payload = _payload AND _cur.deleted = _deleted) THEN
            RAISE EXCEPTION 'record_conflict' USING ERRCODE = '40001',
              DETAIL = jsonb_build_object('kind', _kind, 'record_id', _id, 'version', _cur.version,
                                          'payload', _cur.payload, 'deleted', _cur.deleted)::text;
          END IF;
          IF _cur.payload = _payload AND _cur.deleted = _deleted THEN
            _version := _cur.version;
          ELSE
            UPDATE public.restaurant_records
               SET payload = _payload, deleted = _deleted, updated_by = auth.uid()
             WHERE restaurant_id = _restaurant_id AND kind = _kind AND record_id = _id
            RETURNING version INTO _version;
          END IF;
        END IF;

        -- Settlement: record each payment exactly once in the same transaction.
        IF _kind = 'order' AND NOT _deleted AND _payload->>'status' = 'settled'
           AND jsonb_typeof(_payload->'payments') = 'array' THEN
          INSERT INTO public.bill_payments (restaurant_id, order_uid, payment_key, mode, amount, settled_at, recorded_by)
          SELECT _restaurant_id, _id, (p.ord - 1)::text || ':' || coalesce(p.value->>'mode', ''),
                 coalesce(p.value->>'mode', ''), coalesce((p.value->>'amount')::numeric, 0),
                 CASE WHEN _payload ? 'settledAt' THEN to_timestamp((_payload->>'settledAt')::double precision / 1000) END,
                 auth.uid()
            FROM jsonb_array_elements(_payload->'payments') WITH ORDINALITY AS p(value, ord)
          ON CONFLICT (restaurant_id, order_uid, payment_key) DO NOTHING;
        END IF;

        _unit_results := _unit_results || jsonb_build_object('kind', _kind, 'record_id', _id, 'status', 'applied', 'version', _version);
      END LOOP;
      _results := _results || _unit_results;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS _code = RETURNED_SQLSTATE, _msg = MESSAGE_TEXT, _detail = PG_EXCEPTION_DETAIL;
      -- The whole unit was rolled back; report the failing row and mark its siblings.
      FOR _row IN SELECT value FROM jsonb_array_elements(_unit->'rows') LOOP
        IF _row->>'kind' = _failed_kind AND _row->>'record_id' = _failed_id THEN
          IF _code = '40001' AND _msg = 'record_conflict' THEN
            _results := _results || (jsonb_build_object('status', 'conflict') || coalesce(_detail::jsonb, '{}'::jsonb)
                                     || jsonb_build_object('kind', _failed_kind, 'record_id', _failed_id));
          ELSE
            _results := _results || jsonb_build_object('kind', _failed_kind, 'record_id', _failed_id,
                                                       'status', 'error', 'code', _code, 'message', _msg);
          END IF;
        ELSE
          _results := _results || jsonb_build_object('kind', _row->>'kind', 'record_id', _row->>'record_id', 'status', 'rolled_back');
        END IF;
      END LOOP;
    END;
  END LOOP;
  RETURN _results;
END $function$;
