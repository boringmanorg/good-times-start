-- Security (11 Dec 2026): a blocked or waiting terminal could still change shared records by
-- calling push_restaurant_records directly, or by sending no device id to
-- push_restaurant_records_from. Every push must now name a terminal, and the terminal check
-- always runs. The body of push_restaurant_records is unchanged apart from the new check.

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

        IF NOT FOUND THEN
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
END $function$
;

CREATE OR REPLACE FUNCTION public.push_restaurant_records_from(_restaurant_id uuid, _units jsonb, _device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _device IS NULL OR _device !~ '^[a-z0-9-]{8,64}$' THEN
    RAISE EXCEPTION 'Sync must name its terminal.' USING ERRCODE = '42501';
  END IF;
  IF public.terminal_is_blocked(_restaurant_id, _device) THEN
    RAISE EXCEPTION 'This terminal is blocked by the admin.' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('xtsy.device', _device, true);
  RETURN public.push_restaurant_records(_restaurant_id, _units);
END $function$
;
