-- Front Desk live sync (owner, 1 Jan 2027): OTA and website bookings the moment ZimmerStack has them,
-- and the free rooms checked every minute (the only live sign of a booking typed in at ZimmerStack's own
-- desk: it sends no message for those). Written by the edge function front-desk-sync, read by the owner,
-- managers and Reception. No phone number or email is kept.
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

do $$
declare t text;
begin
  foreach t in array array['front_desk_sync', 'front_desk_free', 'front_desk_bookings'] loop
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
  foreach t in array array['front_desk_free', 'front_desk_bookings'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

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

-- A full board also marks the free rooms it goes with: later differences are bookings made at the desk.
create or replace function public.front_desk_mark_base()
returns trigger language plpgsql set search_path = public as $$
begin
  update front_desk_free set base = free where restaurant_id = new.restaurant_id;
  return null;
end $$;
drop trigger if exists front_desk_mark_base on public.front_desk_boards;
create trigger front_desk_mark_base after insert or update on public.front_desk_boards
  for each row execute function public.front_desk_mark_base();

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
revoke all on function public.front_desk_mark_base() from public, anon, authenticated;
revoke all on function public.front_desk_key_ok(text) from public, anon, authenticated;
grant execute on function public.front_desk_take(uuid, jsonb) to service_role;
grant execute on function public.front_desk_free_save(uuid, jsonb) to service_role;
grant execute on function public.front_desk_key_ok(text) to service_role;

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
