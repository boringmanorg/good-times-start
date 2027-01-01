-- Refresh on the Front Desk asks ZimmerStack itself (owner, 1 Jan 2027, 10 pm): OTA and website
-- bookings at once, and a full reading started on the spot. `routine` is the full update's id at Claude;
-- its token is a secret of the edge function, never here.
alter table public.front_desk_sync add column if not exists routine text;
alter table public.front_desk_sync add column if not exists asked_at timestamptz;
update public.front_desk_sync set routine = 'trig_01U6xjzUcaXfj67sP8WYpLKG' where hotel_id = 295;

-- May a full reading start now? Hands out the id at most once in three minutes, however many screens
-- ask, and not within a minute of a reading that just ended.
create or replace function public.front_desk_ask(_restaurant uuid)
returns text language sql set search_path = public as $$
  update front_desk_sync s set asked_at = now()
    where s.restaurant_id = _restaurant and s.routine is not null
      and (s.asked_at is null or s.asked_at < now() - interval '3 minutes')
      and not exists (select 1 from front_desk_house h where h.restaurant_id = s.restaurant_id and h.read_at > now() - interval '1 minute')
    returning s.routine;
$$;
revoke all on function public.front_desk_ask(uuid) from public, anon, authenticated;
grant execute on function public.front_desk_ask(uuid) to service_role;

-- A cancelled booking leaves the restaurant's rooms at once, like the calendar.
create or replace function public.front_desk_rooms(_restaurant uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if _restaurant not in (select readable_restaurant_ids())
    or not has_restaurant_role(_restaurant, (select auth.uid()), array['owner', 'manager', 'cashier', 'captain']::restaurant_role[]) then
    raise exception 'Not allowed';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('room', r.room, 'booking', r.booking_id, 'guest', r.guest,
      'phone', p.phone, 'leaves', r.leaves, 'state', r.state) order by r.room)
    from (select distinct on (s.room) s.* from front_desk_stays s
      where s.restaurant_id = _restaurant and s.arrives <= today and s.state in ('in', 'due') and s.room not like '?%'
        and (s.leaves > today or (s.leaves = today and s.state = 'in'))
        and not exists (select 1 from front_desk_bookings f join front_desk_house h using (restaurant_id)
          where f.restaurant_id = s.restaurant_id and f.booking_id = s.booking_id and f.state in ('gone', 'out') and f.changed_at > h.read_at)
      order by s.room, (s.state = 'in') desc, s.arrives desc) r
    left join front_desk_phones p on p.restaurant_id = _restaurant and p.booking_id = r.booking_id), '[]'::jsonb);
end $$;
