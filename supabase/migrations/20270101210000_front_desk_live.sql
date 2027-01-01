-- Front Desk live sync (owner, 1 Jan 2027): OTA and website bookings the moment ZimmerStack has them,
-- and the free rooms checked every minute (the only live sign of a booking typed in at ZimmerStack's own
-- desk: it sends no message for those). Written by the edge function front-desk-sync, read by the owner,
-- managers and Reception. A guest's mobile is kept apart (front_desk_phones), for the stay only, so the
-- restaurant never asks an in-house guest for it twice. No email is kept.
create table if not exists public.front_desk_sync (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  hotel_id integer not null unique,
  last_sequence bigint not null default 0,
  checked_at timestamptz,
  error text
);
create table if not exists public.front_desk_free (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  free jsonb not null,            -- {"<room type id>": {"2027-01-01": 3}}
  base jsonb,                     -- the same counts when the last full board was saved
  changed_at timestamptz not null default now()
);
create table if not exists public.front_desk_bookings (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  booking_id bigint not null,
  version integer not null default 0,
  guest text not null,
  via text not null,
  arrives date not null,
  leaves date not null,
  rooms jsonb not null,           -- [[room type id, arrives, leaves], …], one per room or bed
  state text not null check (state in ('due', 'in', 'out', 'gone')),
  balance numeric,
  total numeric,
  booked_at timestamptz not null,
  changed_at timestamptz not null,
  primary key (restaurant_id, booking_id)
);


-- Saves bookings, newest state wins: messages can arrive twice or out of order.
create or replace function public.front_desk_take(_restaurant uuid, _rows jsonb)
returns integer language plpgsql set search_path = public as $$
declare n integer; cutoff date := (now() at time zone 'Asia/Kolkata')::date - 2;
begin
  insert into front_desk_bookings as b
  select _restaurant, r.booking_id, r.version, r.guest, r.via, r.arrives, r.leaves, r.rooms, r.state, r.balance, r.total, r.booked_at, r.changed_at
  from (
    select distinct on (x.booking_id) x.* from jsonb_to_recordset(_rows) as x(
      booking_id bigint, version integer, guest text, via text, arrives date, leaves date, rooms jsonb,
      state text, balance numeric, total numeric, booked_at timestamptz, changed_at timestamptz)
    order by x.booking_id, x.version desc, x.changed_at desc
  ) r
  where r.leaves >= cutoff
    or exists (select 1 from front_desk_bookings e where e.restaurant_id = _restaurant and e.booking_id = r.booking_id)
  on conflict (restaurant_id, booking_id) do update set
    version = excluded.version, guest = excluded.guest, via = excluded.via, arrives = excluded.arrives,
    leaves = excluded.leaves, rooms = excluded.rooms, state = excluded.state, balance = excluded.balance,
    total = excluded.total, booked_at = excluded.booked_at, changed_at = excluded.changed_at
  where (excluded.version, excluded.changed_at) > (b.version, b.changed_at);
  get diagnostics n = row_count;
  insert into front_desk_phones as p (restaurant_id, booking_id, phone, source)
  select distinct on (x.booking_id) _restaurant, x.booking_id, x.phone, 'zimmerstack'
    from jsonb_to_recordset(_rows) as x(booking_id bigint, version integer, leaves date, state text, phone text)
    where x.phone ~ '^[6-9][0-9]{9}$' and x.state in ('due', 'in') and x.leaves >= cutoff
    order by x.booking_id, x.version desc
  on conflict (restaurant_id, booking_id) do update set phone = excluded.phone where p.source = 'zimmerstack';
  delete from front_desk_bookings where restaurant_id = _restaurant and leaves < cutoff - 5;
  return n;
end $$;

-- Saves the free rooms only when a count really changed, so screens are not woken for nothing.
create or replace function public.front_desk_free_save(_restaurant uuid, _free jsonb)
returns boolean language plpgsql set search_path = public as $$
begin
  insert into front_desk_free as f (restaurant_id, free) values (_restaurant, _free)
    on conflict (restaurant_id) do update set free = excluded.free, changed_at = now()
    where f.free is distinct from excluded.free;
  return found;
end $$;

