-- How many people stay in each private room (owner, 2 Jan 2027, 1:17 pm), from the PMS's booking; a dormitory bed
-- is one guest. Comes with the full update as "people" in the payload of scripts/front-desk-sync.py.
alter table public.front_desk_stays add column if not exists guests smallint check (guests between 1 and 40);

create or replace function public.front_desk_put(_restaurant uuid, _payload text, _md5 text)
returns text language plpgsql set search_path = public as $$
declare b jsonb; n integer; d integer;
begin
  if md5(_payload) is distinct from _md5 then raise exception 'The payload changed on the way: make it again and send it unchanged'; end if;
  b := _payload::jsonb;
  if (b->>'v') is distinct from '3' or jsonb_typeof(b->'put') is distinct from 'array' or jsonb_typeof(b->'drop') is distinct from 'array' then
    raise exception 'Not a front desk payload';
  end if;
  insert into front_desk_house as h values (_restaurant, b->>'hotel', b->'types', b->'closed', coalesce(b->'states', '{}'), (b->>'read')::timestamptz)
    on conflict (restaurant_id) do update set hotel = excluded.hotel, types = excluded.types, closed = excluded.closed, states = excluded.states, read_at = excluded.read_at
    where h.read_at <= excluded.read_at;
  if not found then raise exception 'A newer reading is already saved'; end if;
  delete from front_desk_stays s using jsonb_array_elements(b->'drop') x
    where s.restaurant_id = _restaurant and s.booking_id = (x->>0)::bigint and s.arrives = (x->>1)::date and s.room = x->>2;
  get diagnostics d = row_count;
  insert into front_desk_stays as s (restaurant_id, booking_id, arrives, room, leaves, guest, via, state, balance)
  select _restaurant, (x->>0)::bigint, (x->>3)::date, r, (x->>4)::date, x->>1, x->>6, x->>5, (x->>7)::numeric
    from jsonb_array_elements(b->'put') x, jsonb_array_elements_text(x->2) r
    on conflict (restaurant_id, booking_id, arrives, room) do update set
      leaves = excluded.leaves, guest = excluded.guest, via = excluded.via, state = excluded.state, balance = excluded.balance,
      -- a check-in or check-out taken back in the PMS takes its time along
      in_at = case when excluded.state <> 'due' then s.in_at end, out_at = case when excluded.state = 'out' then s.out_at end;
  get diagnostics n = row_count;
  update front_desk_stays s set in_at = (x->>3)::timestamptz, out_at = (x->>4)::timestamptz
    from jsonb_array_elements(case when jsonb_typeof(b->'times') = 'array' then b->'times' else '[]' end) x
    where s.restaurant_id = _restaurant and s.booking_id = (x->>0)::bigint and s.arrives = (x->>1)::date and s.room = x->>2;
  update front_desk_stays s set guests = (x->>3)::smallint
    from jsonb_array_elements(case when jsonb_typeof(b->'people') = 'array' then b->'people' else '[]' end) x
    where s.restaurant_id = _restaurant and s.booking_id = (x->>0)::bigint and s.arrives = (x->>1)::date and s.room = x->>2;
  delete from front_desk_stays where restaurant_id = _restaurant and leaves < (now() at time zone 'Asia/Kolkata')::date - 92;
  -- A mobile goes two days after its guest, and with a cancelled booking.
  delete from front_desk_phones p where p.restaurant_id = _restaurant and not exists (
    select 1 from front_desk_stays s where s.restaurant_id = _restaurant and s.booking_id = p.booking_id and s.leaves >= (now() at time zone 'Asia/Kolkata')::date - 2)
    and not exists (select 1 from front_desk_bookings f where f.restaurant_id = _restaurant and f.booking_id = p.booking_id and f.state <> 'gone' and f.leaves >= (now() at time zone 'Asia/Kolkata')::date - 2);
  -- The free rooms this reading goes with: later differences are bookings made at ZimmerStack's desk.
  update front_desk_free set base = free where restaurant_id = _restaurant;
  return 'saved ' || n || ', removed ' || d;
end $$;

create or replace function public.front_desk_read(_restaurant uuid, _from date, _to date)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'house', (select jsonb_build_object('hotel', hotel, 'types', types, 'closed', closed, 'states', states, 'read_at', read_at) from front_desk_house where restaurant_id = _restaurant),
    'stays', coalesce((select jsonb_agg(jsonb_build_array(booking_id, guest, rooms, arrives, leaves, state, via, balance, in_at, out_at, people) order by arrives, booking_id)
      from (select booking_id, guest, jsonb_agg(room order by room) rooms, arrives, leaves, state, via, balance, min(in_at) in_at, max(out_at) out_at, jsonb_object_agg(room, guests) filter (where guests is not null) people
            from front_desk_stays where restaurant_id = _restaurant and arrives <= _to and leaves >= _from
            group by booking_id, guest, arrives, leaves, state, via, balance) g), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(to_jsonb(x) - 'restaurant_id') from front_desk_bookings x where restaurant_id = _restaurant), '[]'::jsonb),
    'free', (select free from front_desk_free where restaurant_id = _restaurant),
    'base', (select base from front_desk_free where restaurant_id = _restaurant),
    'checked_at', (select checked_at from front_desk_sync where restaurant_id = _restaurant))
$$;
