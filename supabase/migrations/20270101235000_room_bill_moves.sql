-- Restaurant bills follow an in-house guest to a new room (owner, 1 Jan 2027, 11:12 pm). The move is done
-- by a counter that is online; this table makes sure only one of them does it, checks it against
-- ZimmerStack's latest reading, and keeps the log: who, which bill, from which room to which.
create table if not exists public.front_desk_moves (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_uid text not null,
  bill_no text,
  total numeric not null,
  booking_id bigint not null,
  guest text not null,
  from_room text not null,
  to_room text not null,
  how text not null check (how in ('auto', 'chosen', 'joined')),
  user_id uuid,
  read_at timestamptz not null,   -- the ZimmerStack reading that showed the new room
  claimed_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists front_desk_moves_recent on public.front_desk_moves (restaurant_id, claimed_at desc);
-- One move of a bill at a time.
create unique index if not exists front_desk_moves_open on public.front_desk_moves (restaurant_id, order_uid) where done_at is null;
alter table public.front_desk_moves enable row level security;
revoke all on public.front_desk_moves from public, anon, authenticated;
grant select on public.front_desk_moves to authenticated;
grant all on public.front_desk_moves to service_role;
drop policy if exists front_desk_read on public.front_desk_moves;
create policy front_desk_read on public.front_desk_moves for select to authenticated using (
  done_at is not null and restaurant_id in (select public.readable_restaurant_ids())
  and public.has_restaurant_role(restaurant_id, (select auth.uid()), array['owner', 'manager', 'cashier']::public.restaurant_role[]));

-- May this counter move this bill now? Null when another one is at it, or when the cloud's own copies of
-- the bill and of the guest's rooms don't agree with the move.
create or replace function public.front_desk_move_claim(_restaurant uuid, _order text, _booking bigint, _from text, _to text, _how text)
returns uuid language plpgsql security definer set search_path = public as $$
declare o jsonb; g text; r timestamptz; n uuid;
begin
  if _restaurant not in (select readable_restaurant_ids())
    or not has_restaurant_role(_restaurant, (select auth.uid()), array['owner', 'manager', 'cashier']::restaurant_role[]) then
    raise exception 'Not allowed';
  end if;
  select payload into o from restaurant_records
    where restaurant_id = _restaurant and kind = 'order' and not deleted and payload->>'uid' = _order;
  if o is null or o->>'status' is distinct from 'held' or o->>'tableLabel' is distinct from 'Room ' || _from
    or (o->'stay'->>'booking')::bigint is distinct from _booking then return null; end if;
  select s.guest into g from front_desk_stays s where s.restaurant_id = _restaurant and s.booking_id = _booking and s.room = _to and s.state = 'in' limit 1;
  if g is null or exists (select 1 from front_desk_stays s where s.restaurant_id = _restaurant and s.booking_id = _booking and s.room = _from and s.state = 'in') then return null; end if;
  select read_at into r from front_desk_house where restaurant_id = _restaurant;
  -- A counter that closed in the middle doesn't block the bill for ever.
  delete from front_desk_moves where restaurant_id = _restaurant and order_uid = _order and done_at is null and claimed_at < now() - interval '2 minutes';
  delete from front_desk_moves where restaurant_id = _restaurant and claimed_at < now() - interval '92 days';
  insert into front_desk_moves (restaurant_id, order_uid, bill_no, total, booking_id, guest, from_room, to_room, how, user_id, read_at)
    values (_restaurant, _order, nullif(o->>'billNo', ''), coalesce((o->>'total')::numeric, 0), _booking, g, _from, _to, _how, auth.uid(), r)
    on conflict do nothing returning id into n;
  return n;
end $$;
-- The counter says how it went; a move that failed leaves no line in the log.
create or replace function public.front_desk_move_done(_id uuid, _ok boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _ok then update front_desk_moves set done_at = now() where id = _id and done_at is null and user_id = auth.uid();
  else delete from front_desk_moves where id = _id and done_at is null and user_id = auth.uid(); end if;
end $$;
revoke all on function public.front_desk_move_claim(uuid, text, bigint, text, text, text) from public, anon;
revoke all on function public.front_desk_move_done(uuid, boolean) from public, anon;
grant execute on function public.front_desk_move_claim(uuid, text, bigint, text, text, text) to authenticated;
grant execute on function public.front_desk_move_done(uuid, boolean) to authenticated;