-- Every stay as ZimmerStack's desk has it, one row per room or bed, 90 days back and as far ahead as
-- there are bookings. Replaces the one-board-a-day table front_desk_boards (kept, no longer read).
create table if not exists public.front_desk_house (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  hotel text not null,
  types jsonb not null,           -- [{id, name, sold: room|bed, rooms: []}]
  closed jsonb not null default '{}',  -- {"9A": "2031-03-31"}: out of use until that day
  states jsonb not null default '{}',  -- {"5F": "needs cleaning"}: rooms that are neither ready nor occupied
  read_at timestamptz not null    -- when ZimmerStack was last read in full
);
-- Mobiles of guests in house or on the way: from ZimmerStack's OTA and website bookings where the owner
-- lets it send them, or typed once at the restaurant. No screen reads this table: only front_desk_rooms.
create table if not exists public.front_desk_phones (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  booking_id bigint not null,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  source text not null check (source in ('zimmerstack', 'desk')),
  primary key (restaurant_id, booking_id)
);
alter table public.front_desk_phones enable row level security;
revoke all on public.front_desk_phones from public, anon, authenticated;
grant all on public.front_desk_phones to service_role;
create table if not exists public.front_desk_stays (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  booking_id bigint not null,
  arrives date not null,
  room text not null,             -- "4A", or "?<type name>#1" while no room is given
  leaves date not null,
  guest text not null,
  via text not null,
  state text not null check (state in ('due', 'in', 'out')),
  balance numeric not null default 0,  -- of the whole booking
  primary key (restaurant_id, booking_id, arrives, room)
);
create index if not exists front_desk_stays_days on public.front_desk_stays (restaurant_id, leaves, arrives);

do $$
declare t text;
begin
  foreach t in array array['front_desk_sync', 'front_desk_free', 'front_desk_bookings', 'front_desk_house', 'front_desk_stays'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists front_desk_read on public.%I', t);
    execute format($p$create policy front_desk_read on public.%I for select to authenticated using (
      restaurant_id in (select public.readable_restaurant_ids())
      and public.has_restaurant_role(restaurant_id, (select auth.uid()), array['owner', 'manager', 'cashier']::public.restaurant_role[])
    )$p$, t);
  end loop;
  foreach t in array array['front_desk_free', 'front_desk_bookings', 'front_desk_house'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- What changed since the last reading, packed by scripts/front-desk-sync.py. The checksum refuses a
-- payload that changed on the way.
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
  insert into front_desk_stays
  select _restaurant, (x->>0)::bigint, (x->>3)::date, r, (x->>4)::date, x->>1, x->>6, x->>5, (x->>7)::numeric
    from jsonb_array_elements(b->'put') x, jsonb_array_elements_text(x->2) r
    on conflict (restaurant_id, booking_id, arrives, room) do update set
      leaves = excluded.leaves, guest = excluded.guest, via = excluded.via, state = excluded.state, balance = excluded.balance;
  get diagnostics n = row_count;
  delete from front_desk_stays where restaurant_id = _restaurant and leaves < (now() at time zone 'Asia/Kolkata')::date - 92;
  -- A mobile goes two days after its guest, and with a cancelled booking.
  delete from front_desk_phones p where p.restaurant_id = _restaurant and not exists (
    select 1 from front_desk_stays s where s.restaurant_id = _restaurant and s.booking_id = p.booking_id and s.leaves >= (now() at time zone 'Asia/Kolkata')::date - 2)
    and not exists (select 1 from front_desk_bookings f where f.restaurant_id = _restaurant and f.booking_id = p.booking_id and f.state <> 'gone' and f.leaves >= (now() at time zone 'Asia/Kolkata')::date - 2);
  -- The free rooms this reading goes with: later differences are bookings made at ZimmerStack's desk.
  update front_desk_free set base = free where restaurant_id = _restaurant;
  return 'saved ' || n || ', removed ' || d;
end $$;

-- All a screen needs in one answer. Runs as the caller, so the policies above decide who sees what.
create or replace function public.front_desk_read(_restaurant uuid, _from date, _to date)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'house', (select jsonb_build_object('hotel', hotel, 'types', types, 'closed', closed, 'states', states, 'read_at', read_at) from front_desk_house where restaurant_id = _restaurant),
    'stays', coalesce((select jsonb_agg(jsonb_build_array(booking_id, guest, rooms, arrives, leaves, state, via, balance) order by arrives, booking_id)
      from (select booking_id, guest, jsonb_agg(room order by room) rooms, arrives, leaves, state, via, balance
            from front_desk_stays where restaurant_id = _restaurant and arrives <= _to and leaves >= _from
            group by booking_id, guest, arrives, leaves, state, via, balance) g), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(to_jsonb(x) - 'restaurant_id') from front_desk_bookings x where restaurant_id = _restaurant), '[]'::jsonb),
    'free', (select free from front_desk_free where restaurant_id = _restaurant),
    'base', (select base from front_desk_free where restaurant_id = _restaurant),
    'checked_at', (select checked_at from front_desk_sync where restaurant_id = _restaurant))
