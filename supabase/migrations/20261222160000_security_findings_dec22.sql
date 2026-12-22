-- Lovable security scan, 22 Dec 2026 (7 warnings), fixed directly in the database.
-- Rule used below: a change made straight through the API runs as role `authenticated`;
-- the app's own SECURITY DEFINER functions (touch_terminal, approve_this_terminal,
-- decide_terminal, report_terminal_sync, the console's service role) run as the owner,
-- so the column guards only bind direct writes.

-- 1. Terminals: an owner or manager may rename a terminal or set it active / blocked,
--    nothing else. Before, a direct update could clear `app` (which skips the seat check),
--    hand the device to another login, or rewrite who approved it.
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
  if new.status is distinct from old.status and new.status = 'active' then
    new.approved_at := now(); new.approved_by := auth.uid(); new.approved_via := 'admin';
  end if;
  return new;
end $$;
drop trigger if exists terminals_direct_update_guard on public.terminals;
create trigger terminals_direct_update_guard before update on public.terminals
  for each row execute function public.guard_terminal_direct_update();
-- terminals_direct_update_guard sorts before terminals_enforce_seats, so the seat check sees the final status.

-- 2. Staff logins: owners and managers may change a login's name, WhatsApp number, devices
--    and on/off only. Role, linked user, outlet, email and login name stay as XTSY set them
--    (the console changes those with the service role). A manager can't change the owner's
--    login, and a login can be switched back on only while the plan is live and the plan
--    has a seat for that app.
create or replace function public.guard_staff_login_direct_update()
returns trigger language plpgsql set search_path = public as $$
declare acc uuid; app text; seats integer;
begin
  if current_user <> 'authenticated' then return new; end if;
  if (to_jsonb(new) - array['display_name','whatsapp','devices','active','updated_at'])
     is distinct from (to_jsonb(old) - array['display_name','whatsapp','devices','active','updated_at']) then
    raise exception 'Only a login''s name, WhatsApp number, devices and on/off can be changed here' using errcode = '42501';
  end if;
  if old.role = 'owner' and not has_restaurant_role(old.restaurant_id, auth.uid(), array['owner']::restaurant_role[]) then
    raise exception 'Only the owner can change the owner''s login' using errcode = '42501';
  end if;
  if new.active and not old.active then
    select r.account_id into acc from restaurants r where r.id = new.restaurant_id;
    if acc is null or not account_is_live(acc) then
      raise exception 'A login can be switched back on only while the plan is active' using errcode = '42501';
    end if;
    app := case new.role when 'captain' then 'waiter' when 'cashier' then 'pos' when 'owner' then null else 'manager' end;
    if app is not null then
      seats := plan_seats(new.restaurant_id, app);
      if seats is not null and seats <= 0 then
        raise exception 'The current plan has no seat for this login''s app' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists staff_logins_direct_update_guard on public.staff_logins;
create trigger staff_logins_direct_update_guard before update on public.staff_logins
  for each row execute function public.guard_staff_login_direct_update();

-- 3. Guest QR orders follow the plan. Owners/managers keep reading them after expiry (to
--    export their data) but can't act on them; billing staff see and handle them only while
--    the plan is live and includes QR / online ordering.
create or replace function public.guest_orders_on(_restaurant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from restaurants r where r.id = _restaurant and account_is_live(r.account_id)
    and (account_feature(r.account_id, 'qr_ordering') or account_feature(r.account_id, 'online_ordering')));
$$;
revoke all on function public.guest_orders_on(uuid) from public, anon;
grant execute on function public.guest_orders_on(uuid) to authenticated, service_role;

drop policy if exists "staff read guest orders" on public.guest_orders;
create policy "staff read guest orders" on public.guest_orders for select to authenticated using (
  restaurant_id in (select readable_restaurant_ids())
  and (has_restaurant_role(restaurant_id, auth.uid(), array['owner','manager']::restaurant_role[])
       or (has_restaurant_role(restaurant_id, auth.uid(), array['cashier','captain']::restaurant_role[]) and guest_orders_on(restaurant_id))));

drop policy if exists "staff handle guest orders" on public.guest_orders;
create policy "staff handle guest orders" on public.guest_orders for update to authenticated
  using (has_restaurant_role(restaurant_id, auth.uid(), array['owner','manager','cashier','captain']::restaurant_role[]) and guest_orders_on(restaurant_id))
  with check (has_restaurant_role(restaurant_id, auth.uid(), array['owner','manager','cashier','captain']::restaurant_role[]) and guest_orders_on(restaurant_id));

-- 4. Table bookings: staff read them only while the plan is live and has bookings;
--    owners/managers keep reading after expiry.
create or replace function public.bookings_on(_restaurant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from restaurants r where r.id = _restaurant and account_is_live(r.account_id)
    and account_feature(r.account_id, 'bookings'));
$$;
revoke all on function public.bookings_on(uuid) from public, anon;
grant execute on function public.bookings_on(uuid) to authenticated, service_role;

drop policy if exists reservation_staff_read on public.guest_reservations;
create policy reservation_staff_read on public.guest_reservations for select to authenticated using (
  restaurant_id in (select readable_restaurant_ids())
  and (has_restaurant_role(restaurant_id, auth.uid(), array['owner','manager']::restaurant_role[]) or bookings_on(restaurant_id)));

-- 5. Loyalty: a bill entered by billing staff earns points only for a guest already in the
--    guest book. (Spending points already needs the admin code; this stops minting them
--    against a made-up number.)
create or replace function public.guard_loyalty_unlisted_guest()
returns trigger language plpgsql security definer set search_path = public as $$
declare guest text;
begin
  if new.kind <> 'order' or new.payload->>'status' is distinct from 'settled' then return new; end if;
  if tg_op = 'UPDATE' and old.payload->>'status' = 'settled' then return new; end if;
  if auth.uid() is null or is_platform_admin()
     or has_restaurant_role(new.restaurant_id, auth.uid(), array['owner','manager']::restaurant_role[]) then return new; end if;
  guest := loyalty_phone(new.payload #>> '{customer,phone}');
  if guest is not null and not exists (select 1 from restaurant_records c where c.restaurant_id = new.restaurant_id
       and c.kind = 'customer' and c.record_id = guest and not c.deleted) then
    new.payload := jsonb_set(new.payload, '{loyaltyEligible}', 'false'::jsonb, true);
  end if;
  return new;
end $$;
revoke all on function public.guard_loyalty_unlisted_guest() from public, anon, authenticated;
-- Runs after guard_loyalty_points (which stamps loyaltyEligible) because triggers fire by name.
drop trigger if exists zz_loyalty_unlisted_guest on public.restaurant_records;
create trigger zz_loyalty_unlisted_guest before insert or update on public.restaurant_records
  for each row execute function public.guard_loyalty_unlisted_guest();

revoke all on function public.guard_terminal_direct_update() from public, anon, authenticated;
revoke all on function public.guard_staff_login_direct_update() from public, anon, authenticated;
