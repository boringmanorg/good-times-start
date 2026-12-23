-- Live database catch-up, 23 Dec 2026 (audit). Lovable applied these to the retired Cloud copy
-- only (docs/migrations 2026-12-17, 2026-12-20, 2026-12-23), while the published app already calls
-- them on the live database: "Payment received" on QR orders failed for everyone, and screens set
-- to "On with admin code" (dashboard, reports, dish costing) could not open.
-- Not included: the 20 Dec receipt rules (receipt_owners, receipt_access_state,
-- open_receipt_with_code). The owner decided the opposite on 23 Dec: see 20261223160000.
-- Also left out: Lovable's guest_orders / guest_reservations policies (live's are stricter, they
-- also check readable_restaurant_ids) and pieces live already has (gift cards, void codes).
-- No business rows are changed.

-- ==== 17 Dec ====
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
  IF _series NOT IN ('POS', 'KOT') OR _request_id IS NULL OR _number IS NULL OR _number < 1 THEN
    RAISE EXCEPTION 'Invalid numbering request.';
  END IF;
  -- A route alone is not authority: the terminal must currently belong to this caller and be active.
  IF NOT EXISTS (
    SELECT 1
    FROM public.counter_print_routes r
    JOIN public.terminals t ON t.restaurant_id = r.restaurant_id AND t.device_id = r.device_id
    WHERE r.restaurant_id = _restaurant_id AND r.device_id = _device
      AND t.user_id = auth.uid() AND t.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only your own active designated counter can number bills offline.' USING ERRCODE = '42501';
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

-- accounts.owner_id records who created the business; it is not a substitute for current access.
CREATE OR REPLACE FUNCTION public.is_account_owner(_account uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM restaurants r
    JOIN restaurant_members m ON m.restaurant_id = r.id
    WHERE r.account_id = _account AND m.user_id = auth.uid() AND m.role = 'owner'
  )
$function$;


-- ==== 20 Dec ====
-- Staff activation is serialized with invitation creation using an account-row lock.
CREATE OR REPLACE FUNCTION public.guard_staff_activation_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE acc uuid; allowed integer; used integer;
BEGIN
  IF NOT NEW.active OR NEW.user_id IS NULL OR NEW.restaurant_id IS NULL THEN RETURN NEW; END IF;
  SELECT account_id INTO acc FROM public.restaurants WHERE id = NEW.restaurant_id;
  IF acc IS NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.accounts WHERE id = acc FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.restaurant_members m JOIN public.restaurants r ON r.id=m.restaurant_id
    WHERE r.account_id=acc AND m.user_id=NEW.user_id) THEN RETURN NEW; END IF;
  SELECT p.max_staff INTO allowed FROM public.accounts a JOIN public.plans p ON p.id=a.plan_id WHERE a.id=acc;
  SELECT (SELECT count(DISTINCT m.user_id) FROM public.restaurant_members m JOIN public.restaurants r ON r.id=m.restaurant_id WHERE r.account_id=acc)
       + (SELECT count(*) FROM public.restaurant_invites i JOIN public.restaurants r ON r.id=i.restaurant_id WHERE r.account_id=acc) INTO used;
  IF used >= coalesce(allowed,5) THEN RAISE EXCEPTION 'Your plan staff limit has been reached.' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_staff_activation_limit() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS a_staff_activation_limit ON public.staff_logins;
CREATE TRIGGER a_staff_activation_limit BEFORE INSERT OR UPDATE ON public.staff_logins
FOR EACH ROW EXECUTE FUNCTION public.guard_staff_activation_limit();

