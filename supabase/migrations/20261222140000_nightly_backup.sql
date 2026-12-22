-- Nightly database backup into Supabase Storage (owner, 22 Dec 2026).
-- The database is on the free plan, which keeps no restorable backups. Every night the
-- edge function `nightly-backup` saves each public table (and the sign-in list, without
-- passwords) as gzipped JSON into the private bucket `db-backups/<YYYY-MM-DD>/` and keeps
-- 14 days. Only the service role can use the bucket and the functions below.
-- This guards against mistakes (a bad delete, a broken sync). It is in the same project,
-- so it does NOT guard against losing the project itself: download a copy now and then.

create extension if not exists pg_cron;
create extension if not exists pg_net;

insert into storage.buckets (id, name, public, file_size_limit)
values ('db-backups', 'db-backups', false, 52428800)
on conflict (id) do update set public = false;
-- No storage policies for db-backups: anon and signed-in users can't list or read it.

-- The key the schedule sends; kept only in the vault, never in the repo.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'backup_cron_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'backup_cron_key', 'Nightly backup: key the cron job sends to the nightly-backup edge function');
  end if;
end $$;

create or replace function public.backup_key_ok(_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(_key, '') <> '' and exists (
    select 1 from vault.decrypted_secrets where name = 'backup_cron_key' and decrypted_secret = _key);
$$;

create or replace function public.backup_tables()
returns setof text language sql stable security definer set search_path = public as $$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' order by 1;
$$;

create or replace function public.backup_table_json(_table text)
returns json language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not exists (select 1 from public.backup_tables() t where t = _table) then
    raise exception 'not a public table: %', _table;
  end if;
  execute format('select coalesce(json_agg(t), ''[]''::json) from public.%I t', _table) into r;
  return r;
end $$;

-- Sign-in list without password hashes: after a restore, passwords are reset from the console.
create or replace function public.backup_auth_users()
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', u.id, 'email', u.email, 'created_at', u.created_at, 'email_confirmed_at', u.email_confirmed_at,
    'banned_until', u.banned_until, 'raw_user_meta_data', u.raw_user_meta_data, 'raw_app_meta_data', u.raw_app_meta_data)), '[]'::json)
  from auth.users u;
$$;

revoke all on function public.backup_key_ok(text) from public, anon, authenticated;
revoke all on function public.backup_tables() from public, anon, authenticated;
revoke all on function public.backup_table_json(text) from public, anon, authenticated;
revoke all on function public.backup_auth_users() from public, anon, authenticated;
grant execute on function public.backup_key_ok(text) to service_role;
grant execute on function public.backup_tables() to service_role;
grant execute on function public.backup_table_json(text) to service_role;
grant execute on function public.backup_auth_users() to service_role;

-- 4:30 am India time (23:00 UTC), after the latest closes and before the 6 am business day.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'nightly-backup') then
    perform cron.unschedule('nightly-backup');
  end if;
  perform cron.schedule('nightly-backup', '0 23 * * *', $job$
    select net.http_post(
      url := 'https://wxwqandzadyzpnfqrimv.supabase.co/functions/v1/nightly-backup',
      headers := jsonb_build_object('content-type', 'application/json',
        'x-backup-key', (select decrypted_secret from vault.decrypted_secrets where name = 'backup_cron_key')),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000);
  $job$);
end $$;
