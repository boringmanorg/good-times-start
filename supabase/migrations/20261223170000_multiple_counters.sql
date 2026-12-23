-- Several counters (owner, 23 Dec 2026). One main counter prints for waiters and continues POS/KOT
-- without internet. Extra counters can also bill without internet, each in its own series
-- (POS-C2/0001, KOT-C2/0001): two counters continuing POS offline would print the same number twice.
-- With internet every counter keeps using the shared POS / KOT series.

create table if not exists public.offline_counters (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  device_id text not null,
  counter_no integer not null check (counter_no between 2 and 999),
  active boolean not null default true,
  configured_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key (restaurant_id, device_id),
  -- A number stays with its device for good, even after release, so a series never restarts.
  unique (restaurant_id, counter_no)
);
alter table public.offline_counters enable row level security;
revoke all on public.offline_counters from public, anon, authenticated;
grant select on public.offline_counters to authenticated;
grant all on public.offline_counters to service_role;
drop policy if exists members_read_offline_counters on public.offline_counters;
create policy members_read_offline_counters on public.offline_counters for select to authenticated
using (public.is_restaurant_member(restaurant_id));

alter table public.restaurant_number_allocations drop constraint restaurant_number_allocations_series_check;
alter table public.restaurant_number_allocations add constraint restaurant_number_allocations_series_check
  check (series ~ '^(POS|KOT|STAY|(POS|KOT)-C[0-9]{1,3})$');
alter table public.restaurant_number_sequences drop constraint restaurant_number_sequences_series_check;
alter table public.restaurant_number_sequences add constraint restaurant_number_sequences_series_check
  check (series ~ '^(POS|KOT|STAY|(POS|KOT)-C[0-9]{1,3})$');