$$;

-- Who is in each room or bed now, for a restaurant order: name, mobile if known, until when. Somebody
-- due today with a bed given counts too: check-ins reach this table with the next full update.
-- Everyone who takes orders may ask; the calendar itself stays with the owner, managers and Reception.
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
      order by s.room, (s.state = 'in') desc, s.arrives desc) r
    left join front_desk_phones p on p.restaurant_id = _restaurant and p.booking_id = r.booking_id), '[]'::jsonb);
end $$;
-- A mobile typed on a room's bill is kept for the whole stay, whichever of the booking's beds orders next.
create or replace function public.front_desk_phone_save(_restaurant uuid, _booking bigint, _phone text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _restaurant not in (select readable_restaurant_ids())
    or not has_restaurant_role(_restaurant, (select auth.uid()), array['owner', 'manager', 'cashier', 'captain']::restaurant_role[]) then
    raise exception 'Not allowed';
  end if;
  if _phone !~ '^[6-9][0-9]{9}$' then raise exception 'Not a mobile number'; end if;
  if not exists (select 1 from front_desk_stays where restaurant_id = _restaurant and booking_id = _booking
      and leaves >= (now() at time zone 'Asia/Kolkata')::date and state in ('in', 'due')) then
    raise exception 'No such guest in house';
  end if;
  insert into front_desk_phones values (_restaurant, _booking, _phone, 'desk')
    on conflict (restaurant_id, booking_id) do update set phone = excluded.phone, source = 'desk';
end $$;

-- The key the schedule sends; kept only in the vault.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'front_desk_cron_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'front_desk_cron_key', 'Front Desk: key the cron job sends to the front-desk-sync edge function');
  end if;
end $$;
create or replace function public.front_desk_key_ok(_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(_key, '') <> '' and exists (
    select 1 from vault.decrypted_secrets where name = 'front_desk_cron_key' and decrypted_secret = _key);
$$;

revoke all on function public.front_desk_take(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.front_desk_free_save(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.front_desk_put(uuid, text, text) from public, anon, authenticated;
revoke all on function public.front_desk_read(uuid, date, date) from public, anon;
revoke all on function public.front_desk_key_ok(text) from public, anon, authenticated;
grant execute on function public.front_desk_take(uuid, jsonb) to service_role;
grant execute on function public.front_desk_free_save(uuid, jsonb) to service_role;
grant execute on function public.front_desk_key_ok(text) to service_role;
grant execute on function public.front_desk_put(uuid, text, text) to service_role;
revoke all on function public.front_desk_rooms(uuid) from public, anon;
revoke all on function public.front_desk_phone_save(uuid, bigint, text) from public, anon;
grant execute on function public.front_desk_rooms(uuid) to authenticated;
grant execute on function public.front_desk_phone_save(uuid, bigint, text) to authenticated;
grant execute on function public.front_desk_read(uuid, date, date) to authenticated, service_role;

-- XTSY Travellers Hostel (ZimmerStack hotel 295) belongs to the TAB Bistro outlet.
insert into public.front_desk_sync (restaurant_id, hotel_id)
select id, 295 from public.restaurants where id = '66c66ac4-efce-492b-b709-1c2b38d9cd78'
on conflict do nothing;

do $$
begin
  perform cron.unschedule(jobname) from cron.job where jobname in ('front-desk-sync', 'front-desk-tidy');
  perform cron.schedule('front-desk-sync', '* * * * *', $job$
    select net.http_post(
      url := 'https://wxwqandzadyzpnfqrimv.supabase.co/functions/v1/front-desk-sync',
      headers := jsonb_build_object('content-type', 'application/json',
        'x-front-desk-key', (select decrypted_secret from vault.decrypted_secrets where name = 'front_desk_cron_key')),
      body := '{}'::jsonb,
      timeout_milliseconds := 50000);
  $job$);
  -- A job every minute leaves 1,440 log lines a day: keep three days.
  perform cron.schedule('front-desk-tidy', '17 22 * * *', $job$
    delete from cron.job_run_details where end_time < now() - interval '3 days';
  $job$);
end $$;
