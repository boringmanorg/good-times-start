-- Selected security fixes, 23 Dec 2026.
-- Apply after the existing December security migrations. No business rows are changed.

-- Guest ordering and bookings require both a live account and the relevant plan feature.
create or replace function public.guest_orders_on(_restaurant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.restaurants r
    where r.id = _restaurant and public.account_is_live(r.account_id)
      and (public.account_feature(r.account_id, 'qr_ordering') or public.account_feature(r.account_id, 'online_ordering'))
  );
$$;
revoke all on function public.guest_orders_on(uuid) from public, anon;
grant execute on function public.guest_orders_on(uuid) to authenticated, service_role;

drop policy if exists "staff read guest orders" on public.guest_orders;
create policy "staff read guest orders" on public.guest_orders for select to authenticated
using (
  public.has_restaurant_role(restaurant_id, (select auth.uid()), array['owner','manager','cashier','captain']::public.restaurant_role[])
  and public.guest_orders_on(restaurant_id)
);

drop policy if exists "staff handle guest orders" on public.guest_orders;
create policy "staff handle guest orders" on public.guest_orders for update to authenticated
using (
  public.has_restaurant_role(restaurant_id, (select auth.uid()), array['owner','manager','cashier','captain']::public.restaurant_role[])
  and public.guest_orders_on(restaurant_id)
)
with check (
  public.has_restaurant_role(restaurant_id, (select auth.uid()), array['owner','manager','cashier','captain']::public.restaurant_role[])
  and public.guest_orders_on(restaurant_id)
);

create or replace function public.bookings_on(_restaurant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.restaurants r
    where r.id = _restaurant and public.account_is_live(r.account_id)
      and public.account_feature(r.account_id, 'bookings')
  );
$$;
revoke all on function public.bookings_on(uuid) from public, anon;
grant execute on function public.bookings_on(uuid) to authenticated, service_role;

drop policy if exists reservation_staff_read on public.guest_reservations;
create policy reservation_staff_read on public.guest_reservations for select to authenticated
using (public.is_member(restaurant_id, (select auth.uid())) and public.bookings_on(restaurant_id));

-- Gift-card value moves only while the account is live and gift cards are included.
create or replace function public.redeem_gift_card(_restaurant uuid, _code text, _amount numeric, _bill_no text default null::text)
returns public.gift_cards language plpgsql security definer set search_path = public as $$
declare _acc uuid; _card public.gift_cards;
begin
  if not public.is_member(_restaurant, (select auth.uid())) then
    raise exception 'Not a member of this outlet' using errcode = '42501';
  end if;
  select account_id into _acc from public.restaurants where id = _restaurant;
  if _acc is null or not public.account_is_live(_acc) or not public.account_feature(_acc, 'gift_cards') then
    raise exception 'Gift cards are not part of this outlet''s current plan' using errcode = '42501';
  end if;
  select * into _card from public.gift_cards where code = upper(trim(_code)) and account_id = _acc for update;
  if not found then raise exception 'No gift card with that code in this brand'; end if;
  if _card.status <> 'active' then raise exception 'This gift card has been cancelled'; end if;
  if _card.expires_on is not null and _card.expires_on < current_date then
    raise exception 'This gift card expired on %', _card.expires_on;
  end if;
  if _amount is null or _amount <= 0 then raise exception 'Enter an amount above 0'; end if;
  if round(_amount, 2) > _card.balance then raise exception 'Only % left on this card', _card.balance; end if;
  update public.gift_cards set balance = balance - round(_amount, 2) where id = _card.id returning * into _card;
  insert into public.gift_card_events(card_id, account_id, restaurant_id, kind, amount, bill_no, by_user)
  values (_card.id, _acc, _restaurant, 'redeem', round(_amount, 2), nullif(trim(_bill_no), ''), auth.uid());
  return _card;
end $$;
revoke all on function public.redeem_gift_card(uuid, text, numeric, text) from public, anon;
grant execute on function public.redeem_gift_card(uuid, text, numeric, text) to authenticated, service_role;

-- A manager can still adjust points and priority, but only an owner can set a standing discount.
create or replace function public.guard_customer_points_adjustment()
returns trigger language plpgsql set search_path = public as $$
declare key text; keys text[];
begin
  if new.kind <> 'customer' or auth.uid() is null then return new; end if;
  if public.has_restaurant_role(new.restaurant_id, auth.uid(), array['owner']::public.restaurant_role[]) then
    return new;
  elsif public.has_restaurant_role(new.restaurant_id, auth.uid(), array['manager']::public.restaurant_role[]) then
    keys := array['pointsAdjustment', 'discountPct'];
  else
    keys := array['pointsAdjustment', 'discountPct', 'priority'];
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

-- The retired rotating void-code endpoints are not used by any screen and are not callable.
revoke all on function public.verify_void_approval_code(uuid, text, text) from public, anon, authenticated;
revoke all on function public.get_void_approval_code() from public, anon, authenticated;
revoke all on function public.setup_void_approval_code() from public, anon, authenticated;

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
create function public.verify_guest_order_payment(_id uuid, _approval uuid default null)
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