CREATE OR REPLACE FUNCTION public.check_staff_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE acc uuid; allowed integer; used integer;
BEGIN
  SELECT account_id INTO acc FROM public.restaurants WHERE id=NEW.restaurant_id;
  IF acc IS NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.accounts WHERE id=acc FOR UPDATE;
  SELECT p.max_staff INTO allowed FROM public.accounts a JOIN public.plans p ON p.id=a.plan_id WHERE a.id=acc;
  SELECT (SELECT count(DISTINCT m.user_id) FROM public.restaurant_members m JOIN public.restaurants r ON r.id=m.restaurant_id WHERE r.account_id=acc)
       + (SELECT count(*) FROM public.restaurant_invites i JOIN public.restaurants r ON r.id=i.restaurant_id WHERE r.account_id=acc) INTO used;
  IF used >= coalesce(allowed,5) THEN RAISE EXCEPTION 'Your plan staff limit has been reached.' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;

-- Return the records needed by an approved screen. The browser cannot turn its gate state into
-- data: a valid, recent approval belonging to this auth user is checked again here on every read.
CREATE OR REPLACE FUNCTION public.approved_staff_records(_approval uuid, _from_ms bigint, _to_ms bigint)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  a public.settle_approvals;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR _approval IS NULL THEN
    RAISE EXCEPTION 'Admin approval required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.settle_approvals
   WHERE id = _approval AND user_id = auth.uid()
     AND purpose IN ('dashboard', 'costing', 'reports') AND bill_key IS NULL
     AND created_at > now() - interval '14 minutes';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Admin approval required or expired.' USING ERRCODE = '42501';
  END IF;
  IF _from_ms IS NULL OR _to_ms IS NULL OR _from_ms < 0 OR _to_ms <= _from_ms
     OR _to_ms - _from_ms > 31622400000::bigint THEN
    RAISE EXCEPTION 'Invalid reporting period.' USING ERRCODE = '22023';
  END IF;

  WITH approved_orders AS (
    SELECT payload FROM public.restaurant_records
    WHERE restaurant_id = a.restaurant_id AND kind = 'order' AND NOT deleted
      AND (
        payload->>'status' = 'held'
        OR (
          CASE
            WHEN payload->>'settledAt' ~ '^[0-9]+$' THEN (payload->>'settledAt')::bigint
            WHEN payload->>'createdAt' ~ '^[0-9]+$' THEN (payload->>'createdAt')::bigint
            ELSE 0
          END
        ) >= _from_ms
        AND (
          CASE
            WHEN payload->>'settledAt' ~ '^[0-9]+$' THEN (payload->>'settledAt')::bigint
            WHEN payload->>'createdAt' ~ '^[0-9]+$' THEN (payload->>'createdAt')::bigint
            ELSE 0
          END
        ) < _to_ms
      )
  ), approved_kots AS (
    SELECT r.payload FROM public.restaurant_records r
    WHERE r.restaurant_id = a.restaurant_id AND r.kind = 'kot' AND NOT r.deleted
      AND (
        (
          CASE WHEN r.payload->>'createdAt' ~ '^[0-9]+$' THEN (r.payload->>'createdAt')::bigint ELSE 0 END
        ) >= _from_ms
        AND (
          CASE WHEN r.payload->>'createdAt' ~ '^[0-9]+$' THEN (r.payload->>'createdAt')::bigint ELSE 0 END
        ) < _to_ms
        OR r.payload->>'orderUid' IN (SELECT payload->>'uid' FROM approved_orders WHERE payload->>'status' = 'held')
      )
  ), approved_stock AS (
    SELECT payload FROM public.restaurant_records
    WHERE restaurant_id = a.restaurant_id AND kind = 'stock_entry' AND NOT deleted
      AND (CASE WHEN payload->>'at' ~ '^[0-9]+$' THEN (payload->>'at')::bigint ELSE 0 END) >= _from_ms
      AND (CASE WHEN payload->>'at' ~ '^[0-9]+$' THEN (payload->>'at')::bigint ELSE 0 END) < _to_ms
  )
  SELECT jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(payload) FROM approved_orders), '[]'::jsonb),
    'kots', coalesce((SELECT jsonb_agg(payload) FROM approved_kots), '[]'::jsonb),
    'stock', coalesce((SELECT jsonb_agg(payload) FROM approved_stock), '[]'::jsonb),
    'menu', CASE WHEN a.purpose = 'costing' THEN coalesce((
      SELECT jsonb_agg(payload) FROM public.restaurant_records
      WHERE restaurant_id = a.restaurant_id AND kind = 'menu' AND NOT deleted
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'materials', CASE WHEN a.purpose = 'costing' THEN coalesce((
      SELECT jsonb_agg(payload) FROM public.restaurant_records
      WHERE restaurant_id = a.restaurant_id AND kind = 'material' AND NOT deleted
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  ) INTO result;
  RETURN result;
END;
$function$;

REVOKE ALL ON FUNCTION public.approved_staff_records(uuid, bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approved_staff_records(uuid, bigint, bigint) TO authenticated, service_role;

-- ==== 23 Dec ====
-- Points and the standing discount are the owner's. A manager can set priority, but (22 Dec) not
-- on a staff member's own number.
create or replace function public.guard_customer_points_adjustment()
returns trigger language plpgsql set search_path = public as $$
declare key text; keys text[] := array['pointsAdjustment', 'discountPct', 'priority'];
begin
  if new.kind <> 'customer' or auth.uid() is null then return new; end if;
  if public.has_restaurant_role(new.restaurant_id, auth.uid(), array['owner']::public.restaurant_role[]) then
    return new;
  elsif public.has_restaurant_role(new.restaurant_id, auth.uid(), array['manager']::public.restaurant_role[])
    and not exists (select 1 from public.staff_logins sl
      where sl.restaurant_id = new.restaurant_id and coalesce(sl.whatsapp, '') <> ''
        and right(regexp_replace(sl.whatsapp, '\D', '', 'g'), 10) = right(regexp_replace(new.record_id, '\D', '', 'g'), 10)) then
    keys := array['pointsAdjustment', 'discountPct'];
  end if;
  foreach key in array keys loop
    if tg_op = 'UPDATE' and (new.payload -> key) is distinct from (old.payload -> key) then
      new.payload := case when old.payload ? key then jsonb_set(new.payload, array[key], old.payload -> key) else new.payload - key end;
    elsif tg_op = 'INSERT' and new.payload ? key then
      new.payload := new.payload - key;
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.guard_customer_points_adjustment() from public, anon, authenticated;

-- Only an owner can approve a terminal for their own login. A manager can approve other devices.
create or replace function public.approve_this_terminal(_restaurant uuid, _device text, _name text, _code text)
returns text language plpgsql security definer set search_path = public as $$
declare t public.terminals; s bigint; result text; me uuid := auth.uid(); owner boolean;
begin
  if me is null or not public.is_member(_restaurant, me) then raise exception 'Not permitted' using errcode = '42501'; end if;
  owner := public.has_restaurant_role(_restaurant, me, array['owner']::public.restaurant_role[]);
  select * into t from public.terminals where restaurant_id = _restaurant and device_id = lower(_device) for update;

  if found and t.user_id is distinct from me and t.claim_user_id = me then
    if length(trim(coalesce(_name, ''))) < 2 then raise exception 'Give this terminal a name, e.g. Counter 2.'; end if;
    if t.status = 'blocked' then raise exception 'This terminal is blocked by the admin.'; end if;
    if public.has_restaurant_role(_restaurant, me, array['manager']::public.restaurant_role[]) and not owner then
      raise exception 'The owner must approve a terminal for a manager login.' using errcode = '42501';
    end if;
    if not owner then
      s := public.admin_code_step(_restaurant, _code);
      if s is null then raise exception 'That admin code isn''t right or has expired. Ask the admin for the code showing now, or have the owner approve this terminal in POS Manager -> Settings -> Terminals.'; end if;
    end if;
    update public.terminals set user_id = me, login_email = coalesce(t.claim_email, ''),
      last_ip = null, last_location = null, network_seen_at = null,
      claim_user_id = null, claim_email = null, claim_at = null,
      status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = me,
      approved_via = case when owner then 'owner sign-in' else 'admin code' end
    where restaurant_id = _restaurant and device_id = t.device_id returning status into result;
    return result;
  end if;

  if not found or t.user_id is distinct from me then
    raise exception 'This device isn''t registered to you yet. Close and open the app again.';
  end if;
  if length(trim(coalesce(_name, ''))) < 2 then raise exception 'Give this terminal a name, e.g. Counter 2.'; end if;
  if t.status = 'blocked' then raise exception 'This terminal is blocked by the admin.'; end if;
  if t.status <> 'pending' then
    update public.terminals set description = left(trim(_name), 60)
    where restaurant_id = _restaurant and device_id = t.device_id returning status into result;
    return result;
  end if;
  if public.has_restaurant_role(_restaurant, me, array['manager']::public.restaurant_role[]) and not owner then
    raise exception 'The owner must approve a terminal for a manager login.' using errcode = '42501';
  end if;
  if owner then
    update public.terminals set status = 'active', description = left(trim(_name), 60),
      approved_at = now(), approved_by = me, approved_via = 'owner sign-in'
    where restaurant_id = _restaurant and device_id = t.device_id returning status into result;
    return result;
  end if;
  s := public.admin_code_step(_restaurant, _code);
  if s is null then raise exception 'That admin code isn''t right or has expired. Ask the admin for the code showing now, or have the owner approve this terminal in POS Manager -> Settings -> Terminals.'; end if;
  update public.terminals set status = 'active', description = left(trim(_name), 60),
    approved_at = now(), approved_by = me, approved_via = 'admin code'
  where restaurant_id = _restaurant and device_id = t.device_id returning status into result;
  return result;
end $$;

create or replace function public.decide_terminal(_restaurant uuid, _device text, _name text, _approve boolean)
returns text language plpgsql security definer set search_path = public as $$
declare result text; t public.terminals; owner boolean;
begin
  if not public.has_restaurant_role(_restaurant, auth.uid(), array['owner','manager']::public.restaurant_role[]) then
    raise exception 'Only the admin can approve terminals.' using errcode = '42501';
  end if;
  owner := public.has_restaurant_role(_restaurant, auth.uid(), array['owner']::public.restaurant_role[]);
  if _approve and length(trim(coalesce(_name, ''))) < 2 then raise exception 'Give the terminal a name, e.g. Counter 2.'; end if;
  select * into t from public.terminals where restaurant_id = _restaurant and device_id = lower(_device) for update;
  if found and _approve and not owner and (t.user_id = auth.uid() or t.claim_user_id = auth.uid()) then
    raise exception 'The owner must approve a manager''s own terminal.' using errcode = '42501';
  end if;
  if found and t.claim_user_id is not null then
    if _approve and public.is_member(_restaurant, t.claim_user_id) then
      update public.terminals set user_id = t.claim_user_id, login_email = coalesce(t.claim_email, ''),
        last_ip = null, last_location = null, network_seen_at = null,
        claim_user_id = null, claim_email = null, claim_at = null,
        status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = auth.uid(), approved_via = 'POS Manager'
      where restaurant_id = _restaurant and device_id = t.device_id returning status into result;
    else
      update public.terminals set claim_user_id = null, claim_email = null, claim_at = null
      where restaurant_id = _restaurant and device_id = t.device_id returning status into result;
    end if;
    return result;
  end if;
  update public.terminals set status = case when _approve then 'active' else 'blocked' end,
    description = case when _approve then left(trim(_name), 60) else description end,
    approved_at = case when _approve then now() else approved_at end,
    approved_by = case when _approve then auth.uid() else approved_by end,
    approved_via = case when _approve then 'POS Manager' else approved_via end
  where restaurant_id = _restaurant and device_id = lower(_device) and status in ('pending', 'blocked', 'over_plan')
  returning status into result;
  return coalesce(result, 'missing');
end $$;

create or replace function public.guard_terminal_direct_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if (to_jsonb(new) - array['description','status']) is distinct from (to_jsonb(old) - array['description','status']) then
    raise exception 'Only a terminal''s name and active / blocked can be changed here' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and new.status not in ('active', 'blocked') then
    raise exception 'A terminal can only be set active or blocked' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and new.status = 'active'
     and (old.user_id = auth.uid() or old.claim_user_id = auth.uid())
     and not public.has_restaurant_role(old.restaurant_id, auth.uid(), array['owner']::public.restaurant_role[]) then
    raise exception 'The owner must approve a manager''s own terminal.' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and new.status = 'active' then
    new.approved_at := now(); new.approved_by := auth.uid(); new.approved_via := 'admin';
  end if;
  return new;
end $$;
drop trigger if exists terminals_direct_update_guard on public.terminals;
create trigger terminals_direct_update_guard before update on public.terminals
for each row execute function public.guard_terminal_direct_update();
revoke all on function public.guard_terminal_direct_update() from public, anon, authenticated;

create or replace function public.approve_admin_action(_restaurant uuid, _code text, _purpose text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if _purpose not in ('discount', 'kot_edit', 'points', 'dashboard', 'costing', 'reports', 'guest_payment') then
    raise exception 'Unknown approval' using errcode = '22023';
  end if;
  if auth.uid() is null or not public.has_restaurant_role(_restaurant, auth.uid(), array['owner','manager','cashier','captain']::public.restaurant_role[]) then
    raise exception 'Only billing staff can ask for this approval' using errcode = '42501';
  end if;
  if public.admin_code_step(_restaurant, coalesce(_code, '')) is null then return null; end if;
  insert into public.settle_approvals (restaurant_id, user_id, purpose)
  values (_restaurant, auth.uid(), _purpose) returning id into new_id;
  return new_id;
end $$;
revoke all on function public.approve_admin_action(uuid, text, text) from public, anon;
grant execute on function public.approve_admin_action(uuid, text, text) to authenticated, service_role;

-- A cashier/captain needs a fresh admin approval bound to this exact order.
drop function if exists public.verify_guest_order_payment(uuid);
create or replace function public.verify_guest_order_payment(_id uuid, _approval uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare g public.guest_orders; admin boolean;
begin
  select * into g from public.guest_orders where id = _id for update;
  if g.id is null then raise exception 'Order not found'; end if;
  if auth.uid() is null or not public.guest_orders_on(g.restaurant_id) then
    raise exception 'Guest ordering is not available on this outlet''s current plan' using errcode = '42501';
  end if;
  admin := public.has_restaurant_role(g.restaurant_id, auth.uid(), array['owner','manager']::public.restaurant_role[]);
  if not admin then
    if not public.has_restaurant_role(g.restaurant_id, auth.uid(), array['cashier','captain']::public.restaurant_role[])
       or not public.use_staff_approval(_approval::text, 'guest_payment', g.restaurant_id, auth.uid(), g.id::text) then
      raise exception 'Confirming this payment needs the admin code, checked online' using errcode = '42501';
    end if;
  end if;
  if g.status <> 'new' then raise exception 'This order has already been handled.'; end if;
  if g.pay_state <> 'proof_sent' then return g.pay_state; end if;
  if g.pay_proof is null then raise exception 'The guest has not sent a payment screenshot yet.'; end if;
  perform set_config('xtsy.payment_check', g.id::text, true);
  update public.guest_orders set pay_state = 'paid', paid_at = now() where id = g.id;
  return 'paid';
end $$;
revoke all on function public.verify_guest_order_payment(uuid, uuid) from public, anon;
grant execute on function public.verify_guest_order_payment(uuid, uuid) to authenticated, service_role;