-- What this device is, and whether the restaurant has a working main counter.
create or replace function public.counter_state(_restaurant uuid, _device text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare main_name text; main_device text;
begin
  if auth.uid() is null or not public.is_restaurant_member(_restaurant) then
    raise exception 'Restaurant membership required.' using errcode = '42501';
  end if;
  select t.device_id, coalesce(nullif(t.description, ''), 'the main counter') into main_device, main_name
    from public.counter_print_routes r
    join public.terminals t on t.restaurant_id = r.restaurant_id and t.device_id = r.device_id
   where r.restaurant_id = _restaurant and t.status = 'active' and t.app = 'pos';
  return jsonb_build_object(
    'main', main_name,
    'isMain', coalesce(main_device = _device, false),
    'counterNo', (select o.counter_no from public.offline_counters o
                  where o.restaurant_id = _restaurant and o.device_id = _device and o.active));
end $$;
revoke all on function public.counter_state(uuid, text) from public, anon;
grant execute on function public.counter_state(uuid, text) to authenticated, service_role;

-- Accept on the device itself: 'main' or 'extra'.
create or replace function public.set_counter(_restaurant uuid, _device text, _choice text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_restaurant_role(_restaurant, auth.uid(), array['owner','manager','cashier']::public.restaurant_role[]) then
    raise exception 'Counter access required.' using errcode = '42501';
  end if;
  if _choice is null or _choice not in ('main', 'extra') then
    raise exception 'Choose main or extra counter.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.terminals where restaurant_id = _restaurant and device_id = _device
                 and user_id = auth.uid() and app = 'pos' and status = 'active') then
    raise exception 'Open POS Billdesk on this device first.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(_restaurant::text || ':counters', 0));
  if _choice = 'main' then
    insert into public.counter_print_routes(restaurant_id, device_id, configured_by)
    values (_restaurant, _device, auth.uid())
    on conflict (restaurant_id) do update set device_id = excluded.device_id, configured_by = excluded.configured_by, updated_at = now();
    update public.offline_counters set active = false, updated_at = now() where restaurant_id = _restaurant and device_id = _device;
  else
    if exists (select 1 from public.counter_print_routes where restaurant_id = _restaurant and device_id = _device) then
      raise exception 'This is the main counter. Make another device the main counter first.' using errcode = '22023';
    end if;
    insert into public.offline_counters(restaurant_id, device_id, counter_no, configured_by)
    values (_restaurant, _device,
            (select coalesce(max(counter_no), 1) + 1 from public.offline_counters where restaurant_id = _restaurant), auth.uid())
    on conflict (restaurant_id, device_id) do update set active = true, configured_by = excluded.configured_by, updated_at = now();
  end if;
  return public.counter_state(_restaurant, _device);
end $$;
revoke all on function public.set_counter(uuid, text, text) from public, anon;
grant execute on function public.set_counter(uuid, text, text) to authenticated, service_role;

-- The shared series ignores the extra counters' own numbers.
CREATE OR REPLACE FUNCTION public.allocate_restaurant_number(_restaurant_id uuid, _series text, _request_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  allocated bigint;
  current_max bigint := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant_id) THEN
    RAISE EXCEPTION 'Restaurant membership required to allocate a number.' USING ERRCODE = '42501';
  END IF;
  IF _series IS NULL OR _series NOT IN ('POS', 'KOT', 'STAY') OR _request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid numbering request.';
  END IF;
  IF _series = 'POS' AND NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can take an official bill number.' USING ERRCODE = '42501';
  END IF;

  IF _series = 'STAY' AND NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only front-desk staff can take a stay invoice number.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(_restaurant_id::text || ':' || _series || ':' || _request_id::text, 0)
  );

  SELECT sequence_number INTO allocated
  FROM public.restaurant_number_allocations
  WHERE restaurant_id = _restaurant_id AND series = _series AND request_id = _request_id;
  IF allocated IS NOT NULL THEN
    RETURN _series || '/' || lpad(allocated::text, greatest(4, length(allocated::text)), '0');
  END IF;

  IF _series = 'POS' THEN
    SELECT coalesce(max((regexp_match(payload->>'billNo', '([0-9]+)$'))[1]::bigint), 0)
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'order' AND NOT deleted
      AND coalesce(payload->>'billNo', '') ~ '[0-9]+$'
      AND coalesce(payload->>'billNo', '') !~ '^POS-C[0-9]+/'
      AND coalesce(payload->>'tableLabel', '') <> 'QAF1'
      AND coalesce(payload->>'tableId', '') <> 'QAF1'
      AND lower(coalesce(payload->>'tableSection', '')) <> 'floor verification';
  ELSIF _series = 'STAY' THEN
    IF NOT public.account_feature((SELECT account_id FROM restaurants WHERE id = _restaurant_id), 'pms') THEN
      RAISE EXCEPTION 'The front desk isn''t switched on for this property.' USING ERRCODE = '42501';
    END IF;
    SELECT coalesce(max((regexp_match(payload #>> '{invoice,no}', '([0-9]+)$'))[1]::bigint), 0)
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'stay' AND NOT deleted
      AND coalesce(payload #>> '{invoice,no}', '') ~ '[0-9]+$';
  ELSE
    SELECT greatest(
      coalesce(max((regexp_match(payload->>'kotNo', '([0-9]+)$'))[1]::bigint), 0),
      count(DISTINCT coalesce(payload->>'submissionId',
        'legacy:' || coalesce(payload->>'orderUid', '') || ':' || coalesce(payload->>'createdAt', '')))
    )
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'kot' AND NOT deleted
      AND coalesce(payload->>'kotNo', '') !~ '^KOT-C[0-9]+/'
      AND coalesce(payload->>'tableLabel', '') <> 'QAF1'
      AND coalesce(payload->>'tableId', '') <> 'QAF1'
      AND lower(coalesce(payload->>'tableSection', '')) <> 'floor verification';
  END IF;

  INSERT INTO public.restaurant_number_sequences AS seq
    (restaurant_id, series, last_sequence)
  VALUES (_restaurant_id, _series, current_max + 1)
  ON CONFLICT (restaurant_id, series)
  DO UPDATE SET
    last_sequence = greatest(seq.last_sequence, current_max) + 1,
    updated_at = clock_timestamp()
  RETURNING last_sequence INTO allocated;

  INSERT INTO public.restaurant_number_allocations
    (restaurant_id, series, request_id, sequence_number)
  VALUES (_restaurant_id, _series, _request_id, allocated);

  RETURN _series || '/' || lpad(allocated::text, greatest(4, length(allocated::text)), '0');
END;
$function$;

-- Offline numbers: main counter in POS / KOT, extra counters in their own series.
CREATE OR REPLACE FUNCTION public.claim_offline_number(_restaurant_id uuid, _series text, _request_id uuid, _number bigint, _device text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  existing bigint;
  last_seq bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier']::public.restaurant_role[]) THEN
    RAISE EXCEPTION 'Restaurant membership required.' USING ERRCODE = '42501';
  END IF;
  IF _series IS NULL OR _series !~ '^(POS|KOT)(-C[0-9]{1,3})?$' OR _request_id IS NULL OR _number IS NULL OR _number < 1 THEN
    RAISE EXCEPTION 'Invalid numbering request.';
  END IF;
  -- Being chosen once is not enough: the terminal must belong to this caller and be active now.
  -- The main counter continues POS / KOT; an extra counter only its own POS-C2 / KOT-C2.
  IF NOT EXISTS (
    SELECT 1 FROM public.terminals t
    WHERE t.restaurant_id = _restaurant_id AND t.device_id = _device
      AND t.user_id = auth.uid() AND t.status = 'active'
      AND CASE WHEN _series IN ('POS', 'KOT')
        THEN EXISTS (SELECT 1 FROM public.counter_print_routes r WHERE r.restaurant_id = _restaurant_id AND r.device_id = _device)
        ELSE EXISTS (SELECT 1 FROM public.offline_counters o WHERE o.restaurant_id = _restaurant_id AND o.device_id = _device
                     AND split_part(_series, '-C', 2) = o.counter_no::text)
        END
  ) THEN
    RAISE EXCEPTION 'Only your own active counter can number bills offline.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_restaurant_id::text || ':' || _series || ':offline', 0));

  SELECT sequence_number INTO existing FROM public.restaurant_number_allocations
   WHERE restaurant_id = _restaurant_id AND series = _series AND request_id = _request_id;
  IF existing IS NOT NULL THEN
    RETURN _series || '/' || lpad(existing::text, greatest(4, length(existing::text)), '0');
  END IF;

  SELECT last_sequence INTO last_seq FROM public.restaurant_number_sequences
   WHERE restaurant_id = _restaurant_id AND series = _series FOR UPDATE;
  IF coalesce(last_seq, 0) + 1 <> _number
     OR EXISTS (SELECT 1 FROM public.restaurant_number_allocations WHERE restaurant_id = _restaurant_id AND series = _series AND sequence_number = _number) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.restaurant_number_sequences AS seq (restaurant_id, series, last_sequence)
  VALUES (_restaurant_id, _series, _number)
  ON CONFLICT (restaurant_id, series) DO UPDATE SET last_sequence = _number, updated_at = clock_timestamp();
  INSERT INTO public.restaurant_number_allocations (restaurant_id, series, request_id, sequence_number)
  VALUES (_restaurant_id, _series, _request_id, _number);
  RETURN _series || '/' || lpad(_number::text, greatest(4, length(_number::text)), '0');
END;
$function$;

-- Bills and KOTs may carry an extra counter's number, if it was allocated to them.
CREATE OR REPLACE FUNCTION public.guard_restaurant_numbered_records()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  prior public.restaurant_records;
  number_text text;
  request_text text;
  number_series text;
  number_value bigint;
  check_allocation boolean := false;
BEGIN
  IF NEW.kind NOT IN ('order', 'kot') THEN RETURN NEW; END IF;

  SELECT * INTO prior
  FROM public.restaurant_records
  WHERE restaurant_id = NEW.restaurant_id AND kind = NEW.kind AND record_id = NEW.record_id;

  IF FOUND THEN
    IF prior.deleted AND NOT NEW.deleted THEN
      RAISE EXCEPTION 'A centrally deleted record cannot be restored from a stale device.' USING ERRCODE = '42501';
    END IF;
    IF NOT prior.deleted AND NOT NEW.deleted THEN
      IF NEW.kind = 'order' AND prior.payload->>'billNo' ~ '^POS(-C[0-9]+)?/'
         AND NEW.payload->>'billNo' IS DISTINCT FROM prior.payload->>'billNo' THEN
        RAISE EXCEPTION 'A centrally assigned bill number cannot be overwritten.' USING ERRCODE = '42501';
      END IF;
      IF NEW.kind = 'kot' AND prior.payload->>'kotNo' ~ '^KOT(-C[0-9]+)?/'
         AND NEW.payload->>'kotNo' IS DISTINCT FROM prior.payload->>'kotNo' THEN
        RAISE EXCEPTION 'A centrally assigned KOT number cannot be overwritten.' USING ERRCODE = '42501';
      END IF;
      IF NEW.kind = 'order' THEN
        IF coalesce(prior.payload->>'billNo', '') = '' AND coalesce(NEW.payload->>'billNo', '') <> '' THEN
          check_allocation := true;
        END IF;
        IF NEW.payload->>'status' = 'settled' AND coalesce(NEW.payload->>'billNo', '') = '' THEN
          RAISE EXCEPTION 'Update the POS app before creating numbered records.' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
    IF NOT check_allocation THEN RETURN NEW; END IF;
  ELSE
    IF NEW.deleted THEN RETURN NEW; END IF;
    IF NEW.kind = 'order' AND coalesce(NEW.payload->>'billNo', '') = ''
       AND coalesce(NEW.payload->>'status', '') IN ('held', 'void') THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.kind = 'order' THEN
    number_text := NEW.payload->>'billNo';
    request_text := NEW.payload->>'numberRequestId';
    number_series := 'POS';
  ELSE
    number_text := NEW.payload->>'kotNo';
    request_text := coalesce(NEW.payload->>'numberRequestId', NEW.payload->>'submissionId');
    number_series := 'KOT';
  END IF;

  IF coalesce(number_text, '') !~ ('^' || number_series || '(-C[0-9]{1,3})?/[0-9]{4,}$')
     OR coalesce(request_text, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Update the POS app before creating numbered records.' USING ERRCODE = '42501';
  END IF;

  -- An extra counter's offline series (POS-C2) is checked against its own allocations.
  number_series := split_part(number_text, '/', 1);
  number_value := substring(number_text from '/([0-9]+)$')::bigint;
  IF NOT EXISTS (
    SELECT 1 FROM public.restaurant_number_allocations a
    WHERE a.restaurant_id = NEW.restaurant_id
      AND a.series = number_series
      AND a.request_id = request_text::uuid
      AND a.sequence_number = number_value
  ) THEN
    RAISE EXCEPTION 'The % number was not allocated for this submission.', number_series USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
