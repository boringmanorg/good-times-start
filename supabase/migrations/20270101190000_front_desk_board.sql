-- Front Desk (owner, 1 Jan 2027): one board a day for an outlet with rooms, written at 7 am by XTSY's
-- daily job from the hotel's own system (ZimmerStack). Read-only for staff. Holds guest names and
-- balances, so only the owner, managers and Reception read it, and it is kept for 7 days.
create table if not exists public.front_desk_boards (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  day date not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (restaurant_id, day)
);
alter table public.front_desk_boards enable row level security;
revoke all on public.front_desk_boards from public, anon, authenticated;
grant select on public.front_desk_boards to authenticated;
grant all on public.front_desk_boards to service_role;
drop policy if exists front_desk_read on public.front_desk_boards;
create policy front_desk_read on public.front_desk_boards for select to authenticated using (
  restaurant_id in (select public.readable_restaurant_ids())
  and public.has_restaurant_role(restaurant_id, (select auth.uid()), array['owner', 'manager', 'cashier']::public.restaurant_role[])
);

-- The daily job's only way in. The checksum refuses a board that changed on the way.
create or replace function public.front_desk_save(_restaurant uuid, _payload text, _md5 text)
returns text language plpgsql set search_path = public as $$
declare b jsonb; d date;
begin
  if md5(_payload) is distinct from _md5 then raise exception 'The board changed on the way: make it again and send it unchanged'; end if;
  b := _payload::jsonb;
  if (b->>'v') is distinct from '1' or jsonb_typeof(b->'stays') is distinct from 'array' or jsonb_typeof(b->'nights') is distinct from 'array' then
    raise exception 'Not a front desk board';
  end if;
  d := (b->>'day')::date;
  if d is distinct from (now() at time zone 'Asia/Kolkata')::date then raise exception 'The board must be for today'; end if;
  insert into front_desk_boards (restaurant_id, day, payload, updated_at) values (_restaurant, d, b, now())
    on conflict (restaurant_id, day) do update set payload = excluded.payload, updated_at = now();
  delete from front_desk_boards where restaurant_id = _restaurant and day < d - 7;
  return 'saved ' || d || ', ' || jsonb_array_length(b->'stays') || ' bookings';
end $$;
revoke all on function public.front_desk_save(uuid, text, text) from public, anon, authenticated;
grant execute on function public.front_desk_save(uuid, text, text) to service_role;
