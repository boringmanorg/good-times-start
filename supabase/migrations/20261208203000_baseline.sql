-- Baseline for moving XTSY POS to its own Supabase project (9 Dec 2026).
-- Written from the live database catalogue: tables, functions, guards, triggers, row security, privileges.
-- Holds no restaurant data. Data is copied afterwards by scripts/copy-to-own-supabase.py through
-- public._migration_import, and public._migration_finish() then adds the sign-up trigger and removes both helpers.

-- ===== guard =====
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='restaurant_records') THEN
    RAISE EXCEPTION 'This database already has the POS structure; the baseline is only for an empty project.';
  END IF;
END $$;
SET check_function_bodies = off;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

-- ===== enums =====
CREATE TYPE public.app_role AS ENUM ('owner', 'staff');
CREATE TYPE public.restaurant_role AS ENUM ('owner', 'manager', 'cashier', 'captain', 'kitchen');

-- ===== sequences =====
CREATE SEQUENCE public.account_events_id_seq AS bigint INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807 START 1 CACHE 1;
CREATE SEQUENCE public.restaurant_audit_log_id_seq AS bigint INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807 START 1 CACHE 1;

-- ===== tables =====
CREATE TABLE public.account_events (
  id bigint DEFAULT nextval('public.account_events_id_seq'::regclass) NOT NULL,
  account_id uuid,
  kind text NOT NULL,
  detail jsonb DEFAULT '{}'::jsonb NOT NULL,
  amount numeric,
  by_user uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.accounts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  owner_id uuid,
  plan_id text DEFAULT 'trial'::text NOT NULL,
  status text DEFAULT 'trialing'::text NOT NULL,
  trial_ends_at timestamp with time zone DEFAULT (now() + '14 days'::interval),
  paid_until timestamp with time zone,
  billing_email text DEFAULT ''::text NOT NULL,
  billing_phone text DEFAULT ''::text NOT NULL,
  billing_gstin text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  complimentary boolean DEFAULT false NOT NULL,
  seat_overrides jsonb DEFAULT '{}'::jsonb NOT NULL,
  feature_overrides jsonb DEFAULT '{}'::jsonb NOT NULL,
  custom_price integer,
  custom_included_rooms integer,
  custom_extra_room_price integer,
  price_note text,
  price_set_at timestamp with time zone
);
CREATE TABLE public.admin_code_uses (
  restaurant_id uuid NOT NULL,
  step bigint NOT NULL,
  used_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.bill_payments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL,
  order_uid text NOT NULL,
  payment_key text NOT NULL,
  mode text NOT NULL,
  amount numeric NOT NULL,
  settled_at timestamp with time zone,
  recorded_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.cloud_orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  bill_no text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.counter_numbering (
  restaurant_id uuid NOT NULL,
  source_series text NOT NULL,
  series text NOT NULL,
  financial_year text NOT NULL,
  last_sequence integer DEFAULT 0 NOT NULL,
  retained_uid text,
  reset_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.counter_print_jobs (
  id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  requested_by uuid NOT NULL,
  target_device text NOT NULL,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  claimed_at timestamp with time zone,
  dispatched_at timestamp with time zone
);
CREATE TABLE public.counter_print_routes (
  restaurant_id uuid NOT NULL,
  device_id text NOT NULL,
  configured_by uuid NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.gift_card_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  card_id uuid NOT NULL,
  account_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  kind text NOT NULL,
  amount numeric(12,2) DEFAULT 0 NOT NULL,
  bill_no text,
  by_user uuid,
  at timestamp with time zone DEFAULT now() NOT NULL,
  order_uid text,
  pay_mode text,
  pay_ref text
);
CREATE TABLE public.gift_cards (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  account_id uuid NOT NULL,
  code text NOT NULL,
  initial_amount numeric(12,2) NOT NULL,
  balance numeric(12,2) NOT NULL,
  issued_restaurant_id uuid NOT NULL,
  guest_name text,
  guest_phone text,
  expires_on date,
  status text DEFAULT 'active'::text NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  confirmed_by uuid,
  confirmed_at timestamp with time zone
);
CREATE TABLE public.guest_orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL,
  code text NOT NULL,
  channel text NOT NULL,
  table_id text,
  table_label text,
  customer_name text DEFAULT ''::text NOT NULL,
  customer_phone text DEFAULT ''::text NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  pickup_at timestamp with time zone,
  lines jsonb NOT NULL,
  subtotal numeric DEFAULT 0 NOT NULL,
  payment text DEFAULT 'counter'::text NOT NULL,
  upi_ref text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'new'::text NOT NULL,
  reason text DEFAULT ''::text NOT NULL,
  order_uid text,
  bill_no text,
  handled_by text DEFAULT ''::text NOT NULL,
  token uuid DEFAULT gen_random_uuid() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  whatsapp_opt_in boolean DEFAULT false NOT NULL,
  opt_in_at timestamp with time zone,
  source text DEFAULT ''::text NOT NULL,
  qr_no bigint,
  order_type text,
  delivery_address text,
  delivery_landmark text,
  pay_state text DEFAULT 'none'::text NOT NULL,
  pay_proof text,
  paid_at timestamp with time zone,
  confirmed_at timestamp with time zone,
  platform text,
  external_id text,
  is_test boolean DEFAULT false NOT NULL,
  ready_notified_at timestamp with time zone
);
CREATE TABLE public.guest_reservations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL,
  request_id uuid NOT NULL,
  token uuid DEFAULT gen_random_uuid() NOT NULL,
  table_id text,
  table_label text,
  section text DEFAULT ''::text,
  guest_name text NOT NULL,
  guest_phone text NOT NULL,
  party_size integer NOT NULL,
  arrival_at timestamp with time zone NOT NULL,
  end_at timestamp with time zone NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  note text
);
CREATE TABLE public.inventory_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  name text NOT NULL,
  unit text DEFAULT 'units'::text NOT NULL,
  quantity numeric DEFAULT 0 NOT NULL,
  low_stock_threshold numeric DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  menu_item_id text
);
CREATE TABLE public.kot_submission_tickets (
  restaurant_id uuid NOT NULL,
  submission_id text NOT NULL,
  station text NOT NULL,
  ticket_kind text DEFAULT 'new'::text NOT NULL,
  record_id text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.marketing_campaigns (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL,
  name text NOT NULL,
  message text DEFAULT ''::text NOT NULL,
  audience text DEFAULT 'all'::text NOT NULL,
  mode text DEFAULT 'manual'::text NOT NULL,
  template text DEFAULT ''::text NOT NULL,
  recipients integer DEFAULT 0 NOT NULL,
  sent integer DEFAULT 0 NOT NULL,
  failed integer DEFAULT 0 NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  finished_at timestamp with time zone
);
CREATE TABLE public.marketing_sends (
  campaign_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  phone text NOT NULL,
  name text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'queued'::text NOT NULL,
  error text DEFAULT ''::text NOT NULL,
  at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.password_reset_codes (
  login text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  sent_in_window integer DEFAULT 1 NOT NULL,
  window_start timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.plans (
  id text NOT NULL,
  name text NOT NULL,
  monthly_price integer DEFAULT 0 NOT NULL,
  yearly_price integer DEFAULT 0 NOT NULL,
  max_outlets integer DEFAULT 1 NOT NULL,
  max_staff integer DEFAULT 5 NOT NULL,
  features jsonb DEFAULT '{}'::jsonb NOT NULL,
  sort integer DEFAULT 0 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  billdesk_seats integer,
  waiter_seats integer,
  admin_seats integer,
  quote boolean DEFAULT false NOT NULL,
  tagline text DEFAULT ''::text NOT NULL,
  included_rooms integer,
  extra_room_price integer
);
CREATE TABLE public.platform_admin_emails (
  email text NOT NULL,
  added_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.platform_admins (
  user_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.profiles (
  id uuid NOT NULL,
  display_name text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.qr_scans (
  restaurant_id uuid NOT NULL,
  day date NOT NULL,
  source text NOT NULL,
  scans integer DEFAULT 0 NOT NULL
);
CREATE TABLE public.restaurant_admin_keys (
  restaurant_id uuid NOT NULL,
  secret text NOT NULL,
  created_at_ms bigint NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.restaurant_audit_log (
  id bigint DEFAULT nextval('public.restaurant_audit_log_id_seq'::regclass) NOT NULL,
  restaurant_id uuid NOT NULL,
  at timestamp with time zone DEFAULT now() NOT NULL,
  user_id uuid,
  user_email text,
  device_id text,
  kind text NOT NULL,
  record_id text NOT NULL,
  action text NOT NULL,
  label text,
  changes jsonb DEFAULT '[]'::jsonb NOT NULL
);
CREATE TABLE public.restaurant_invites (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL,
  email text NOT NULL,
  role public.restaurant_role NOT NULL,
  invited_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.restaurant_members (
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role public.restaurant_role NOT NULL,
  display_name text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.restaurant_number_allocations (
  restaurant_id uuid NOT NULL,
  series text NOT NULL,
  request_id uuid NOT NULL,
  sequence_number bigint NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.restaurant_number_sequences (
  restaurant_id uuid NOT NULL,
  series text NOT NULL,
  last_sequence bigint DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.restaurant_records (
  restaurant_id uuid NOT NULL,
  kind text NOT NULL,
  record_id text NOT NULL,
  payload jsonb DEFAULT '{}'::jsonb NOT NULL,
  deleted boolean DEFAULT false NOT NULL,
  updated_by uuid,
  updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
  version bigint DEFAULT 1 NOT NULL
);
CREATE TABLE public.restaurant_void_approvals (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  bill_uid text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  consumed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.restaurant_void_totp (
  restaurant_id uuid NOT NULL,
  secret bytea NOT NULL,
  enabled boolean DEFAULT true NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.restaurants (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  account_id uuid,
  slug text,
  city text DEFAULT ''::text NOT NULL,
  ordering jsonb DEFAULT '{}'::jsonb NOT NULL,
  branding jsonb DEFAULT '{}'::jsonb NOT NULL,
  marketing jsonb DEFAULT '{}'::jsonb NOT NULL,
  launched_at timestamp with time zone
);
CREATE TABLE public.settle_approvals (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  bill_key text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  purpose text DEFAULT 'settle'::text NOT NULL
);
CREATE TABLE public.staff_logins (
  login text NOT NULL,
  email text NOT NULL,
  role public.restaurant_role NOT NULL,
  display_name text NOT NULL,
  whatsapp text DEFAULT ''::text NOT NULL,
  devices text[] DEFAULT ARRAY['android'::text, 'ios'::text, 'desktop'::text] NOT NULL,
  active boolean DEFAULT true NOT NULL,
  user_id uuid,
  restaurant_id uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.terminals (
  restaurant_id uuid NOT NULL,
  device_id text NOT NULL,
  series text DEFAULT ''::text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  app text DEFAULT ''::text NOT NULL,
  device_kind text DEFAULT ''::text NOT NULL,
  login_email text DEFAULT ''::text NOT NULL,
  user_id uuid,
  status text DEFAULT 'active'::text NOT NULL,
  first_seen timestamp with time zone DEFAULT now() NOT NULL,
  last_seen timestamp with time zone DEFAULT now() NOT NULL,
  last_ip text,
  last_location text,
  network_seen_at timestamp with time zone,
  approved_at timestamp with time zone,
  approved_by uuid,
  approved_via text,
  claim_user_id uuid,
  claim_email text,
  claim_at timestamp with time zone
);
CREATE TABLE public.user_roles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  role public.app_role NOT NULL
);

-- ===== sequence ownership =====
ALTER SEQUENCE public.restaurant_audit_log_id_seq OWNED BY public.restaurant_audit_log.id;
ALTER SEQUENCE public.account_events_id_seq OWNED BY public.account_events.id;

-- ===== functions =====
CREATE OR REPLACE FUNCTION public._void_totp_code(_secret bytea, _step bigint)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  msg bytea := decode(lpad(to_hex(_step), 16, '0'), 'hex');
  digest bytea;
  offset_n integer;
  binary_n bigint;
BEGIN
  digest := hmac(msg, _secret, 'sha1');
  offset_n := get_byte(digest, 19) & 15;
  binary_n := ((get_byte(digest, offset_n) & 127)::bigint << 24)
    | ((get_byte(digest, offset_n + 1))::bigint << 16)
    | ((get_byte(digest, offset_n + 2))::bigint << 8)
    | (get_byte(digest, offset_n + 3))::bigint;
  RETURN lpad((binary_n % 1000000)::text, 6, '0');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.accept_restaurant_invites()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  caller uuid := auth.uid();
  caller_email text;
BEGIN
  IF caller IS NULL THEN
    RETURN;
  END IF;

  SELECT lower(u.email)
    INTO caller_email
    FROM auth.users AS u
   WHERE u.id = caller
     AND u.email_confirmed_at IS NOT NULL;

  IF caller_email IS NULL OR caller_email = '' THEN
    RETURN;
  END IF;

  INSERT INTO public.restaurant_members (
    restaurant_id, user_id, role, display_name, email
  )
  SELECT i.restaurant_id,
         caller,
         i.role,
         coalesce(p.display_name, ''),
         caller_email
    FROM public.restaurant_invites AS i
    LEFT JOIN public.profiles AS p ON p.id = caller
   WHERE lower(i.email) = caller_email
  ON CONFLICT (restaurant_id, user_id) DO NOTHING;

  DELETE FROM public.restaurant_invites AS i
   WHERE lower(i.email) = caller_email
     AND EXISTS (
       SELECT 1
         FROM public.restaurant_members AS m
        WHERE m.restaurant_id = i.restaurant_id
          AND m.user_id = caller
     );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.account_feature(_account uuid, _feature text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN _account IS NULL THEN true ELSE account_is_live(_account) AND coalesce((
      SELECT coalesce((a.feature_overrides ->> _feature)::boolean, (p.features ->> _feature)::boolean)
      FROM accounts a JOIN plans p ON p.id = a.plan_id WHERE a.id = _account), false) END $function$
;

CREATE OR REPLACE FUNCTION public.account_is_live(_account uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce((
    SELECT CASE a.status
      WHEN 'trialing' THEN a.trial_ends_at IS NULL OR a.trial_ends_at > now()
      WHEN 'active' THEN a.paid_until IS NULL OR a.paid_until + interval '7 days' > now()
      WHEN 'past_due' THEN a.paid_until IS NULL OR a.paid_until + interval '7 days' > now()
      ELSE false END
    FROM accounts a WHERE a.id = _account), true)
$function$
;

CREATE OR REPLACE FUNCTION public.account_of(_restaurant uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT account_id FROM restaurants WHERE id = _restaurant $function$
;

CREATE OR REPLACE FUNCTION public.admin_accounts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Only XTSY POS administrators can open the console'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(row ORDER BY row ->> 'createdAt' DESC) FROM (
      SELECT jsonb_build_object(
        'id', a.id, 'name', a.name, 'planId', a.plan_id, 'status', a.status, 'trialEndsAt', a.trial_ends_at, 'paidUntil', a.paid_until,
        'billingEmail', a.billing_email, 'billingPhone', a.billing_phone, 'billingGstin', a.billing_gstin, 'notes', a.notes,
        'createdAt', a.created_at, 'live', account_is_live(a.id),
        'ownerEmail', (SELECT email FROM auth.users WHERE id = a.owner_id),
        'outlets', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug, 'city', r.city) ORDER BY r.created_at), '[]'::jsonb) FROM restaurants r WHERE r.account_id = a.id),
        'staff', (SELECT count(DISTINCT m.user_id) FROM restaurant_members m JOIN restaurants r ON r.id = m.restaurant_id WHERE r.account_id = a.id),
        'lastActivity', (SELECT max(rec.updated_at) FROM restaurant_records rec JOIN restaurants r ON r.id = rec.restaurant_id WHERE r.account_id = a.id),
        'bills30d', (SELECT count(*) FROM restaurant_records rec JOIN restaurants r ON r.id = rec.restaurant_id
                     WHERE r.account_id = a.id AND rec.kind = 'order' AND rec.updated_at > now() - interval '30 days')
      ) AS row FROM accounts a
    ) rows), '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_code_key(_restaurant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE k record;
BEGIN
  IF auth.uid() IS NULL OR NOT (is_platform_admin() OR has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[])) THEN
    RAISE EXCEPTION 'Only the owner or a manager can see the admin code' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO k FROM restaurant_admin_keys WHERE restaurant_id = _restaurant;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('secret', k.secret, 'createdAt', k.created_at_ms);
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_code_step(_restaurant uuid, _code text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE k record; secret bytea; here bigint := floor(extract(epoch FROM clock_timestamp()) * 1000 / 30000); s bigint; mac bytea; o int; bin bigint;
BEGIN
  IF _code !~ '^[0-9]{6}$' THEN RETURN NULL; END IF;
  SELECT * INTO k FROM restaurant_admin_keys WHERE restaurant_id = _restaurant;
  IF NOT FOUND THEN RETURN NULL; END IF;
  secret := decode(k.secret, 'hex');
  FOR s IN here - 1 .. here + 1 LOOP
    CONTINUE WHEN s < floor(k.created_at_ms / 30000.0);
    CONTINUE WHEN EXISTS (SELECT 1 FROM admin_code_uses u WHERE u.restaurant_id = _restaurant AND u.step >= s);
    mac := hmac(int8send(s), secret, 'sha256');
    o := get_byte(mac, 31) & 15;
    bin := ((get_byte(mac, o) & 127)::bigint << 24) | (get_byte(mac, o + 1)::bigint << 16) | (get_byte(mac, o + 2)::bigint << 8) | get_byte(mac, o + 3)::bigint;
    IF lpad((bin % 1000000)::text, 6, '0') = _code THEN
      INSERT INTO admin_code_uses (restaurant_id, step) VALUES (_restaurant, s) ON CONFLICT DO NOTHING;
      RETURN s;
    END IF;
  END LOOP;
  RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_record_payment(_id uuid, _amount numeric, _months integer, _reference text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE until timestamptz;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Only XTSY POS administrators can record payments'; END IF;
  IF _months IS NULL OR _months < 1 OR _months > 36 THEN RAISE EXCEPTION 'Months must be between 1 and 36'; END IF;
  UPDATE accounts SET status = 'active',
    paid_until = greatest(coalesce(paid_until, now()), now()) + make_interval(months => _months)
  WHERE id = _id RETURNING paid_until INTO until;
  IF until IS NULL THEN RAISE EXCEPTION 'Account not found'; END IF;
  INSERT INTO account_events (account_id, kind, detail, amount, by_user)
  VALUES (_id, 'payment', jsonb_build_object('months', _months, 'reference', coalesce(_reference, ''), 'paidUntil', until), _amount, auth.uid());
  RETURN until;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_restaurant_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT m.restaurant_id FROM public.restaurant_members m
  WHERE m.user_id = auth.uid() AND m.role IN ('owner','manager')
$function$
;

CREATE OR REPLACE FUNCTION public.admin_save_plan(_id text, _name text, _monthly integer, _yearly integer, _max_outlets integer, _max_staff integer, _features jsonb, _active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Only XTSY POS administrators can change plans'; END IF;
  INSERT INTO plans (id, name, monthly_price, yearly_price, max_outlets, max_staff, features, active, sort)
  VALUES (_id, _name, _monthly, _yearly, _max_outlets, _max_staff, coalesce(_features, '{}'::jsonb), _active, (SELECT coalesce(max(sort), 0) + 1 FROM plans))
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, monthly_price = EXCLUDED.monthly_price, yearly_price = EXCLUDED.yearly_price,
    max_outlets = EXCLUDED.max_outlets, max_staff = EXCLUDED.max_staff, features = EXCLUDED.features, active = EXCLUDED.active;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_update_account(_id uuid, _plan text, _status text, _trial_ends_at timestamp with time zone, _paid_until timestamp with time zone, _notes text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE before accounts;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Only XTSY POS administrators can change plans'; END IF;
  SELECT * INTO before FROM accounts WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
  UPDATE accounts SET plan_id = _plan, status = _status, trial_ends_at = _trial_ends_at, paid_until = _paid_until, notes = coalesce(_notes, '') WHERE id = _id;
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (_id, 'plan_changed',
    jsonb_build_object('from', jsonb_build_object('plan', before.plan_id, 'status', before.status, 'paidUntil', before.paid_until, 'trialEndsAt', before.trial_ends_at),
                       'to', jsonb_build_object('plan', _plan, 'status', _status, 'paidUntil', _paid_until, 'trialEndsAt', _trial_ends_at)), auth.uid());
END $function$
;

CREATE OR REPLACE FUNCTION public.allocate_restaurant_number(_restaurant_id uuid, _series text, _request_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  allocated bigint;
  current_max bigint := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant_id) THEN
    RAISE EXCEPTION 'Restaurant membership required to allocate a number.' USING ERRCODE = '42501';
  END IF;
  IF _series IS NULL OR _series NOT IN ('POS', 'KOT', 'STAY') OR _request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid numbering request.';
  END IF;
  IF _series = 'POS' AND NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can take an official bill number.' USING ERRCODE = '42501';
  END IF;

  IF _series = 'STAY' AND NOT public.has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only front-desk staff can take a stay invoice number.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(_restaurant_id::text || ':' || _series || ':' || _request_id::text, 0)
  );

  SELECT sequence_number INTO allocated
  FROM public.restaurant_number_allocations
  WHERE restaurant_id = _restaurant_id AND series = _series AND request_id = _request_id;
  IF allocated IS NOT NULL THEN
    RETURN _series || '/' || lpad(allocated::text, greatest(4, length(allocated::text)), '0');
  END IF;

  IF _series = 'POS' THEN
    SELECT coalesce(max((regexp_match(payload->>'billNo', '([0-9]+)$'))[1]::bigint), 0)
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'order' AND NOT deleted
      AND coalesce(payload->>'billNo', '') ~ '[0-9]+$'
      AND coalesce(payload->>'tableLabel', '') <> 'QAF1'
      AND coalesce(payload->>'tableId', '') <> 'QAF1'
      AND lower(coalesce(payload->>'tableSection', '')) <> 'floor verification';
  ELSIF _series = 'STAY' THEN
    IF NOT public.account_feature((SELECT account_id FROM restaurants WHERE id = _restaurant_id), 'pms') THEN
      RAISE EXCEPTION 'The front desk isn''t switched on for this property.' USING ERRCODE = '42501';
    END IF;
    SELECT coalesce(max((regexp_match(payload #>> '{invoice,no}', '([0-9]+)$'))[1]::bigint), 0)
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'stay' AND NOT deleted
      AND coalesce(payload #>> '{invoice,no}', '') ~ '[0-9]+$';
  ELSE
    SELECT greatest(
      coalesce(max((regexp_match(payload->>'kotNo', '([0-9]+)$'))[1]::bigint), 0),
      count(DISTINCT coalesce(payload->>'submissionId',
        'legacy:' || coalesce(payload->>'orderUid', '') || ':' || coalesce(payload->>'createdAt', '')))
    )
      INTO current_max
    FROM public.restaurant_records
    WHERE restaurant_id = _restaurant_id AND kind = 'kot' AND NOT deleted
      AND coalesce(payload->>'tableLabel', '') <> 'QAF1'
      AND coalesce(payload->>'tableId', '') <> 'QAF1'
      AND lower(coalesce(payload->>'tableSection', '')) <> 'floor verification';
  END IF;

  INSERT INTO public.restaurant_number_sequences AS seq
    (restaurant_id, series, last_sequence)
  VALUES (_restaurant_id, _series, current_max + 1)
  ON CONFLICT (restaurant_id, series)
  DO UPDATE SET
    last_sequence = greatest(seq.last_sequence, current_max) + 1,
    updated_at = clock_timestamp()
  RETURNING last_sequence INTO allocated;

  INSERT INTO public.restaurant_number_allocations
    (restaurant_id, series, request_id, sequence_number)
  VALUES (_restaurant_id, _series, _request_id, allocated);

  RETURN _series || '/' || lpad(allocated::text, greatest(4, length(allocated::text)), '0');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.allot_guest_reservation(_id uuid, _table text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g public.guest_reservations; t record;
BEGIN
  SELECT * INTO g FROM public.guest_reservations WHERE id = _id;
  IF g.id IS NULL OR NOT public.has_restaurant_role(g.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]) THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(g.restaurant_id::text, 0));
  SELECT * INTO g FROM public.guest_reservations WHERE id = _id FOR UPDATE;
  IF g.status NOT IN ('pending', 'confirmed') THEN RAISE EXCEPTION 'This booking has changed. Refresh before continuing.'; END IF;
  SELECT record_id, payload->>'label' AS label, coalesce(payload->>'section', '') AS section INTO t
    FROM public.restaurant_records WHERE restaurant_id = g.restaurant_id AND kind = 'table' AND record_id = _table AND NOT deleted;
  IF t.record_id IS NULL THEN RAISE EXCEPTION 'That table no longer exists'; END IF;
  IF EXISTS (SELECT 1 FROM public.guest_reservations x WHERE x.restaurant_id = g.restaurant_id AND x.table_id = _table AND x.id <> g.id
             AND x.status IN ('pending', 'confirmed', 'arrived') AND x.arrival_at < g.end_at AND x.end_at > g.arrival_at) THEN
    RAISE EXCEPTION 'Another booking already has that table at this time';
  END IF;
  UPDATE public.guest_reservations SET table_id = t.record_id, table_label = t.label, section = t.section, status = 'confirmed', updated_at = now() WHERE id = _id;
END $function$
;

CREATE OR REPLACE FUNCTION public.apply_staff_login()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at := now();
  IF NEW.user_id IS NULL OR NEW.restaurant_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.active THEN
    INSERT INTO restaurant_members (restaurant_id, user_id, role, display_name, email)
    VALUES (NEW.restaurant_id, NEW.user_id, NEW.role, NEW.display_name, NEW.email)
    ON CONFLICT (restaurant_id, user_id) DO UPDATE SET role = EXCLUDED.role, display_name = EXCLUDED.display_name, email = EXCLUDED.email;
  ELSE
    DELETE FROM restaurant_members WHERE restaurant_id = NEW.restaurant_id AND user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.approve_admin_action(_restaurant uuid, _code text, _purpose text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE new_id uuid;
BEGIN
  IF _purpose NOT IN ('discount', 'kot_edit', 'points') THEN RAISE EXCEPTION 'Unknown approval' USING ERRCODE = '22023'; END IF;
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can ask for this approval' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose) VALUES (_restaurant, auth.uid(), _purpose) RETURNING id INTO new_id;
  RETURN new_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.approve_bill_print(_restaurant uuid, _code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE new_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only billing staff can print bills' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose) VALUES (_restaurant, auth.uid(), 'print') RETURNING id INTO new_id;
  RETURN new_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.approve_settlement(_restaurant uuid, _code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE new_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner, a manager or a cashier can settle bills' USING ERRCODE = '42501';
  END IF;
  IF public.admin_code_step(_restaurant, coalesce(_code, '')) IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.settle_approvals (restaurant_id, user_id, purpose) VALUES (_restaurant, auth.uid(), 'settle') RETURNING id INTO new_id;
  RETURN new_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.approve_this_terminal(_restaurant uuid, _device text, _name text, _code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t terminals; s bigint; result text; me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT is_member(_restaurant, me) THEN RAISE EXCEPTION 'Not permitted'; END IF;
  SELECT * INTO t FROM terminals WHERE restaurant_id = _restaurant AND device_id = lower(_device) FOR UPDATE;
  -- A waiting request for someone else's device: the admin code hands the device over.
  IF FOUND AND t.user_id IS DISTINCT FROM me AND t.claim_user_id = me THEN
    IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Give this terminal a name, e.g. Counter 2.'; END IF;
    IF t.status = 'blocked' THEN RAISE EXCEPTION 'This terminal is blocked by the admin.'; END IF;
    IF NOT has_restaurant_role(_restaurant, me, ARRAY['owner','manager']::restaurant_role[]) THEN
      s := admin_code_step(_restaurant, _code);
      IF s IS NULL THEN RAISE EXCEPTION 'That admin code isn''t right or has expired. Ask the admin for the code showing now, or have them approve this terminal in POS Manager -> Settings -> Terminals.'; END IF;
    END IF;
    UPDATE terminals SET user_id = me, login_email = coalesce(t.claim_email, ''),
      last_ip = NULL, last_location = NULL, network_seen_at = NULL,
      claim_user_id = NULL, claim_email = NULL, claim_at = NULL,
      status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = me, approved_via = 'admin code'
    WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    RETURN result;
  END IF;
  IF NOT FOUND OR t.user_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This device isn''t registered to you yet. Close and open the app again.'; END IF;
  IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Give this terminal a name, e.g. Counter 2.'; END IF;
  IF t.status = 'blocked' THEN RAISE EXCEPTION 'This terminal is blocked by the admin.'; END IF;
  IF t.status <> 'pending' THEN
    UPDATE terminals SET description = left(trim(_name), 60) WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    RETURN result;
  END IF;
  IF has_restaurant_role(_restaurant, me, ARRAY['owner','manager']::restaurant_role[]) THEN
    UPDATE terminals SET status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = me, approved_via = 'admin sign-in'
    WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    RETURN result;
  END IF;
  s := admin_code_step(_restaurant, _code);
  IF s IS NULL THEN RAISE EXCEPTION 'That admin code isn''t right or has expired. Ask the admin for the code showing now, or have them approve this terminal in POS Manager -> Settings -> Terminals.'; END IF;
  UPDATE terminals SET status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = me, approved_via = 'admin code'
  WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
  RETURN result;
END $function$
;

CREATE OR REPLACE FUNCTION public.assign_guest_order_qr_no()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.platform IS NOT NULL THEN NEW.qr_no := NULL; RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.restaurant_id::text || ':guest-qr-series', 0));
  SELECT coalesce(max(qr_no), 0) + 1 INTO NEW.qr_no FROM public.guest_orders WHERE restaurant_id = NEW.restaurant_id;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.bump_record_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.version := 1;
  ELSE
    NEW.version := OLD.version + 1;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.canonical_retained_bill_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE num text;
BEGIN
 IF NEW.kind IN ('order','kot') AND NOT NEW.deleted THEN
 SELECT series||'/'||financial_year||'/0001' INTO num FROM public.counter_numbering WHERE restaurant_id=NEW.restaurant_id AND retained_uid=CASE WHEN NEW.kind='order' THEN NEW.record_id ELSE NEW.payload->>'orderUid' END;
 IF num IS NOT NULL THEN NEW.payload:=jsonb_set(NEW.payload,'{billNo}',to_jsonb(num)); END IF;
 END IF;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.check_staff_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE acc uuid; allowed integer; used integer;
BEGIN
  SELECT account_id INTO acc FROM restaurants WHERE id = NEW.restaurant_id;
  IF acc IS NULL THEN RETURN NEW; END IF;
  SELECT p.max_staff INTO allowed FROM accounts a JOIN plans p ON p.id = a.plan_id WHERE a.id = acc;
  SELECT (SELECT count(DISTINCT m.user_id) FROM restaurant_members m JOIN restaurants r ON r.id = m.restaurant_id WHERE r.account_id = acc)
       + (SELECT count(*) FROM restaurant_invites i JOIN restaurants r ON r.id = i.restaurant_id WHERE r.account_id = acc)
    INTO used;
  IF used >= coalesce(allowed, 5) THEN
    RAISE EXCEPTION 'Your plan allows % staff logins. Upgrade to add more.', allowed;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.claim_counter_print(_restaurant uuid, _device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE job public.counter_print_jobs; saved public.restaurant_records; r text; sender text;
  policy jsonb; mode text; sender_mode text; appr uuid; numbered jsonb; no text;
BEGIN
 IF NOT public.has_restaurant_role(_restaurant,auth.uid(),ARRAY['owner','manager','cashier']::public.restaurant_role[])
   OR NOT EXISTS(SELECT 1 FROM public.terminals WHERE restaurant_id=_restaurant AND device_id=_device AND user_id=auth.uid() AND app='pos' AND status='active')
   OR NOT EXISTS(SELECT 1 FROM public.counter_print_routes WHERE restaurant_id=_restaurant AND device_id=_device)
   OR NOT public.account_is_live((SELECT account_id FROM public.restaurants WHERE id=_restaurant)) THEN RETURN NULL; END IF;
 SELECT * INTO job FROM public.counter_print_jobs WHERE restaurant_id=_restaurant AND target_device=_device AND status='pending'
   ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF job.id IS NULL THEN RETURN NULL; END IF;
 IF job.kind='bill' THEN
   SELECT * INTO saved FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='order'
     AND record_id=job.payload->>'uid' AND NOT deleted FOR UPDATE;
   IF NOT FOUND OR coalesce(saved.payload->>'status','') NOT IN ('held','settled') THEN RAISE EXCEPTION 'The bill is no longer available for printing'; END IF;
   SELECT payload INTO policy FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
   SELECT role::text INTO r FROM public.restaurant_members WHERE restaurant_id=_restaurant AND user_id=auth.uid();
   SELECT role::text INTO sender FROM public.restaurant_members WHERE restaurant_id=_restaurant AND user_id=job.requested_by;
   IF sender IS NULL OR sender NOT IN ('owner','manager','cashier','captain') THEN RAISE EXCEPTION 'The requesting staff member no longer has printing access' USING ERRCODE='42501'; END IF;
   mode := CASE WHEN r IN ('owner','manager') THEN 'on' ELSE coalesce(policy #>> ARRAY['rolePolicy',r,'actions','billPrint'],'on') END;
   sender_mode := CASE WHEN sender IN ('owner','manager') THEN 'on' ELSE coalesce(policy #>> ARRAY['rolePolicy',sender,'actions','billPrint'],'on') END;
   IF mode='off' OR sender_mode='off' THEN RAISE EXCEPTION 'Printing bills is switched off for this role' USING ERRCODE='42501'; END IF;
   IF sender_mode='pin' OR (mode='pin' AND sender NOT IN ('owner','manager')) THEN
     IF NOT public.use_staff_approval(job.payload->>'printApproval','print',_restaurant,job.requested_by,saved.record_id) THEN
       RAISE EXCEPTION 'The waiter print approval has expired or belongs to another bill' USING ERRCODE='42501';
     END IF;
   END IF;
   numbered := saved.payload;
   IF coalesce(trim(numbered->>'billNo'),'')='' AND numbered->>'status'='held' THEN
     IF mode='pin' THEN
       INSERT INTO public.settle_approvals(restaurant_id,user_id,purpose,bill_key)
         VALUES(_restaurant,auth.uid(),'print',saved.record_id) RETURNING id INTO appr;
       numbered := numbered || jsonb_build_object('printApproval',appr);
     END IF;
     no := public.allocate_restaurant_number(_restaurant,'POS',saved.record_id::uuid);
     numbered := numbered || jsonb_build_object('billNo',no,'numberRequestId',saved.record_id);
     PERFORM set_config('xtsy.device',_device,true);
     UPDATE public.restaurant_records SET payload=numbered,updated_by=auth.uid(),updated_at=clock_timestamp()
       WHERE restaurant_id=_restaurant AND kind='order' AND record_id=saved.record_id RETURNING * INTO saved;
   END IF;
   IF coalesce(trim(saved.payload->>'billNo'),'')='' THEN RAISE EXCEPTION 'The bill has no accepted official number'; END IF;
   job.payload := saved.payload || jsonb_build_object('uid',saved.record_id);
 END IF;
 UPDATE public.counter_print_jobs SET status='claimed',claimed_at=now() WHERE id=job.id;
 RETURN jsonb_build_object('id',job.id,'kind',job.kind,'payload',job.payload);
END $function$
;

CREATE OR REPLACE FUNCTION public.claim_offline_number(_restaurant_id uuid, _series text, _request_id uuid, _number bigint, _device text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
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
  IF NOT EXISTS (SELECT 1 FROM public.counter_print_routes r WHERE r.restaurant_id = _restaurant_id AND r.device_id = _device) THEN
    RAISE EXCEPTION 'Only the designated counter can number bills offline.' USING ERRCODE = '42501';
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
    RETURN NULL; -- someone else took this number while the counter was offline
  END IF;

  INSERT INTO public.restaurant_number_sequences AS seq (restaurant_id, series, last_sequence)
  VALUES (_restaurant_id, _series, _number)
  ON CONFLICT (restaurant_id, series) DO UPDATE SET last_sequence = _number, updated_at = clock_timestamp();
  INSERT INTO public.restaurant_number_allocations (restaurant_id, series, request_id, sequence_number)
  VALUES (_restaurant_id, _series, _request_id, _number);
  RETURN _series || '/' || lpad(_number::text, greatest(4, length(_number::text)), '0');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.clear_custom_price_on_plan_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.plan_id IS DISTINCT FROM OLD.plan_id
     AND NEW.custom_price IS NOT DISTINCT FROM OLD.custom_price
     AND NEW.custom_included_rooms IS NOT DISTINCT FROM OLD.custom_included_rooms
     AND NEW.custom_extra_room_price IS NOT DISTINCT FROM OLD.custom_extra_room_price THEN
    NEW.custom_price := NULL; NEW.custom_included_rooms := NULL; NEW.custom_extra_room_price := NULL;
    NEW.price_note := NULL; NEW.price_set_at := NULL;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.configure_counter_printer(_restaurant uuid, _device text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
 IF NOT public.has_restaurant_role(_restaurant,auth.uid(),ARRAY['owner','manager','cashier']::public.restaurant_role[]) THEN RAISE EXCEPTION 'Counter access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.terminals WHERE restaurant_id=_restaurant AND device_id=_device AND user_id=auth.uid() AND app='pos' AND status='active') THEN RAISE EXCEPTION 'Open the connected POS device first'; END IF;
 INSERT INTO public.counter_print_routes(restaurant_id,device_id,configured_by) VALUES(_restaurant,_device,auth.uid()) ON CONFLICT(restaurant_id) DO UPDATE SET device_id=excluded.device_id,configured_by=excluded.configured_by,updated_at=now();
END $function$
;

CREATE OR REPLACE FUNCTION public.confirm_gift_card_payment(_card uuid)
 RETURNS public.gift_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _row gift_cards; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _row FROM gift_cards WHERE id = _card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gift card not found' USING ERRCODE = '42501'; END IF;
  IF NOT is_platform_admin() THEN
    IF NOT EXISTS (SELECT 1 FROM restaurant_members m JOIN restaurants r ON r.id = m.restaurant_id
                    WHERE r.account_id = _row.account_id AND m.user_id = uid AND m.role IN ('owner', 'manager')) THEN
      RAISE EXCEPTION 'Gift card not found' USING ERRCODE = '42501';
    END IF;
    IF _row.created_by IS NOT DISTINCT FROM uid THEN
      RAISE EXCEPTION 'The person who issued a card can''t confirm its payment. Ask another owner or manager, or XTSY.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM restaurant_members m JOIN restaurants r ON r.id = m.restaurant_id
                    WHERE r.account_id = _row.account_id AND m.user_id = uid AND m.role IN ('owner', 'manager') AND m.created_at < _row.created_at) THEN
      RAISE EXCEPTION 'Only someone who was already an owner or manager when the card was issued can confirm it.' USING ERRCODE = '42501';
    END IF;
    IF NOT account_feature(_row.account_id, 'gift_cards') THEN RAISE EXCEPTION 'Gift cards are not part of this plan'; END IF;
  END IF;
  IF _row.status <> 'pending' THEN RAISE EXCEPTION 'This card is not waiting for a payment check'; END IF;
  UPDATE gift_cards SET status = 'active', confirmed_by = uid, confirmed_at = now() WHERE id = _card RETURNING * INTO _row;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, by_user)
  VALUES (_row.id, _row.account_id, _row.issued_restaurant_id, 'confirm', _row.initial_amount, uid);
  RETURN _row;
END $function$
;

CREATE OR REPLACE FUNCTION public.confirm_guest_order_payment(_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g guest_orders;
BEGIN
  SELECT * INTO g FROM guest_orders WHERE id = _id FOR UPDATE;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT has_restaurant_role(g.restaurant_id, auth.uid(), ARRAY['owner','manager','cashier','captain']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF g.status <> 'new' THEN RAISE EXCEPTION 'This order has already been handled.'; END IF;
  IF g.pay_state <> 'awaiting_confirm' THEN RETURN g.pay_state; END IF;
  UPDATE guest_orders SET pay_state = 'awaiting_payment', confirmed_at = now(), handled_by = ''
  WHERE id = g.id;
  RETURN 'awaiting_payment';
END $function$
;

CREATE OR REPLACE FUNCTION public.count_campaign_sends()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cid uuid := coalesce(NEW.campaign_id, OLD.campaign_id);
BEGIN
  UPDATE marketing_campaigns c SET
    sent = (SELECT count(*) FROM marketing_sends s WHERE s.campaign_id = cid AND s.status = 'sent'),
    failed = (SELECT count(*) FROM marketing_sends s WHERE s.campaign_id = cid AND s.status = 'failed')
  WHERE c.id = cid;
  RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.create_outlet(_account uuid, _name text, _city text DEFAULT ''::text, _copy_from uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rid uuid; uid uuid := auth.uid(); allowed integer; used integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT is_account_owner(_account) THEN RAISE EXCEPTION 'Only the owner can add outlets'; END IF;
  IF length(trim(coalesce(_name,''))) = 0 THEN RAISE EXCEPTION 'Outlet name is required'; END IF;
  IF NOT account_is_live(_account) THEN RAISE EXCEPTION 'Your plan has ended. Renew it to add outlets.'; END IF;
  SELECT p.max_outlets INTO allowed FROM accounts a JOIN plans p ON p.id = a.plan_id WHERE a.id = _account;
  SELECT count(*) INTO used FROM restaurants WHERE account_id = _account;
  IF used >= coalesce(allowed, 1) THEN
    RAISE EXCEPTION 'Your plan allows % outlet%. Upgrade to add more.', allowed, CASE WHEN allowed = 1 THEN '' ELSE 's' END;
  END IF;
  INSERT INTO restaurants (name, created_by, account_id, slug, city) VALUES (trim(_name), uid, _account, unique_slug(_name), trim(coalesce(_city,''))) RETURNING id INTO rid;
  INSERT INTO restaurant_members (restaurant_id, user_id, role, display_name, email)
  SELECT rid, uid, 'owner', coalesce((SELECT display_name FROM profiles WHERE id = uid), ''), coalesce((SELECT email FROM auth.users WHERE id = uid), '');
  IF _copy_from IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM restaurants WHERE id = _copy_from AND account_id = _account)
       OR NOT has_restaurant_role(_copy_from, uid, ARRAY['owner','manager']::restaurant_role[]) THEN
      RAISE EXCEPTION 'You can only copy from your own outlets';
    END IF;
    INSERT INTO restaurant_records (restaurant_id, kind, record_id, payload, deleted)
    SELECT rid, kind, record_id,
           CASE WHEN kind = 'settings' THEN jsonb_set(payload, '{name}', to_jsonb(trim(_name))) ELSE payload END,
           false
    FROM restaurant_records
    WHERE restaurant_id = _copy_from AND NOT deleted AND kind IN ('settings','menu','material','supplier');
  END IF;
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (_account, 'outlet_added', jsonb_build_object('outlet', rid, 'name', trim(_name)), uid);
  RETURN rid;
END $function$
;

CREATE OR REPLACE FUNCTION public.create_restaurant(_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rid uuid; aid uuid; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'This is a private system. Ask the owner to invite you.';
  END IF;
  IF length(trim(coalesce(_name,''))) = 0 THEN RAISE EXCEPTION 'Restaurant name is required'; END IF;
  INSERT INTO accounts (name, owner_id, plan_id, status, trial_ends_at) VALUES (trim(_name), uid, 'owner', 'active', NULL) RETURNING id INTO aid;
  INSERT INTO restaurants (name, created_by, account_id, slug) VALUES (trim(_name), uid, aid, unique_slug(_name)) RETURNING id INTO rid;
  INSERT INTO restaurant_members (restaurant_id, user_id, role, display_name, email)
  SELECT rid, uid, 'owner', coalesce((SELECT display_name FROM profiles WHERE id = uid), ''), coalesce((SELECT email FROM auth.users WHERE id = uid), '');
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (aid, 'signup', jsonb_build_object('outlet', rid), uid);
  RETURN rid;
END $function$
;

CREATE OR REPLACE FUNCTION public.create_restaurant_user_records()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  assigned_role public.app_role;
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'display_name', ''), NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''), split_part(COALESCE(NEW.email, ''), '@', 1), 'Staff'))
  ON CONFLICT (id) DO NOTHING;

  PERFORM pg_advisory_xact_lock(74192841);
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'owner') THEN
    assigned_role := 'owner';
  ELSE
    assigned_role := 'staff';
  END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, assigned_role)
  ON CONFLICT (user_id, role) DO NOTHING;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.decide_terminal(_restaurant uuid, _device text, _name text, _approve boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result text; t terminals;
BEGIN
  IF NOT has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[]) THEN RAISE EXCEPTION 'Only the admin can approve terminals.'; END IF;
  IF _approve AND length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Give the terminal a name, e.g. Counter 2.'; END IF;
  SELECT * INTO t FROM terminals WHERE restaurant_id = _restaurant AND device_id = lower(_device) FOR UPDATE;
  -- A login asking for a device another login holds: hand it over, or drop the request.
  IF FOUND AND t.claim_user_id IS NOT NULL THEN
    IF _approve AND is_member(_restaurant, t.claim_user_id) THEN
      UPDATE terminals SET user_id = t.claim_user_id, login_email = coalesce(t.claim_email, ''),
        last_ip = NULL, last_location = NULL, network_seen_at = NULL,
        claim_user_id = NULL, claim_email = NULL, claim_at = NULL,
        status = 'active', description = left(trim(_name), 60), approved_at = now(), approved_by = auth.uid(), approved_via = 'POS Manager'
      WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    ELSE
      UPDATE terminals SET claim_user_id = NULL, claim_email = NULL, claim_at = NULL
      WHERE restaurant_id = _restaurant AND device_id = t.device_id RETURNING status INTO result;
    END IF;
    RETURN result;
  END IF;
  UPDATE terminals SET status = CASE WHEN _approve THEN 'active' ELSE 'blocked' END,
    description = CASE WHEN _approve THEN left(trim(_name), 60) ELSE description END,
    approved_at = CASE WHEN _approve THEN now() ELSE approved_at END,
    approved_by = CASE WHEN _approve THEN auth.uid() ELSE approved_by END,
    approved_via = CASE WHEN _approve THEN 'POS Manager' ELSE approved_via END
  WHERE restaurant_id = _restaurant AND device_id = lower(_device) AND status IN ('pending', 'blocked', 'over_plan')
  RETURNING status INTO result;
  RETURN coalesce(result, 'missing');
END $function$
;

CREATE OR REPLACE FUNCTION public.dedupe_kot_submission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _submission text := NEW.payload->>'submissionId';
  _canonical text;
BEGIN
  IF NEW.kind <> 'kot' OR NEW.deleted OR _submission IS NULL OR _submission = '' THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.kot_submission_tickets (restaurant_id, submission_id, station, ticket_kind, record_id)
  VALUES (NEW.restaurant_id, _submission, coalesce(NEW.payload->>'station', ''), coalesce(NEW.payload->>'kind', 'new'), NEW.record_id)
  ON CONFLICT DO NOTHING;
  SELECT record_id INTO _canonical FROM public.kot_submission_tickets
   WHERE restaurant_id = NEW.restaurant_id AND submission_id = _submission
     AND station = coalesce(NEW.payload->>'station', '') AND ticket_kind = coalesce(NEW.payload->>'kind', 'new');
  IF _canonical IS DISTINCT FROM NEW.record_id THEN
    RETURN NULL; -- duplicate logical ticket: silently skipped, also for legacy upserts
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.enforce_terminal_seats()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE seats integer; used integer;
BEGIN
  IF NEW.status <> 'active' OR NEW.app = '' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active' AND OLD.app IS NOT DISTINCT FROM NEW.app THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM restaurant_members m WHERE m.restaurant_id = NEW.restaurant_id AND m.user_id = NEW.user_id AND m.role = 'owner') THEN RETURN NEW; END IF;
  seats := plan_seats(NEW.restaurant_id, NEW.app);
  IF seats IS NULL THEN RETURN NEW; END IF;
  SELECT count(*) INTO used FROM terminals t WHERE t.restaurant_id = NEW.restaurant_id AND t.app = NEW.app AND t.status = 'active' AND t.device_id <> NEW.device_id;
  IF used >= seats THEN NEW.status := 'over_plan'; END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.enqueue_counter_print(_id uuid, _restaurant uuid, _kind text, _payload jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE target text; r text; mode text; prior public.counter_print_jobs; bill text;
BEGIN
 IF NOT public.has_restaurant_role(_restaurant,auth.uid(),ARRAY['owner','manager','cashier','captain']::public.restaurant_role[])
    OR NOT public.account_is_live((SELECT account_id FROM public.restaurants WHERE id=_restaurant)) THEN
   RAISE EXCEPTION 'Order printing access required' USING ERRCODE='42501';
 END IF;
 IF _id IS NULL OR _kind NOT IN ('bill','kot') OR octet_length(_payload::text)>100000
    OR jsonb_typeof(_payload) NOT IN ('object','array') THEN RAISE EXCEPTION 'Invalid print request'; END IF;
 SELECT * INTO prior FROM public.counter_print_jobs WHERE id=_id;
 IF FOUND THEN
   IF prior.restaurant_id<>_restaurant OR prior.requested_by<>auth.uid() OR prior.kind<>_kind OR prior.payload<>_payload THEN
     RAISE EXCEPTION 'This print request already belongs to another command' USING ERRCODE='42501';
   END IF;
   RETURN;
 END IF;
 SELECT device_id INTO target FROM public.counter_print_routes WHERE restaurant_id=_restaurant;
 IF target IS NULL THEN RAISE EXCEPTION 'No connected counter printer has been designated'; END IF;
 SELECT role::text INTO r FROM public.restaurant_members WHERE restaurant_id=_restaurant AND user_id=auth.uid();
 IF _kind='bill' THEN
   bill := nullif(_payload->>'uid','');
   IF bill IS NULL OR jsonb_typeof(_payload)<>'object' THEN RAISE EXCEPTION 'Save the bill before requesting a print'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='order' AND record_id=bill AND NOT deleted) THEN
     RAISE EXCEPTION 'The bill must finish syncing before printing';
   END IF;
   IF r IN ('cashier','captain') THEN
     SELECT coalesce(payload #>> ARRAY['rolePolicy',r,'actions','billPrint'],'on') INTO mode FROM public.restaurant_records
       WHERE restaurant_id=_restaurant AND kind='settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
     IF mode='off' THEN RAISE EXCEPTION 'Printing bills is switched off for this role' USING ERRCODE='42501'; END IF;
     IF mode='pin' AND NOT public.use_staff_approval(_payload->>'printApproval','print',_restaurant,auth.uid(),bill) THEN
       RAISE EXCEPTION 'Printing this bill needs a current online admin approval' USING ERRCODE='42501';
     END IF;
   END IF;
 END IF;
 IF (SELECT count(*) FROM public.counter_print_jobs WHERE requested_by=auth.uid() AND created_at>now()-interval '1 minute')>=60 THEN RAISE EXCEPTION 'Too many print requests'; END IF;
 INSERT INTO public.counter_print_jobs(id,restaurant_id,requested_by,target_device,kind,payload)
 VALUES(_id,_restaurant,auth.uid(),target,_kind,_payload) ON CONFLICT(id) DO NOTHING;
END $function$
;

CREATE OR REPLACE FUNCTION public.finish_counter_print(_id uuid, _device text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
 UPDATE public.counter_print_jobs j SET status='dispatched',dispatched_at=now() WHERE j.id=_id AND j.target_device=_device AND j.status='claimed' AND public.has_restaurant_role(j.restaurant_id,auth.uid(),ARRAY['owner','manager','cashier']::public.restaurant_role[]) AND EXISTS(SELECT 1 FROM public.terminals t WHERE t.restaurant_id=j.restaurant_id AND t.device_id=_device AND t.user_id=auth.uid() AND t.app='pos' AND t.status='active');
END $function$
;

CREATE OR REPLACE FUNCTION public.get_void_approval_code()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  rid uuid;
  secret_value bytea;
  step_n bigint := floor(extract(epoch FROM clock_timestamp()) / 30)::bigint;
BEGIN
  SELECT restaurant_id INTO rid
  FROM public.restaurant_members
  WHERE user_id = auth.uid() AND role IN ('owner','manager')
  ORDER BY restaurant_id LIMIT 1;
  IF rid IS NULL THEN RAISE EXCEPTION 'Owner or manager access required' USING ERRCODE='42501'; END IF;
  SELECT secret INTO secret_value FROM public.restaurant_void_totp
    WHERE restaurant_id = rid AND enabled;
  IF secret_value IS NULL THEN RAISE EXCEPTION 'Rotating approval code is not configured'; END IF;
  RETURN jsonb_build_object('code', public._void_totp_code(secret_value, step_n),
    'expires_at', (step_n + 1) * 30);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_bill_print_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); r text; mode text; appr uuid;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR NEW.deleted OR coalesce(NEW.payload->>'status','') <> 'held' THEN RETURN NEW; END IF;
  IF coalesce(trim(NEW.payload->>'billNo'), '') = '' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(trim(OLD.payload->>'billNo'), '') <> '' THEN RETURN NEW; END IF;
  IF is_platform_admin() OR has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;
  SELECT m.role::text INTO r FROM restaurant_members m WHERE m.restaurant_id = NEW.restaurant_id AND m.user_id = uid LIMIT 1;
  IF r NOT IN ('cashier','captain') THEN RETURN NEW; END IF;
  SELECT payload #>> ARRAY['rolePolicy', r, 'actions', 'billPrint'] INTO mode FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  IF mode = 'off' THEN RAISE EXCEPTION 'Printing bills is switched off for this role' USING ERRCODE = '42501'; END IF;
  IF mode = 'pin' THEN
    SELECT a.id INTO appr FROM settle_approvals a
     WHERE a.id::text = NEW.payload->>'printApproval' AND a.purpose = 'print'
       AND a.restaurant_id = NEW.restaurant_id AND a.user_id = uid
       AND a.created_at > now() - interval '15 minutes'
       AND (a.bill_key IS NULL OR a.bill_key = NEW.record_id)
     FOR UPDATE;
    IF appr IS NULL THEN
      RAISE EXCEPTION 'Printing this bill needs the admin code, checked online' USING ERRCODE = '42501';
    END IF;
    UPDATE settle_approvals SET bill_key = NEW.record_id WHERE id = appr AND bill_key IS NULL;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_booking_entitlement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE account uuid;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.table_id IS NOT DISTINCT FROM OLD.table_id
     AND NEW.restaurant_id IS NOT DISTINCT FROM OLD.restaurant_id THEN RETURN NEW; END IF;
  SELECT r.account_id INTO account FROM public.restaurants r WHERE r.id = NEW.restaurant_id;
  IF account IS NULL OR NOT public.account_is_live(account)
     OR NOT public.account_feature(account, 'bookings') THEN
    RAISE EXCEPTION 'Table bookings are not available on the current subscription' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_branding_feature()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR is_platform_admin() THEN RETURN NEW; END IF;
  IF (NEW.branding IS DISTINCT FROM OLD.branding OR NEW.marketing IS DISTINCT FROM OLD.marketing)
     AND NOT account_feature(NEW.account_id, 'marketing') THEN
    RAISE EXCEPTION 'Branding and marketing settings are not part of this outlet''s plan';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_cashier_bill_lines()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); l jsonb; s numeric := 0; q numeric; p numeric; sub numeric;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR NEW.deleted OR coalesce(NEW.payload->>'status','') <> 'settled' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status','') = 'settled' THEN RETURN NEW; END IF;
  IF is_platform_admin() OR has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;
  IF jsonb_typeof(NEW.payload->'lines') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF; -- guard_settle_role refuses
  FOR l IN SELECT * FROM jsonb_array_elements(NEW.payload->'lines') LOOP
    IF coalesce(l->>'qty','') !~ '^[0-9]+(\.[0-9]+)?$' OR coalesce(l->>'price','') !~ '^[0-9]+(\.[0-9]+)?$' THEN
      RAISE EXCEPTION 'Every item on a settled bill needs a price and quantity' USING ERRCODE = '23514';
    END IF;
    q := (l->>'qty')::numeric; p := (l->>'price')::numeric;
    IF q <= 0 OR q > 999 THEN RAISE EXCEPTION 'Item quantity on a bill must be between 1 and 999' USING ERRCODE = '23514'; END IF;
    s := s + q * p;
  END LOOP;
  IF coalesce(NEW.payload->>'subtotal','') !~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    RAISE EXCEPTION 'A settled bill needs its subtotal' USING ERRCODE = '23514';
  END IF;
  sub := (NEW.payload->>'subtotal')::numeric;
  IF abs(sub - s) > 1 THEN
    RAISE EXCEPTION 'Bill subtotal does not match its items' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_cashier_line_prices()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid(); l jsonb; mid text; ot text; var text; p numeric; cur numeric; hist numeric; floor_p numeric;
  mp jsonb; mdel boolean; num constant text := '^[0-9]+(\.[0-9]+)?$';
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR NEW.deleted OR coalesce(NEW.payload->>'status','') <> 'settled' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status','') = 'settled' THEN RETURN NEW; END IF;
  IF is_platform_admin() OR has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;
  IF jsonb_typeof(NEW.payload->'lines') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
  ot := coalesce(NEW.payload->>'orderType', '');
  FOR l IN SELECT * FROM jsonb_array_elements(NEW.payload->'lines') LOOP
    IF coalesce(l->>'price','') !~ num THEN CONTINUE; END IF; -- guard_cashier_bill_lines refuses it
    p := (l->>'price')::numeric;
    var := nullif(l->>'variant', '');
    mid := coalesce(nullif(l->>'menuItemId', ''), split_part(coalesce(l->>'itemId', ''), '|', 1));
    SELECT m.payload, m.deleted INTO mp, mdel FROM restaurant_records m
     WHERE m.restaurant_id = NEW.restaurant_id AND m.kind = 'menu' AND m.record_id = mid;
    IF NOT FOUND THEN
      RAISE EXCEPTION '"%" is not on the menu, so this bill can''t be settled here. Ask the owner or a manager to settle it.', left(coalesce(l->>'name', mid), 60) USING ERRCODE = '23514';
    END IF;
    mp := coalesce(mp, '{}'::jsonb);
    IF var IS NOT NULL THEN
      SELECT min((x->>'price')::numeric) INTO cur
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(mp->'variants') = 'array' THEN mp->'variants' ELSE '[]'::jsonb END) x
       WHERE x->>'name' = var AND coalesce(x->>'price','') ~ num;
    ELSE
      cur := CASE WHEN coalesce(mp #>> ARRAY['prices', ot], '') ~ num THEN (mp #>> ARRAY['prices', ot])::numeric
                  WHEN coalesce(mp->>'price', '') ~ num THEN (mp->>'price')::numeric END;
    END IF;
    -- What the dish cost at any point in the last 7 days (the cloud's own change log).
    SELECT min(q.v) INTO hist FROM (
      SELECT CASE
        WHEN var IS NULL AND c->>'field' = 'price' AND jsonb_typeof(c->'from') = 'number' THEN (c->>'from')::numeric
        WHEN var IS NULL AND c->>'field' = 'prices' THEN
          least(CASE WHEN coalesce(c->'from'->>ot, '') ~ num THEN (c->'from'->>ot)::numeric END,
                CASE WHEN coalesce(mp->>'price', '') ~ num THEN (mp->>'price')::numeric END)
        WHEN var IS NOT NULL AND c->>'field' = 'variants' THEN
          (SELECT min((x->>'price')::numeric)
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c->'from') = 'array' THEN c->'from' ELSE '[]'::jsonb END) x
            WHERE x->>'name' = var AND coalesce(x->>'price','') ~ num)
      END AS v
      FROM restaurant_audit_log a
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.changes) = 'array' THEN a.changes ELSE '[]'::jsonb END) c
      WHERE a.restaurant_id = NEW.restaurant_id AND a.kind = 'menu' AND a.record_id = mid
        AND a.action = 'changed' AND a.at > now() - interval '7 days') q;
    floor_p := least(cur, hist); -- least() skips nulls
    IF floor_p IS NULL THEN
      IF mdel OR var IS NULL THEN CONTINUE; END IF; -- removed dish or no price on record: nothing to compare with
      RAISE EXCEPTION '"%" is not a portion on the menu, so this bill can''t be settled here. Ask the owner or a manager to settle it.', left(coalesce(l->>'name', mid), 60) USING ERRCODE = '23514';
    END IF;
    IF p < floor_p - 0.01 THEN
      RAISE EXCEPTION '"%" is billed at % but the menu price is %. Ask the owner or a manager to settle this bill.', left(coalesce(l->>'name', mid), 60), p, floor_p USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_customer_points_adjustment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _key text;
  _keys text[];
BEGIN
  IF NEW.kind <> 'customer' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN
    RETURN NEW;
  ELSIF public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['manager']::public.restaurant_role[]) THEN
    _keys := ARRAY['pointsAdjustment'];
  ELSE
    _keys := ARRAY['pointsAdjustment', 'discountPct', 'priority'];
  END IF;
  FOREACH _key IN ARRAY _keys LOOP
    IF TG_OP = 'UPDATE' AND (NEW.payload -> _key) IS DISTINCT FROM (OLD.payload -> _key) THEN
      NEW.payload := CASE WHEN OLD.payload ? _key THEN jsonb_set(NEW.payload, ARRAY[_key], OLD.payload -> _key) ELSE NEW.payload - _key END;
    ELSIF TG_OP = 'INSERT' AND NEW.payload ? _key THEN
      NEW.payload := NEW.payload - _key;
    END IF;
  END LOOP;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_guest_order_origin()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.is_platform_admin() THEN RETURN NEW; END IF;

  IF NEW.platform IS DISTINCT FROM OLD.platform OR NEW.external_id IS DISTINCT FROM OLD.external_id
     OR NEW.is_test IS DISTINCT FROM OLD.is_test OR NEW.payment IS DISTINCT FROM OLD.payment THEN
    RAISE EXCEPTION 'Where an order came from and how it was paid can''t be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.code IS DISTINCT FROM OLD.code
     OR NEW.channel IS DISTINCT FROM OLD.channel OR NEW.token IS DISTINCT FROM OLD.token
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.qr_no IS DISTINCT FROM OLD.qr_no
     OR NEW.source IS DISTINCT FROM OLD.source OR NEW.order_type IS DISTINCT FROM OLD.order_type
     OR NEW.lines IS DISTINCT FROM OLD.lines OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.note IS DISTINCT FROM OLD.note OR NEW.pickup_at IS DISTINCT FROM OLD.pickup_at
     OR NEW.customer_name IS DISTINCT FROM OLD.customer_name OR NEW.customer_phone IS DISTINCT FROM OLD.customer_phone
     OR NEW.whatsapp_opt_in IS DISTINCT FROM OLD.whatsapp_opt_in OR NEW.opt_in_at IS DISTINCT FROM OLD.opt_in_at
     OR NEW.delivery_address IS DISTINCT FROM OLD.delivery_address OR NEW.delivery_landmark IS DISTINCT FROM OLD.delivery_landmark
     OR NEW.upi_ref IS DISTINCT FROM OLD.upi_ref OR NEW.pay_proof IS DISTINCT FROM OLD.pay_proof THEN
    RAISE EXCEPTION 'What the guest sent with this order can''t be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.pay_state IS DISTINCT FROM OLD.pay_state AND NOT (
       (OLD.pay_state = 'awaiting_confirm' AND NEW.pay_state = 'awaiting_payment')
    OR (OLD.pay_state = 'proof_sent' AND NEW.pay_state = 'paid')) THEN
    RAISE EXCEPTION 'Payment on a guest order only moves by confirming the order or checking the guest''s payment' USING ERRCODE = '42501';
  END IF;
  IF NEW.pay_state = 'paid' AND OLD.pay_state IS DISTINCT FROM 'paid'
     AND (OLD.pay_proof IS NULL OR coalesce(current_setting('xtsy.payment_check', true), '') <> OLD.id::text) THEN
    RAISE EXCEPTION 'Mark a guest order paid with Payment received, after the guest sends the screenshot' USING ERRCODE = '42501';
  END IF;
  IF NEW.paid_at IS DISTINCT FROM OLD.paid_at AND NOT (OLD.pay_state = 'proof_sent' AND NEW.pay_state = 'paid') THEN
    RAISE EXCEPTION 'The payment time is set only when the payment is checked' USING ERRCODE = '42501';
  END IF;
  IF NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at AND NOT (OLD.pay_state = 'awaiting_confirm' AND NEW.pay_state = 'awaiting_payment') THEN
    RAISE EXCEPTION 'The confirmation time is set only when the order is confirmed' USING ERRCODE = '42501';
  END IF;
  IF NEW.ready_notified_at IS DISTINCT FROM OLD.ready_notified_at AND (OLD.ready_notified_at IS NOT NULL OR NEW.ready_notified_at IS NULL) THEN
    RAISE EXCEPTION 'The ready message has already been sent for this order' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_ledger_entry()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prior restaurant_records; amt numeric;
BEGIN
  IF NEW.kind <> 'ledger' THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner', 'manager']::public.restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner or a manager can record accounts entries.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO prior FROM restaurant_records WHERE restaurant_id = NEW.restaurant_id AND kind = 'ledger' AND record_id = NEW.record_id;
  IF FOUND THEN
    IF NEW.deleted AND NOT prior.deleted THEN RAISE EXCEPTION 'Accounts entries are never deleted; void it with a reason.' USING ERRCODE = '42501'; END IF;
    IF (NEW.payload - 'void' - 'version' - 'updatedAt') IS DISTINCT FROM (prior.payload - 'void' - 'version' - 'updatedAt') THEN
      RAISE EXCEPTION 'A saved accounts entry can''t be changed; void it and record it again.' USING ERRCODE = '42501';
    END IF;
    IF prior.payload ? 'void' AND NEW.payload -> 'void' IS DISTINCT FROM prior.payload -> 'void' THEN
      RAISE EXCEPTION 'This entry is already voided.' USING ERRCODE = '42501';
    END IF;
    IF NEW.payload ? 'void' AND length(btrim(coalesce(NEW.payload #>> '{void,reason}', ''))) < 4 THEN
      RAISE EXCEPTION 'Say why the entry is voided.' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.deleted THEN RAISE EXCEPTION 'Accounts entries are never deleted.' USING ERRCODE = '42501'; END IF;
  IF coalesce(NEW.payload ->> 'type', '') NOT IN ('vendor_payment', 'expense', 'income') THEN RAISE EXCEPTION 'Unknown accounts entry.' USING ERRCODE = '22023'; END IF;
  IF coalesce(NEW.payload ->> 'mode', '') NOT IN ('cash', 'upi', 'card', 'bank') THEN RAISE EXCEPTION 'Choose how it was paid.' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(NEW.payload -> 'amount') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Enter an amount.' USING ERRCODE = '22023'; END IF;
  amt := (NEW.payload ->> 'amount')::numeric;
  IF amt <= 0 OR amt > 10000000 THEN RAISE EXCEPTION 'Enter an amount above ₹0.' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(NEW.payload -> 'at') IS DISTINCT FROM 'number' OR (NEW.payload ->> 'at')::numeric > extract(epoch from now()) * 1000 + 600000 THEN
    RAISE EXCEPTION 'The date can''t be in the future.' USING ERRCODE = '22023';
  END IF;
  IF NEW.payload ->> 'type' = 'vendor_payment' AND coalesce(NEW.payload ->> 'supplierId', '') = '' THEN RAISE EXCEPTION 'Choose the vendor.' USING ERRCODE = '22023'; END IF;
  IF NEW.payload ? 'void' THEN RAISE EXCEPTION 'A new entry can''t start voided.' USING ERRCODE = '22023'; END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_loyalty_points()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid(); _eligible boolean := true; _points numeric := 0;
  _guest text; _available integer; _staff boolean := false;
BEGIN
  IF NEW.kind <> 'order' THEN RETURN NEW; END IF;

  -- Once settled, neither the browser nor a later correction can rewrite the stamp.
  IF TG_OP = 'UPDATE' AND OLD.payload->>'status' = 'settled' THEN
    IF OLD.payload ? 'loyaltyEligible' THEN
      NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', OLD.payload->'loyaltyEligible', true);
    ELSE
      NEW.payload := NEW.payload - 'loyaltyEligible';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.payload->>'status' IS DISTINCT FROM 'settled' THEN
    NEW.payload := NEW.payload - 'loyaltyEligible';
    RETURN NEW;
  END IF;

  _guest := public.loyalty_phone(NEW.payload #>> '{customer,phone}');

  IF _uid IS NOT NULL AND NOT public.is_platform_admin() THEN
    _staff := NOT public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['owner','manager']::public.restaurant_role[]);
    -- Owners can already adjust points directly. Manager-entered sales do not mint value.
    IF public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['manager']::public.restaurant_role[])
       AND NOT public.has_restaurant_role(NEW.restaurant_id, _uid, ARRAY['owner']::public.restaurant_role[]) THEN
      _eligible := false;
    END IF;
    -- A sale against a staff member's own mobile number never earns points.
    IF _guest IS NOT NULL AND EXISTS (SELECT 1 FROM public.staff_logins sl
         WHERE sl.restaurant_id = NEW.restaurant_id AND sl.role <> 'owner'
           AND public.loyalty_phone(sl.whatsapp) = _guest) THEN
      _eligible := false;
    END IF;
    NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', to_jsonb(_eligible), true);
  ELSIF NOT NEW.payload ? 'loyaltyEligible' THEN
    NEW.payload := jsonb_set(NEW.payload, '{loyaltyEligible}', 'true'::jsonb, true);
  END IF;

  SELECT coalesce(sum((p->>'amount')::numeric), 0) INTO _points
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.payload->'payments') = 'array'
                                   THEN NEW.payload->'payments' ELSE '[]'::jsonb END) p
   WHERE p->>'mode' = 'points' AND coalesce(p->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$';
  IF _points <= 0 THEN RETURN NEW; END IF;

  IF _guest IS NULL THEN
    RAISE EXCEPTION 'A loyalty-points payment needs the guest mobile number' USING ERRCODE = '23514';
  END IF;
  _available := public.loyalty_balance(NEW.restaurant_id, _guest, NEW.record_id);
  IF _points > _available THEN
    RAISE EXCEPTION 'The guest has % points to spend', _available USING ERRCODE = '23514';
  END IF;
  -- Spending points at the counter needs the owner's or a manager's code, bound to this bill.
  IF _staff AND NOT public.use_staff_approval(NEW.payload->>'pointsApproval', 'points', NEW.restaurant_id, _uid,
       coalesce(nullif(NEW.payload->>'splitOf', ''), NEW.record_id)) THEN
    RAISE EXCEPTION 'Paying with loyalty points needs the admin code, checked online' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_num(_v text)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT CASE WHEN _v ~ '^-?[0-9]+(\.[0-9]+)?$' THEN _v::numeric ELSE 0 END $function$
;

CREATE OR REPLACE FUNCTION public.guard_restaurant_numbered_records()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  prior public.restaurant_records;
  number_text text;
  request_text text;
  number_series text;
  number_value bigint;
  check_allocation boolean := false;
BEGIN
  IF NEW.kind NOT IN ('order', 'kot') THEN RETURN NEW; END IF;

  SELECT * INTO prior
  FROM public.restaurant_records
  WHERE restaurant_id = NEW.restaurant_id AND kind = NEW.kind AND record_id = NEW.record_id;

  IF FOUND THEN
    IF prior.deleted AND NOT NEW.deleted THEN
      RAISE EXCEPTION 'A centrally deleted record cannot be restored from a stale device.' USING ERRCODE = '42501';
    END IF;
    IF NOT prior.deleted AND NOT NEW.deleted THEN
      IF NEW.kind = 'order' AND prior.payload->>'billNo' LIKE 'POS/%'
         AND NEW.payload->>'billNo' IS DISTINCT FROM prior.payload->>'billNo' THEN
        RAISE EXCEPTION 'A centrally assigned bill number cannot be overwritten.' USING ERRCODE = '42501';
      END IF;
      IF NEW.kind = 'kot' AND prior.payload->>'kotNo' LIKE 'KOT/%'
         AND NEW.payload->>'kotNo' IS DISTINCT FROM prior.payload->>'kotNo' THEN
        RAISE EXCEPTION 'A centrally assigned KOT number cannot be overwritten.' USING ERRCODE = '42501';
      END IF;
      IF NEW.kind = 'order' THEN
        IF coalesce(prior.payload->>'billNo', '') = '' AND coalesce(NEW.payload->>'billNo', '') <> '' THEN
          check_allocation := true;
        END IF;
        IF NEW.payload->>'status' = 'settled' AND coalesce(NEW.payload->>'billNo', '') = '' THEN
          RAISE EXCEPTION 'Update the POS app before creating numbered records.' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
    IF NOT check_allocation THEN RETURN NEW; END IF;
  ELSE
    IF NEW.deleted THEN RETURN NEW; END IF;
    IF NEW.kind = 'order' AND coalesce(NEW.payload->>'billNo', '') = ''
       AND coalesce(NEW.payload->>'status', '') IN ('held', 'void') THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.kind = 'order' THEN
    number_text := NEW.payload->>'billNo';
    request_text := NEW.payload->>'numberRequestId';
    number_series := 'POS';
  ELSE
    number_text := NEW.payload->>'kotNo';
    request_text := coalesce(NEW.payload->>'numberRequestId', NEW.payload->>'submissionId');
    number_series := 'KOT';
  END IF;

  IF coalesce(number_text, '') !~ ('^' || number_series || '/[0-9]{4,}$')
     OR coalesce(request_text, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Update the POS app before creating numbered records.' USING ERRCODE = '42501';
  END IF;

  number_value := substring(number_text from '/([0-9]+)$')::bigint;
  IF NOT EXISTS (
    SELECT 1 FROM public.restaurant_number_allocations a
    WHERE a.restaurant_id = NEW.restaurant_id
      AND a.series = number_series
      AND a.request_id = request_text::uuid
      AND a.sequence_number = number_value
  ) THEN
    RAISE EXCEPTION 'The % number was not allocated for this submission.', number_series USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_settle_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); was_settled boolean := false; mode text; appr uuid; key text; at_ms numeric;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' OR coalesce(NEW.payload->>'status','') <> 'settled' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN was_settled := coalesce(OLD.payload->>'status','') = 'settled'; END IF;
  IF was_settled THEN RETURN NEW; END IF;
  IF is_platform_admin() THEN RETURN NEW; END IF;
  IF NOT has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager','cashier']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner, a manager or a cashier can settle bills';
  END IF;
  IF jsonb_typeof(NEW.payload->'payments') = 'array' AND jsonb_array_length(NEW.payload->'payments') = 0
     AND NOT has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner or a manager can close a no-charge bill';
  END IF;
  IF has_restaurant_role(NEW.restaurant_id, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RETURN NEW; END IF;

  -- Cashier: a real, current sale (loyalty points come from these bills).
  IF jsonb_typeof(NEW.payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.payload->'lines') = 0 THEN
    RAISE EXCEPTION 'A settled bill needs at least one item' USING ERRCODE = '23514';
  END IF;
  IF coalesce(NEW.payload->>'settledAt','') ~ '^[0-9]+(\.[0-9]+)?$' THEN
    at_ms := (NEW.payload->>'settledAt')::numeric;
    IF at_ms < extract(epoch FROM now()) * 1000 - 72 * 3600 * 1000 OR at_ms > extract(epoch FROM now()) * 1000 + 3600 * 1000 THEN
      RAISE EXCEPTION 'A cashier can only settle bills dated today' USING ERRCODE = '23514';
    END IF;
  END IF;

  -- The admin's Settings → Roles choice for Reception.
  SELECT payload #>> '{rolePolicy,cashier,actions,settle}' INTO mode FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  IF mode = 'off' THEN RAISE EXCEPTION 'Settling bills is switched off for Reception'; END IF;
  IF mode = 'pin' THEN
    key := coalesce(nullif(NEW.payload->>'splitOf',''), NEW.record_id);
    SELECT a.id INTO appr FROM settle_approvals a
     WHERE a.id::text = NEW.payload->>'settleApproval'
       AND a.restaurant_id = NEW.restaurant_id AND a.user_id = uid
       AND a.created_at > now() - interval '15 minutes'
       AND (a.bill_key IS NULL OR a.bill_key = key)
     FOR UPDATE;
    IF appr IS NULL THEN
      RAISE EXCEPTION 'Settling this bill needs the admin code, checked online' USING ERRCODE = '42501';
    END IF;
    UPDATE settle_approvals SET bill_key = key WHERE id = appr AND bill_key IS NULL;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_settled_bill_amendment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _o jsonb := OLD.payload; _n jsonb := NEW.payload;
  _first bigint; _old_n int; _new_n int; _reason text;
BEGIN
  IF TG_OP <> 'UPDATE' OR NEW.kind <> 'order' OR NEW.deleted
     OR _o->>'status' IS DISTINCT FROM 'settled' OR _n->>'status' IS DISTINCT FROM 'settled' THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;  -- maintenance

  -- Not a money change (feedback, guest name, a re-push of the same bill): nothing to check.
  IF (_n->'payments') IS NOT DISTINCT FROM (_o->'payments')
     AND (_n->'total') IS NOT DISTINCT FROM (_o->'total')
     AND (_n->'discountPct') IS NOT DISTINCT FROM (_o->'discountPct')
     AND (_n->'discountAmt') IS NOT DISTINCT FROM (_o->'discountAmt')
     AND (_n->'roundOff') IS NOT DISTINCT FROM (_o->'roundOff')
     AND (_n->'taxable') IS NOT DISTINCT FROM (_o->'taxable')
     AND (_n->'amendments') IS NOT DISTINCT FROM (_o->'amendments') THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_restaurant_admin_of(NEW.restaurant_id) THEN
    RAISE EXCEPTION 'Only the owner or a manager can correct a settled bill' USING ERRCODE = '42501';
  END IF;

  IF (_n->'lines') IS DISTINCT FROM (_o->'lines')
     OR (_n->>'billNo') IS DISTINCT FROM (_o->>'billNo')
     OR (_n->'createdAt') IS DISTINCT FROM (_o->'createdAt')
     OR (_n->'settledAt') IS DISTINCT FROM (_o->'settledAt') THEN
    RAISE EXCEPTION 'A correction can change only the payments, discount and round-off' USING ERRCODE = '23514';
  END IF;

  _old_n := CASE WHEN jsonb_typeof(_o->'amendments') = 'array' THEN jsonb_array_length(_o->'amendments') ELSE 0 END;
  _new_n := CASE WHEN jsonb_typeof(_n->'amendments') = 'array' THEN jsonb_array_length(_n->'amendments') ELSE 0 END;
  IF _new_n <> _old_n + 1
     OR (_n->'amendments') - (_new_n - 1) IS DISTINCT FROM coalesce(_o->'amendments', '[]'::jsonb) THEN
    RAISE EXCEPTION 'Each correction must add one entry and keep the earlier ones' USING ERRCODE = '23514';
  END IF;
  _reason := btrim(coalesce(_n->'amendments'->(_new_n - 1)->>'reason', ''));
  IF length(_reason) < 3 OR length(_reason) > 500 THEN
    RAISE EXCEPTION 'A correction needs a reason' USING ERRCODE = '23514';
  END IF;

  IF coalesce(_o->>'originalSettledAt', _o->>'settledAt', '') !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'This bill has no settlement time' USING ERRCODE = '23514';
  END IF;
  _first := coalesce(_o->>'originalSettledAt', _o->>'settledAt')::bigint;
  IF (_n->>'originalSettledAt') IS DISTINCT FROM _first::text THEN
    RAISE EXCEPTION 'The first settlement time must be kept' USING ERRCODE = '23514';
  END IF;
  IF clock_timestamp() > to_timestamp(_first / 1000.0) + interval '48 hours' THEN
    RAISE EXCEPTION 'Settled bills can be corrected only within 48 hours' USING ERRCODE = '23514';
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(_o->'payments', '[]') || coalesce(_n->'payments', '[]')) p
             WHERE p->>'mode' IN ('gift_card', 'points')) THEN
    RAISE EXCEPTION 'Bills paid by gift card or loyalty points can''t be corrected here' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_settled_bill_points_value()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _total numeric; _taxable numeric; _sub numeric; _disc numeric; _round numeric := 0; _allow numeric;
BEGIN
  IF NEW.kind <> 'order' OR NEW.deleted OR NEW.payload->>'status' IS DISTINCT FROM 'settled' THEN RETURN NEW; END IF;
  IF coalesce(NEW.payload->>'billNo', '') = '' THEN
    RAISE EXCEPTION 'A settled bill needs an official bill number' USING ERRCODE = '23514';
  END IF;
  _total := (NEW.payload->>'total')::numeric;
  IF coalesce(NEW.payload->>'roundOff', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    _round := (NEW.payload->>'roundOff')::numeric;
  END IF;
  IF abs(_round) > 100 THEN
    RAISE EXCEPTION 'Round-off on a bill cannot be more than ₹100 either way' USING ERRCODE = '23514';
  END IF;
  _allow := abs(_round) + 0.01;
  IF coalesce(NEW.payload->>'taxable', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    _taxable := (NEW.payload->>'taxable')::numeric;
    IF _taxable > _total + _allow THEN
      RAISE EXCEPTION 'Bill value cannot exceed the settled total' USING ERRCODE = '23514';
    END IF;
  ELSIF coalesce(NEW.payload->>'subtotal', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    _sub := (NEW.payload->>'subtotal')::numeric;
    _disc := CASE WHEN coalesce(NEW.payload->>'discountAmt', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (NEW.payload->>'discountAmt')::numeric ELSE 0 END;
    IF _sub - _disc > _total + greatest(1, _allow) THEN
      RAISE EXCEPTION 'Bill value cannot exceed the settled total' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_staff_bill_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid(); r text; s jsonb; bill text;
  new_pct numeric; old_pct numeric := 0; standing numeric; act text; mode text; lim numeric;
  k text; cancelled boolean := false; old_qty numeric; new_qty numeric; sent_qty numeric; settled_delta numeric; split_qty numeric;
BEGIN
  IF uid IS NULL OR NEW.kind <> 'order' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(OLD.payload->>'status', '') IN ('settled', 'void', 'cancelled') THEN RETURN NEW; END IF;
  IF is_platform_admin() THEN RETURN NEW; END IF;
  SELECT m.role::text INTO r FROM restaurant_members m WHERE m.restaurant_id = NEW.restaurant_id AND m.user_id = uid LIMIT 1;
  IF r IS NULL OR r NOT IN ('cashier', 'captain', 'kitchen') THEN RETURN NEW; END IF;

  SELECT payload INTO s FROM restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
  s := coalesce(s, '{}'::jsonb);
  IF TG_OP = 'UPDATE' AND NEW.payload->>'splitOf' IS DISTINCT FROM OLD.payload->>'splitOf' THEN
    RAISE EXCEPTION 'The original bill of a split cannot be changed' USING ERRCODE = '42501';
  END IF;
  bill := coalesce(nullif(NEW.payload->>'splitOf', ''), NEW.record_id);

  IF r = 'kitchen' AND (TG_OP = 'INSERT' OR NEW.deleted IS DISTINCT FROM OLD.deleted
       OR NEW.payload->'lines' IS DISTINCT FROM OLD.payload->'lines'
       OR NEW.payload->>'status' IS DISTINCT FROM OLD.payload->>'status'
       OR NEW.payload->'kotSubmittedQty' IS DISTINCT FROM OLD.payload->'kotSubmittedQty'
       OR NEW.payload->'kotSettledQty' IS DISTINCT FROM OLD.payload->'kotSettledQty'
       OR NEW.payload->>'discountPct' IS DISTINCT FROM OLD.payload->>'discountPct') THEN
    RAISE EXCEPTION 'The kitchen can''t change bills' USING ERRCODE = '42501';
  END IF;
  IF r = 'captain' AND TG_OP = 'UPDATE'
     AND (NEW.deleted OR coalesce(NEW.payload->>'status', '') IN ('void', 'cancelled'))
     AND jsonb_typeof(OLD.payload->'kotSubmittedQty') = 'object' AND OLD.payload->'kotSubmittedQty' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Only the counter or an admin can cancel a bill the kitchen already has' USING ERRCODE = '42501';
  END IF;

  IF NOT NEW.deleted AND coalesce(NEW.payload->>'status', '') <> 'void' THEN
    IF jsonb_typeof(NEW.payload->'discountPct') <> 'number'
       OR guard_num(NEW.payload->>'discountPct') NOT BETWEEN 0 AND 100
       OR abs(guard_num(NEW.payload->>'discountAmt') - round(guard_num(NEW.payload->>'subtotal') * guard_num(NEW.payload->>'discountPct') / 100, 2)) > 0.01 THEN
      RAISE EXCEPTION 'The discount amount must match the bill percentage' USING ERRCODE = '42501';
    END IF;
  END IF;

  new_pct := guard_num(NEW.payload->>'discountPct');
  IF TG_OP = 'UPDATE' THEN
    old_pct := guard_num(OLD.payload->>'discountPct');
  ELSIF nullif(NEW.payload->>'splitOf', '') IS NOT NULL THEN
    SELECT guard_num(p.payload->>'discountPct') INTO old_pct FROM restaurant_records p
     WHERE p.restaurant_id = NEW.restaurant_id AND p.kind = 'order' AND p.record_id = NEW.payload->>'splitOf';
    old_pct := coalesce(old_pct, 0);
  END IF;
  IF new_pct <> old_pct AND coalesce(NEW.payload->>'status', '') <> 'void' THEN
    SELECT guard_num(c.payload->>'discountPct') INTO standing FROM restaurant_records c
     WHERE c.restaurant_id = NEW.restaurant_id AND c.kind = 'customer' AND NOT c.deleted
       AND c.record_id = nullif(NEW.payload->>'customerId', '');
    IF standing IS NULL OR standing <> new_pct THEN
      act := CASE WHEN new_pct >= 100 THEN 'nc' ELSE 'discount' END;
      mode := coalesce(s #>> ARRAY['rolePolicy', r, 'actions', act],
                       CASE WHEN r = 'cashier' AND act = 'discount' THEN 'on' ELSE 'off' END);
      IF mode = 'off' THEN
        RAISE EXCEPTION '% is switched off for this role. Ask the owner or a manager.', CASE WHEN act = 'nc' THEN 'NC (complimentary)' ELSE 'Discount' END USING ERRCODE = '42501';
      END IF;
      lim := CASE WHEN s->>'staffDiscountLimit' ~ '^[0-9]+(\.[0-9]+)?$' THEN (s->>'staffDiscountLimit')::numeric ELSE 10 END;
      IF act = 'discount' AND new_pct > lim THEN
        RAISE EXCEPTION 'A % percent discount is above the staff limit of % percent. Ask the owner or a manager.', new_pct, lim USING ERRCODE = '42501';
      END IF;
      IF mode = 'pin' AND NOT use_staff_approval(NEW.payload->>'discountApproval', 'discount', NEW.restaurant_id, uid, bill) THEN
        RAISE EXCEPTION 'This discount needs the admin code, checked online' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    mode := CASE WHEN r = 'kitchen' THEN 'off' ELSE coalesce(s #>> ARRAY['rolePolicy', r, 'actions', 'kotEdit'], 'on') END;
    IF mode <> 'on' THEN
      FOR k IN SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(OLD.payload->'kotSubmittedQty') = 'object' THEN OLD.payload->'kotSubmittedQty' ELSE '{}'::jsonb END) LOOP
        SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO old_qty
          FROM jsonb_array_elements(coalesce(OLD.payload->'lines', '[]'::jsonb)) l WHERE l->>'itemId' = k;
        SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO new_qty
          FROM jsonb_array_elements(coalesce(NEW.payload->'lines', '[]'::jsonb)) l WHERE l->>'itemId' = k;
        IF NEW.deleted THEN new_qty := 0; END IF;
        sent_qty := least(old_qty, greatest(0, guard_num(OLD.payload #>> ARRAY['kotSubmittedQty', k])));
        settled_delta := greatest(0, guard_num(NEW.payload #>> ARRAY['kotSettledQty', k]) - guard_num(OLD.payload #>> ARRAY['kotSettledQty', k]));
        IF settled_delta > 0 THEN
          SELECT coalesce(sum(guard_num(l->>'qty')), 0) INTO split_qty
            FROM restaurant_records p CROSS JOIN LATERAL jsonb_array_elements(coalesce(p.payload->'lines', '[]'::jsonb)) l
            WHERE p.restaurant_id = NEW.restaurant_id AND p.kind = 'order' AND NOT p.deleted
              AND p.payload->>'splitOf' = OLD.record_id AND p.payload->>'status' = 'settled' AND l->>'itemId' = k;
          IF split_qty < guard_num(NEW.payload #>> ARRAY['kotSettledQty', k]) THEN
            settled_delta := 0;
          END IF;
        END IF;
        IF new_qty + settled_delta < sent_qty THEN cancelled := true; EXIT; END IF;
        IF guard_num(NEW.payload #>> ARRAY['kotSubmittedQty', k]) + guard_num(NEW.payload #>> ARRAY['kotSettledQty', k])
           < guard_num(OLD.payload #>> ARRAY['kotSubmittedQty', k]) + guard_num(OLD.payload #>> ARRAY['kotSettledQty', k]) THEN
          cancelled := true; EXIT;
        END IF;
      END LOOP;
      IF cancelled THEN
        IF mode = 'off' THEN
          RAISE EXCEPTION 'Cancelling items the kitchen already has is switched off for this role. Ask the owner or a manager.' USING ERRCODE = '42501';
        END IF;
        IF NOT use_staff_approval(NEW.payload->>'kotEditApproval', 'kot_edit', NEW.restaurant_id, uid, bill) THEN
          RAISE EXCEPTION 'Cancelling items the kitchen already has needs the admin code, checked online' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guest_order_marketing(_id uuid, _token uuid, _opt_in boolean, _source text DEFAULT ''::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE clean text := left(regexp_replace(lower(coalesce(_source, '')), '[^a-z0-9-]', '', 'g'), 24);
BEGIN
  UPDATE guest_orders
     SET whatsapp_opt_in = coalesce(_opt_in, false),
         opt_in_at = CASE WHEN coalesce(_opt_in, false) THEN now() ELSE NULL END,
         source = clean
   WHERE id = _id AND token = _token AND created_at > now() - interval '1 day';
  RETURN FOUND;
END $function$
;

CREATE OR REPLACE FUNCTION public.guest_order_pay_state_default()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  outlet public.restaurants;
  settings jsonb;
  room_service boolean := false;
BEGIN
  SELECT * INTO outlet FROM public.restaurants WHERE id = NEW.restaurant_id;
  IF outlet.id IS NULL THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  NEW.pay_proof := NULL;
  NEW.paid_at := NULL;
  NEW.confirmed_at := NULL;
  IF NEW.payment = 'platform' THEN
    IF NEW.platform IS NULL THEN RAISE EXCEPTION 'Unknown payment option'; END IF;
    NEW.pay_state := 'paid';
    NEW.paid_at := now();
    RETURN NEW;
  END IF;
  IF NEW.channel = 'table' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.restaurant_records
      WHERE restaurant_id = NEW.restaurant_id AND kind = 'table' AND record_id = NEW.table_id AND NOT deleted
        AND trim(coalesce(payload ->> 'section', '')) ~* '^rooms?$'
        AND (coalesce(outlet.ordering #> '{rooms,on}', '[]'::jsonb) ? NEW.table_id
          OR coalesce(outlet.ordering #> '{rooms,priority}', '[]'::jsonb) ? NEW.table_id)
    ) INTO room_service;
  END IF;
  IF NEW.payment = 'counter' THEN
    IF NOT room_service THEN
      RAISE EXCEPTION 'Pay at counter is only available for in-house room service. Please choose UPI.';
    END IF;
    NEW.pay_state := 'none';
  ELSIF NEW.payment = 'upi' THEN
    SELECT payload INTO settings FROM public.restaurant_records
      WHERE restaurant_id = NEW.restaurant_id AND kind = 'settings' AND NOT deleted LIMIT 1;
    IF NOT coalesce((outlet.ordering ->> 'upi')::boolean, false)
       OR length(trim(coalesce(settings ->> 'upiVpa', ''))) = 0 THEN
      RAISE EXCEPTION 'UPI ordering is unavailable right now. Please contact the restaurant.';
    END IF;
    NEW.pay_state := 'awaiting_confirm';
  ELSE
    RAISE EXCEPTION 'Unknown payment option';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guest_order_status(_id uuid, _token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('id', g.id, 'code', g.code, 'channel', g.channel, 'status', g.status, 'reason', g.reason,
    'tableLabel', g.table_label, 'lines', g.lines, 'subtotal', g.subtotal, 'payment', g.payment, 'billNo', g.bill_no,
    'createdAt', g.created_at, 'updatedAt', g.updated_at, 'pickupAt', g.pickup_at, 'orderType', g.order_type,
    'payState', g.pay_state, 'upiRef', g.upi_ref, 'paidAt', g.paid_at)
  FROM guest_orders g WHERE g.id = _id AND g.token = _token
$function$
;

CREATE OR REPLACE FUNCTION public.guest_order_update(_id uuid, _token uuid, _cancel boolean DEFAULT false, _upi_ref text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g public.guest_orders;
BEGIN
  SELECT * INTO g FROM public.guest_orders WHERE id = _id AND token = _token FOR UPDATE;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF _cancel THEN
    IF g.status = 'cancelled' AND g.reason = 'Cancelled by guest' THEN RETURN 'cancelled'; END IF;
    IF clock_timestamp() > g.created_at + interval '1 minute' THEN RAISE EXCEPTION 'The one-minute cancellation window has ended. Please contact the restaurant.'; END IF;
    IF g.status <> 'new' THEN RAISE EXCEPTION 'The kitchen has already accepted this order. Please ask the staff.'; END IF;
    UPDATE public.guest_orders SET status = 'cancelled', reason = 'Cancelled by guest' WHERE id = g.id;
    RETURN 'cancelled';
  END IF;
  IF _upi_ref IS NOT NULL THEN
    IF g.status IN ('cancelled','rejected','completed') THEN RAISE EXCEPTION 'This order is closed'; END IF;
    UPDATE public.guest_orders SET upi_ref = left(regexp_replace(_upi_ref, '[^A-Za-z0-9]', '', 'g'), 40), payment = 'upi' WHERE id = g.id;
  END IF;
  RETURN g.status;
END $function$
;

CREATE OR REPLACE FUNCTION public.guest_reservation_status(_id uuid, _token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('id',id,'table_label',table_label,'section',section,'party_size',party_size,'arrival_at',arrival_at,'end_at',end_at,'status',status) FROM public.guest_reservations WHERE id=_id AND token=_token
$function$
;

CREATE OR REPLACE FUNCTION public.has_restaurant_role(_rid uuid, _uid uuid, _roles public.restaurant_role[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT _uid = auth.uid()
     AND EXISTS (
       SELECT 1
       FROM public.restaurant_members
       WHERE restaurant_id = _rid
         AND user_id = auth.uid()
         AND role = ANY(_roles)
     );
$function$
;

CREATE OR REPLACE FUNCTION public.is_account_member(_account uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM restaurants r JOIN restaurant_members m ON m.restaurant_id = r.id
                 WHERE r.account_id = _account AND m.user_id = auth.uid());
$function$
;

CREATE OR REPLACE FUNCTION public.is_account_owner(_account uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM accounts WHERE id = _account AND owner_id = auth.uid())
      OR EXISTS (SELECT 1 FROM restaurants r JOIN restaurant_members m ON m.restaurant_id = r.id
                 WHERE r.account_id = _account AND m.user_id = auth.uid() AND m.role = 'owner')
$function$
;

CREATE OR REPLACE FUNCTION public.is_member(_rid uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT _uid = auth.uid()
     AND EXISTS (
       SELECT 1
       FROM public.restaurant_members
       WHERE restaurant_id = _rid AND user_id = auth.uid()
     );
$function$
;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM auth.users u JOIN platform_admin_emails e ON e.email = lower(u.email) WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL)) $function$
;

CREATE OR REPLACE FUNCTION public.is_restaurant_admin(_restaurant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.restaurant_members
    WHERE restaurant_id = _restaurant_id AND user_id = auth.uid() AND role IN ('owner', 'manager')
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_restaurant_admin_of(_rid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT has_restaurant_role(_rid, auth.uid(), ARRAY['owner','manager']::restaurant_role[]) $function$
;

CREATE OR REPLACE FUNCTION public.is_restaurant_member(_restaurant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.restaurant_members
    WHERE restaurant_id = _restaurant_id AND user_id = auth.uid()
  );
$function$
;

CREATE OR REPLACE FUNCTION public.issue_gift_card(_restaurant uuid, _amount numeric, _guest_name text DEFAULT NULL::text, _guest_phone text DEFAULT NULL::text, _expires_on date DEFAULT NULL::date)
 RETURNS public.gift_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE _acc uuid; _code text; _card gift_cards;
BEGIN
  IF NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN RAISE EXCEPTION 'Only the owner can issue gift cards' USING ERRCODE = '42501'; END IF;
  SELECT account_id INTO _acc FROM restaurants WHERE id = _restaurant;
  IF _acc IS NULL THEN RAISE EXCEPTION 'Outlet not found'; END IF;
  IF NOT public.account_feature(_acc, 'gift_cards') THEN RAISE EXCEPTION 'Gift cards are not part of this plan'; END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 100000 THEN RAISE EXCEPTION 'Amount must be between 1 and 100000'; END IF;
  IF _expires_on IS NOT NULL AND _expires_on < current_date THEN RAISE EXCEPTION 'Expiry date is in the past'; END IF;
  LOOP
    _code := 'GC' || upper(substr(translate(encode(gen_random_bytes(8), 'base64'), '+/=0O1Il', ''), 1, 8));
    EXIT WHEN length(_code) = 10 AND NOT EXISTS (SELECT 1 FROM gift_cards WHERE code = _code);
  END LOOP;
  INSERT INTO gift_cards(account_id, code, initial_amount, balance, issued_restaurant_id, guest_name, guest_phone, expires_on, created_by)
  VALUES (_acc, _code, round(_amount, 2), round(_amount, 2), _restaurant, nullif(trim(_guest_name), ''), nullif(trim(_guest_phone), ''), _expires_on, auth.uid())
  RETURNING * INTO _card;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, by_user) VALUES (_card.id, _acc, _restaurant, 'issue', _card.initial_amount, auth.uid());
  RETURN _card;
END $function$
;

CREATE OR REPLACE FUNCTION public.issue_gift_card_paid(_restaurant uuid, _amount numeric, _guest_name text, _guest_phone text, _pay_mode text, _pay_ref text DEFAULT NULL::text, _expires_on date DEFAULT NULL::date)
 RETURNS public.gift_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE _acc uuid; _code text; _card gift_cards; _phone text := regexp_replace(coalesce(_guest_phone,''), '\D', '', 'g');
BEGIN
  IF NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN RAISE EXCEPTION 'Only the owner can issue gift cards' USING ERRCODE = '42501'; END IF;
  SELECT account_id INTO _acc FROM restaurants WHERE id = _restaurant;
  IF _acc IS NULL THEN RAISE EXCEPTION 'Outlet not found'; END IF;
  IF NOT public.account_feature(_acc, 'gift_cards') THEN RAISE EXCEPTION 'Gift cards are not part of this plan'; END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 100000 THEN RAISE EXCEPTION 'Amount must be between 1 and 100000'; END IF;
  IF length(trim(coalesce(_guest_name,''))) < 2 OR length(_phone) < 10 THEN RAISE EXCEPTION 'Enter the buyer''s name and mobile number' USING ERRCODE = '22023'; END IF;
  IF _pay_mode IS NULL OR _pay_mode NOT IN ('cash','upi','card','bank') THEN RAISE EXCEPTION 'Choose how the guest paid for the card' USING ERRCODE = '22023'; END IF;
  IF _pay_mode <> 'cash' AND length(trim(coalesce(_pay_ref,''))) < 4 THEN RAISE EXCEPTION 'Enter the payment reference (UPI/card/bank)' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM staff_logins s JOIN restaurant_members m ON m.user_id = s.user_id
             WHERE m.restaurant_id IN (SELECT id FROM restaurants WHERE account_id = _acc)
               AND right(regexp_replace(coalesce(s.whatsapp,''), '\D', '', 'g'), 10) = right(_phone, 10)) THEN
    RAISE EXCEPTION 'Gift cards can''t be issued to staff' USING ERRCODE = '42501';
  END IF;
  IF _expires_on IS NOT NULL AND _expires_on < current_date THEN RAISE EXCEPTION 'Expiry date is in the past'; END IF;
  LOOP
    _code := 'GC' || upper(substr(translate(encode(gen_random_bytes(8), 'base64'), '+/=0O1Il', ''), 1, 8));
    EXIT WHEN length(_code) = 10 AND NOT EXISTS (SELECT 1 FROM gift_cards WHERE code = _code);
  END LOOP;
  INSERT INTO gift_cards(account_id, code, initial_amount, balance, issued_restaurant_id, guest_name, guest_phone, expires_on, created_by, status)
  VALUES (_acc, _code, round(_amount, 2), round(_amount, 2), _restaurant, trim(_guest_name), _phone, _expires_on, auth.uid(), 'pending')
  RETURNING * INTO _card;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, by_user, pay_mode, pay_ref)
  VALUES (_card.id, _acc, _restaurant, 'issue', _card.initial_amount, auth.uid(), _pay_mode, nullif(trim(_pay_ref), ''));
  RETURN _card;
END $function$
;

CREATE OR REPLACE FUNCTION public.keep_price_for_current_customers()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE acc record;
BEGIN
  IF NEW.monthly_price IS NOT DISTINCT FROM OLD.monthly_price
     AND NEW.included_rooms IS NOT DISTINCT FROM OLD.included_rooms
     AND NEW.extra_room_price IS NOT DISTINCT FROM OLD.extra_room_price THEN
    RETURN NEW;
  END IF;
  FOR acc IN
    UPDATE accounts SET custom_price = OLD.monthly_price, custom_included_rooms = OLD.included_rooms,
      custom_extra_room_price = OLD.extra_room_price,
      price_note = format('Kept at the earlier %s price when the plan changed on %s', OLD.name, to_char(now() AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY')),
      price_set_at = now()
    WHERE plan_id = OLD.id AND custom_price IS NULL AND NOT complimentary AND status IN ('active', 'past_due', 'trialing')
    RETURNING id
  LOOP
    INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (acc.id, 'price_kept', jsonb_build_object(
      'plan', OLD.id, 'price', OLD.monthly_price, 'includedRooms', OLD.included_rooms, 'extraRoomPrice', OLD.extra_room_price,
      'newPrice', NEW.monthly_price), auth.uid());
  END LOOP;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.link_bill_gift_card()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _gift jsonb; _n integer; _acc uuid; _card public.gift_cards; _event public.gift_card_events; _amount numeric; _code text;
BEGIN
 IF NEW.kind <> 'order' THEN RETURN NEW; END IF;
 SELECT * INTO _event FROM public.gift_card_events WHERE restaurant_id=NEW.restaurant_id AND order_uid=NEW.record_id AND kind='redeem';
 SELECT count(*) INTO _n FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.payload->'payments')='array' THEN NEW.payload->'payments' ELSE '[]'::jsonb END) p WHERE p->>'mode'='gift_card';
 IF _event.id IS NOT NULL AND (NEW.deleted OR NEW.payload->>'status' IS DISTINCT FROM 'settled' OR _n<>1) THEN RAISE EXCEPTION 'A redeemed gift-card bill cannot be removed or reopened'; END IF;
 IF NEW.deleted OR NEW.payload->>'status' IS DISTINCT FROM 'settled' OR _n=0 THEN RETURN NEW; END IF;
 IF _n<>1 THEN RAISE EXCEPTION 'Use one gift card per bill'; END IF;
 IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.restaurant_members WHERE restaurant_id=NEW.restaurant_id AND user_id=auth.uid() AND role IN ('owner','manager','cashier')) THEN RAISE EXCEPTION 'Only billing staff can settle gift cards' USING ERRCODE='42501'; END IF;
 SELECT p INTO _gift FROM jsonb_array_elements(NEW.payload->'payments') p WHERE p->>'mode'='gift_card';
 _amount:=round((_gift->>'amount')::numeric,2); _code:=upper(regexp_replace(coalesce(_gift->>'giftCardCode',''),'\s','','g'));
 SELECT account_id INTO _acc FROM public.restaurants WHERE id=NEW.restaurant_id;
 SELECT * INTO _card FROM public.gift_cards WHERE account_id=_acc AND code=_code FOR UPDATE;
 IF _card.id IS NULL THEN RAISE EXCEPTION 'No gift card with that code in this brand'; END IF;
 IF _event.id IS NOT NULL THEN
  IF _event.card_id<>_card.id OR _event.amount<>_amount THEN RAISE EXCEPTION 'Gift-card payment cannot be changed after redemption'; END IF;
  RETURN NEW;
 END IF;
 IF NOT public.account_feature(_acc,'gift_cards') THEN RAISE EXCEPTION 'Gift cards are not part of this plan'; END IF;
 IF _card.status<>'active' THEN RAISE EXCEPTION 'This gift card has been cancelled'; END IF;
 IF _card.expires_on IS NOT NULL AND _card.expires_on<current_date THEN RAISE EXCEPTION 'This gift card has expired'; END IF;
 IF _amount<=0 OR _amount>_card.balance THEN RAISE EXCEPTION 'Insufficient gift card balance'; END IF;
 UPDATE public.gift_cards SET balance=balance-_amount WHERE id=_card.id;
 INSERT INTO public.gift_card_events(card_id,account_id,restaurant_id,kind,amount,bill_no,order_uid,by_user) VALUES(_card.id,_acc,NEW.restaurant_id,'redeem',_amount,NEW.payload->>'billNo',NEW.record_id,auth.uid());
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.log_plan_catalogue_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  o jsonb := CASE WHEN TG_OP = 'INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
  n jsonb := CASE WHEN TG_OP = 'DELETE' THEN '{}'::jsonb ELSE to_jsonb(NEW) END;
  changes jsonb := '[]'::jsonb;
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['name', 'monthly_price', 'billdesk_seats', 'waiter_seats', 'admin_seats', 'max_outlets', 'active', 'quote', 'tagline'] LOOP
    IF (o -> f) IS DISTINCT FROM (n -> f) THEN
      changes := changes || jsonb_build_object('field', f, 'from', o -> f, 'to', n -> f);
    END IF;
  END LOOP;
  FOR f IN SELECT DISTINCT k FROM (
      SELECT jsonb_object_keys(coalesce(o -> 'features', '{}'::jsonb)) k
      UNION SELECT jsonb_object_keys(coalesce(n -> 'features', '{}'::jsonb))) keys LOOP
    IF coalesce((o #>> ARRAY['features', f])::boolean, false) IS DISTINCT FROM coalesce((n #>> ARRAY['features', f])::boolean, false) THEN
      changes := changes || jsonb_build_object('field', 'feature:' || f,
        'from', coalesce((o #>> ARRAY['features', f])::boolean, false), 'to', coalesce((n #>> ARRAY['features', f])::boolean, false));
    END IF;
  END LOOP;
  IF TG_OP = 'UPDATE' AND jsonb_array_length(changes) = 0 THEN RETURN NULL; END IF;
  INSERT INTO account_events (account_id, kind, detail, by_user)
  VALUES (NULL, 'catalogue_changed', jsonb_build_object(
    'plan', coalesce(n ->> 'id', o ->> 'id'), 'planName', coalesce(n ->> 'name', o ->> 'name'),
    'op', lower(TG_OP), 'changes', changes), auth.uid());
  RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.log_qr_scan(_slug text, _source text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rid uuid; clean text := left(regexp_replace(lower(coalesce(_source, '')), '[^a-z0-9-]', '', 'g'), 24);
BEGIN
  SELECT id INTO rid FROM restaurants WHERE slug = lower(trim(_slug));
  IF rid IS NULL THEN RETURN; END IF;
  IF clean = '' THEN clean := 'direct'; END IF;
  INSERT INTO qr_scans (restaurant_id, day, source, scans)
  VALUES (rid, (now() AT TIME ZONE 'Asia/Kolkata')::date, clean, 1)
  ON CONFLICT (restaurant_id, day, source) DO UPDATE SET scans = qr_scans.scans + 1;
END $function$
;

CREATE OR REPLACE FUNCTION public.loyalty_balance(_restaurant uuid, _guest text, _exclude_order text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _customer jsonb; _settings jsonb; _order jsonb; _line jsonb;
  _pct numeric := 0; _adjustment numeric := 0;
  _earned numeric := 0; _redeemed numeric := 0;
  _visits integer := 0; _valid boolean; _sum numeric; _subtotal numeric;
  _qty numeric; _received numeric; _total numeric; _value numeric;
BEGIN
  IF coalesce(_guest, '') !~ '^[0-9]{10}$' THEN RETURN 0; END IF;

  -- Serialize redemptions for one guest. Two counters cannot spend the same balance.
  SELECT r.payload INTO _customer FROM public.restaurant_records r
   WHERE r.restaurant_id = _restaurant AND r.kind = 'customer' AND r.record_id = _guest AND NOT r.deleted
   ORDER BY r.updated_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF coalesce(_customer->>'pointsAdjustment', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    _adjustment := (_customer->>'pointsAdjustment')::numeric;
  END IF;

  SELECT r.payload INTO _settings FROM public.restaurant_records r
   WHERE r.restaurant_id = _restaurant AND r.kind = 'settings' AND NOT r.deleted
   ORDER BY r.updated_at DESC LIMIT 1;
  IF coalesce(_settings->>'loyaltyPct', '') ~ '^[0-9]+(\.[0-9]+)?$' THEN
    _pct := (_settings->>'loyaltyPct')::numeric;
  END IF;

  FOR _order IN
    SELECT r.payload FROM public.restaurant_records r
     WHERE r.restaurant_id = _restaurant AND r.kind = 'order' AND NOT r.deleted
       AND r.record_id IS DISTINCT FROM _exclude_order
       AND r.payload->>'status' = 'settled'
       AND public.loyalty_phone(r.payload #>> '{customer,phone}') = _guest
     ORDER BY CASE WHEN coalesce(r.payload->>'createdAt', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
                   THEN (r.payload->>'createdAt')::numeric ELSE 0 END, r.record_id
  LOOP
    SELECT coalesce(sum((p->>'amount')::numeric), 0) INTO _sum
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_order->'payments') = 'array'
                                     THEN _order->'payments' ELSE '[]'::jsonb END) p
     WHERE p->>'mode' = 'points' AND coalesce(p->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$';
    _redeemed := _redeemed + _sum;

    _valid := coalesce(_order->>'billNo', '') <> ''
      AND _order->>'loyaltyEligible' IS DISTINCT FROM 'false'
      AND jsonb_typeof(_order->'lines') = 'array'
      AND jsonb_array_length(_order->'lines') > 0
      AND coalesce(_order->>'subtotal', '') ~ '^-?[0-9]+(\.[0-9]+)?$';
    _sum := 0;
    IF _valid THEN
      FOR _line IN SELECT * FROM jsonb_array_elements(_order->'lines') LOOP
        IF coalesce(_line->>'qty', '') !~ '^[0-9]+(\.[0-9]+)?$'
           OR coalesce(_line->>'price', '') !~ '^[0-9]+(\.[0-9]+)?$' THEN
          _valid := false; EXIT;
        END IF;
        _qty := (_line->>'qty')::numeric;
        IF _qty <= 0 OR _qty > 999 THEN _valid := false; EXIT; END IF;
        _sum := _sum + _qty * (_line->>'price')::numeric;
      END LOOP;
      _subtotal := (_order->>'subtotal')::numeric;
      _valid := _valid AND abs(_subtotal - _sum) <= 1;
    END IF;

    -- The first five visits qualify the guest but do not themselves earn.
    IF _visits >= 5 AND _valid AND coalesce(_order->>'total', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
      SELECT coalesce(sum((p->>'amount')::numeric), 0) INTO _received
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_order->'payments') = 'array'
                                       THEN _order->'payments' ELSE '[]'::jsonb END) p
       WHERE p->>'mode' IN ('cash', 'upi', 'card', 'wallet')
         AND coalesce(p->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$';
      _total := (_order->>'total')::numeric;
      IF coalesce(_order->>'taxable', '') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
        _value := (_order->>'taxable')::numeric;
      ELSE
        _value := greatest(0, _subtotal - CASE WHEN coalesce(_order->>'discountAmt', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
                                               THEN (_order->>'discountAmt')::numeric ELSE 0 END);
      END IF;
      _earned := _earned + floor(greatest(0, least(_value, _total, _received)) * _pct / 100);
    END IF;
    _visits := _visits + 1;
  END LOOP;

  RETURN greatest(0, floor(_earned - _redeemed + _adjustment))::integer;
END $function$
;

CREATE OR REPLACE FUNCTION public.loyalty_phone(raw text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN length(d) >= 10 THEN right(d, 10) END
  FROM (SELECT regexp_replace(coalesce(raw, ''), '[^0-9]', '', 'g') AS d) s
$function$
;

CREATE OR REPLACE FUNCTION public.manage_guest_reservation(_id uuid, _status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g public.guest_reservations;
BEGIN
 SELECT * INTO g FROM public.guest_reservations WHERE id=_id;
 IF g.id IS NULL OR NOT public.has_restaurant_role(g.restaurant_id,auth.uid(),ARRAY['owner','manager','cashier','captain']::public.restaurant_role[]) THEN RAISE EXCEPTION 'Not permitted'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(g.restaurant_id::text,0));
 SELECT * INTO g FROM public.guest_reservations WHERE id=_id FOR UPDATE;
 IF NOT ((_status IN ('confirmed','rejected') AND g.status='pending') OR (_status='arrived' AND g.status='confirmed') OR (_status='cancelled' AND g.status IN ('pending','confirmed','arrived'))) THEN RAISE EXCEPTION 'Reservation has changed. Refresh before continuing.'; END IF;
 IF _status IN ('confirmed','arrived') AND g.end_at<=now() THEN RAISE EXCEPTION 'This arrival slot has ended'; END IF;
 IF _status IN ('confirmed','arrived') AND g.table_id IS NULL THEN RAISE EXCEPTION 'Allot a table first'; END IF;
 IF _status IN ('confirmed','arrived') AND EXISTS(SELECT 1 FROM public.guest_reservations x WHERE x.restaurant_id=g.restaurant_id AND x.table_id=g.table_id AND x.id<>g.id AND x.status IN ('pending','confirmed','arrived') AND x.arrival_at<g.end_at AND x.end_at>g.arrival_at) THEN RAISE EXCEPTION 'Another reservation overlaps this slot'; END IF;
 UPDATE public.guest_reservations SET status=_status,updated_at=now() WHERE id=_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.member_account_feature(_account uuid, _feature text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN auth.uid() IS NOT NULL AND _account IS NOT NULL AND public.is_account_member(_account)
    THEN public.account_feature(_account, _feature) ELSE false END
$function$
;

CREATE OR REPLACE FUNCTION public.outlet_purchases(_outlets uuid[], _from timestamp with time zone, _to timestamp with time zone)
 RETURNS TABLE(restaurant_id uuid, day date, entries bigint, spend numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH e AS (
    SELECT r.restaurant_id,
           (to_timestamp((r.payload ->> 'at')::numeric / 1000))::date AS day,
           r.payload ->> 'type' AS type,
           r.record_id,
           r.payload -> 'items' AS items
    FROM restaurant_records r
    WHERE r.restaurant_id = ANY(_outlets)
      AND r.kind = 'stock_entry'
      AND NOT r.deleted
      AND r.payload ->> 'type' IN ('purchase', 'return')
      AND coalesce(r.payload #>> '{approval,status}', 'approved') = 'approved'
      AND to_timestamp((r.payload ->> 'at')::numeric / 1000) >= _from
      AND to_timestamp((r.payload ->> 'at')::numeric / 1000) <= _to
  ), lines AS (
    SELECT e.restaurant_id, e.day, e.type, e.record_id,
           coalesce(sum(abs((i ->> 'qty')::numeric) * coalesce((i ->> 'unitCost')::numeric, 0)), 0) AS amount
    FROM e LEFT JOIN LATERAL jsonb_array_elements(coalesce(e.items, '[]'::jsonb)) i ON true
    GROUP BY e.restaurant_id, e.day, e.type, e.record_id
  )
  SELECT l.restaurant_id, l.day,
         count(*) FILTER (WHERE l.type = 'purchase') AS entries,
         coalesce(sum(CASE WHEN l.type = 'purchase' THEN l.amount ELSE -l.amount END), 0) AS spend
  FROM lines l
  GROUP BY l.restaurant_id, l.day
  ORDER BY l.day
$function$
;

CREATE OR REPLACE FUNCTION public.outlet_sales(_outlets uuid[], _from timestamp with time zone, _to timestamp with time zone)
 RETURNS TABLE(restaurant_id uuid, day date, bills bigint, net numeric, tax numeric, dine_in numeric, takeaway numeric, delivery numeric, aggregator numeric, guest_ordered numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH o AS (
    SELECT r.restaurant_id, r.payload,
           to_timestamp((r.payload ->> 'createdAt')::numeric / 1000) AS at
    FROM restaurant_records r
    WHERE r.restaurant_id = ANY(_outlets) AND r.kind = 'order' AND NOT r.deleted
      AND r.updated_at >= _from
      AND r.payload ->> 'status' = 'settled'
      AND (r.payload ->> 'createdAt') ~ '^[0-9]+(\.[0-9]+)?$'
  )
  SELECT o.restaurant_id, (o.at AT TIME ZONE 'Asia/Kolkata')::date AS day, count(*),
    sum(coalesce((o.payload ->> 'total')::numeric, 0)),
    sum(coalesce((o.payload ->> 'cgst')::numeric, 0) + coalesce((o.payload ->> 'sgst')::numeric, 0)),
    sum(CASE WHEN o.payload ->> 'orderType' = 'dine-in' THEN coalesce((o.payload ->> 'total')::numeric, 0) ELSE 0 END),
    sum(CASE WHEN o.payload ->> 'orderType' = 'takeaway' THEN coalesce((o.payload ->> 'total')::numeric, 0) ELSE 0 END),
    sum(CASE WHEN o.payload ->> 'orderType' = 'delivery' THEN coalesce((o.payload ->> 'total')::numeric, 0) ELSE 0 END),
    sum(CASE WHEN o.payload ->> 'orderType' IN ('swiggy','zomato') THEN coalesce((o.payload ->> 'total')::numeric, 0) ELSE 0 END),
    sum(CASE WHEN o.payload ->> 'source' IN ('qr','online') THEN coalesce((o.payload ->> 'total')::numeric, 0) ELSE 0 END)
  FROM o WHERE o.at >= _from AND o.at < _to
  GROUP BY 1, 2 ORDER BY 2, 1
$function$
;

CREATE OR REPLACE FUNCTION public.place_guest_order(_slug text, _channel text, _table_id text, _name text, _phone text, _note text, _lines jsonb, _payment text DEFAULT 'counter'::text, _pickup_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  rr restaurants; enabled boolean; tlabel text; line jsonb; item jsonb; variant jsonb; addon jsonb; addon_id text;
  qty integer; price numeric; lname text; out_lines jsonb := '[]'::jsonb; subtotal numeric := 0; order_type text;
  digits text := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g'); new_id uuid; new_token uuid; new_code text; min_order numeric;
  addon_names text; addon_ids jsonb;
BEGIN
  SELECT * INTO rr FROM restaurants WHERE slug = lower(trim(_slug));
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  IF _channel NOT IN ('table', 'online') THEN RAISE EXCEPTION 'Unknown order type'; END IF;
  enabled := CASE WHEN _channel = 'table'
    THEN coalesce((rr.ordering ->> 'table')::boolean, false) AND account_feature(rr.account_id, 'qr_ordering')
    ELSE coalesce((rr.ordering ->> 'online')::boolean, false) AND account_feature(rr.account_id, 'online_ordering') END;
  IF NOT enabled OR coalesce((rr.ordering ->> 'paused')::boolean, false) THEN
    RAISE EXCEPTION 'This restaurant is not taking orders here right now. Please ask the staff.';
  END IF;
  IF _payment NOT IN ('counter', 'upi') THEN RAISE EXCEPTION 'Unknown payment option'; END IF;
  IF _channel = 'table' THEN
    SELECT payload ->> 'label' INTO tlabel FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted;
    IF tlabel IS NULL THEN RAISE EXCEPTION 'This table QR code is out of date. Please ask the staff.'; END IF;
    IF EXISTS (SELECT 1 FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted AND trim(coalesce(payload ->> 'section', '')) ~* '^rooms?$')
       AND NOT (coalesce(rr.ordering #> '{rooms,on}', '[]'::jsonb) ? _table_id OR coalesce(rr.ordering #> '{rooms,priority}', '[]'::jsonb) ? _table_id) THEN
      RAISE EXCEPTION 'Room service by QR is off for this room. Please call reception to order.';
    END IF;
    order_type := 'dine-in';
  ELSE
    IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Please enter your name'; END IF;
    IF length(digits) < 10 OR length(digits) > 13 THEN RAISE EXCEPTION 'Please enter a valid mobile number'; END IF;
    order_type := 'takeaway';
  END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) = 0 THEN RAISE EXCEPTION 'Your order is empty'; END IF;
  IF jsonb_array_length(_lines) > 40 THEN RAISE EXCEPTION 'Too many dishes in one order'; END IF;
  -- Waiting (not yet accepted) orders: a busy table may send several in a row from different phones;
  -- a pickup phone stays tightly limited. Accepted orders never count.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND status = 'new'
        AND ((_channel = 'table' AND table_id = _table_id AND created_at > now() - interval '10 minutes')
          OR (_channel = 'online' AND customer_phone = digits AND created_at > now() - interval '3 minutes')))
     >= (CASE WHEN _channel = 'table' THEN 8 ELSE 3 END) THEN
    RAISE EXCEPTION 'You already have orders waiting. The staff will confirm them shortly.';
  END IF;
  -- Whole-restaurant flood guard grows with the floor: 3 orders a minute per table or room (at least 60),
  -- so tables added later raise it automatically.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND created_at > now() - interval '1 minute')
     >= greatest(60, 3 * (SELECT count(*) FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND NOT deleted)) THEN
    RAISE EXCEPTION 'The kitchen is very busy. Please try again in a minute.';
  END IF;
  FOR line IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    qty := CASE WHEN (line ->> 'qty') ~ '^[0-9]{1,3}$' THEN (line ->> 'qty')::integer ELSE 0 END;
    IF qty < 1 OR qty > 30 THEN RAISE EXCEPTION 'Choose between 1 and 30 of each dish'; END IF;
    SELECT payload INTO item FROM restaurant_records
      WHERE restaurant_id = rr.id AND kind = 'menu' AND record_id = line ->> 'itemId' AND NOT deleted;
    IF item IS NULL OR NOT coalesce((item ->> 'available')::boolean, true) THEN
      RAISE EXCEPTION 'A dish in your order is no longer available. Please refresh the menu.';
    END IF;
    variant := NULL;
    IF jsonb_array_length(coalesce(item -> 'variants', '[]'::jsonb)) > 0 THEN
      SELECT v INTO variant FROM jsonb_array_elements(item -> 'variants') v WHERE v ->> 'id' = line ->> 'variantId';
      IF variant IS NULL THEN RAISE EXCEPTION 'Choose a portion for %', item ->> 'name'; END IF;
      price := (variant ->> 'price')::numeric;
    ELSE
      price := coalesce((item #>> ARRAY['prices', order_type])::numeric, (item ->> 'price')::numeric);
    END IF;
    addon_names := '';
    addon_ids := '[]'::jsonb;
    FOR addon_id IN SELECT DISTINCT jsonb_array_elements_text(coalesce(line -> 'addonIds', '[]'::jsonb)) ORDER BY 1 LOOP
      SELECT a INTO addon FROM jsonb_array_elements(coalesce(item -> 'addons', '[]'::jsonb)) a WHERE a ->> 'id' = addon_id;
      IF addon IS NULL THEN RAISE EXCEPTION 'An extra for % is no longer offered. Please refresh the menu.', item ->> 'name'; END IF;
      price := price + (addon ->> 'price')::numeric;
      addon_names := addon_names || ' + ' || (addon ->> 'name');
      addon_ids := addon_ids || to_jsonb(addon_id);
    END LOOP;
    lname := CASE WHEN variant IS NULL THEN item ->> 'name' ELSE (item ->> 'name') || ' (' || (variant ->> 'name') || ')' END || addon_names;
    out_lines := out_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'itemId', item ->> 'id', 'variantId', variant ->> 'id', 'addonIds', addon_ids, 'qty', qty,
      'note', nullif(left(trim(coalesce(line ->> 'note', '')), 120), ''), 'name', lname, 'price', price,
      'veg', coalesce((variant ->> 'veg')::boolean, (item ->> 'veg')::boolean, false))));
    subtotal := subtotal + price * qty;
  END LOOP;
  min_order := coalesce((rr.ordering ->> 'minOrder')::numeric, 0);
  IF _channel = 'online' AND subtotal < min_order THEN RAISE EXCEPTION 'The minimum order for pickup is Rs %', min_order; END IF;
  new_code := CASE WHEN _channel = 'table' THEN 'Q' ELSE 'W' END || '-' || lpad((floor(random() * 10000))::integer::text, 4, '0');
  INSERT INTO guest_orders (restaurant_id, code, channel, table_id, table_label, customer_name, customer_phone, note, pickup_at, lines, subtotal, payment)
  VALUES (rr.id, new_code, _channel, CASE WHEN _channel = 'table' THEN _table_id END, tlabel,
          left(trim(coalesce(_name, '')), 60), digits, left(trim(coalesce(_note, '')), 240),
          CASE WHEN _channel = 'online' THEN _pickup_at END, out_lines, subtotal, _payment)
  RETURNING id, token INTO new_id, new_token;
  RETURN jsonb_build_object('id', new_id, 'token', new_token, 'code', new_code, 'subtotal', subtotal);
END $function$
;

CREATE OR REPLACE FUNCTION public.place_guest_order_v2(_slug text, _channel text, _table_id text, _name text, _phone text, _note text, _lines jsonb, _payment text DEFAULT 'counter'::text, _pickup_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _order_type text DEFAULT NULL::text, _address text DEFAULT NULL::text, _landmark text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  rr restaurants; enabled boolean; tlabel text; line jsonb; item jsonb; variant jsonb; addon jsonb; addon_id text;
  qty integer; price numeric; lname text; out_lines jsonb := '[]'::jsonb; subtotal numeric := 0; order_type text;
  digits text := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g'); new_id uuid; new_token uuid; new_code text; min_order numeric;
  addon_names text; addon_ids jsonb; address text := left(trim(coalesce(_address, '')), 240); landmark text := left(trim(coalesce(_landmark, '')), 120);
BEGIN
  SELECT * INTO rr FROM restaurants WHERE slug = lower(trim(_slug));
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  IF _channel NOT IN ('table', 'online') THEN RAISE EXCEPTION 'Unknown order type'; END IF;
  enabled := CASE WHEN _channel = 'table'
    THEN coalesce((rr.ordering ->> 'table')::boolean, false) AND account_feature(rr.account_id, 'qr_ordering')
    ELSE coalesce((rr.ordering ->> 'online')::boolean, false) AND account_feature(rr.account_id, 'online_ordering') END;
  IF NOT enabled OR coalesce((rr.ordering ->> 'paused')::boolean, false) THEN
    RAISE EXCEPTION 'This restaurant is not taking orders here right now. Please ask the staff.';
  END IF;
  IF _payment NOT IN ('counter', 'upi') THEN RAISE EXCEPTION 'Unknown payment option'; END IF;
  IF _channel = 'table' THEN
    SELECT payload ->> 'label' INTO tlabel FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted;
    IF tlabel IS NULL THEN RAISE EXCEPTION 'This table QR code is out of date. Please ask the staff.'; END IF;
    IF EXISTS (SELECT 1 FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND record_id = _table_id AND NOT deleted AND trim(coalesce(payload ->> 'section', '')) ~* '^rooms?$')
       AND NOT (coalesce(rr.ordering #> '{rooms,on}', '[]'::jsonb) ? _table_id OR coalesce(rr.ordering #> '{rooms,priority}', '[]'::jsonb) ? _table_id) THEN
      RAISE EXCEPTION 'Room service by QR is off for this room. Please call reception to order.';
    END IF;
    order_type := 'dine-in';
  ELSE
    IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Please enter your name'; END IF;
    IF length(digits) < 10 OR length(digits) > 13 THEN RAISE EXCEPTION 'Please enter a valid mobile number'; END IF;
    -- Public QR: dine-in without a table (staff seat the guest), takeaway or delivery.
    order_type := coalesce(nullif(_order_type, ''), 'takeaway');
    IF order_type NOT IN ('dine-in', 'takeaway', 'delivery') THEN RAISE EXCEPTION 'Unknown order type'; END IF;
    IF order_type = 'delivery' AND length(address) < 10 THEN RAISE EXCEPTION 'Please enter your full delivery address'; END IF;
  END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) = 0 THEN RAISE EXCEPTION 'Your order is empty'; END IF;
  IF jsonb_array_length(_lines) > 40 THEN RAISE EXCEPTION 'Too many dishes in one order'; END IF;
  -- Waiting (not yet accepted) orders: a busy table may send several in a row from different phones;
  -- a pickup phone stays tightly limited. Accepted orders never count.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND status = 'new'
        AND ((_channel = 'table' AND table_id = _table_id AND created_at > now() - interval '10 minutes')
          OR (_channel = 'online' AND customer_phone = digits AND created_at > now() - interval '3 minutes')))
     >= (CASE WHEN _channel = 'table' THEN 8 ELSE 3 END) THEN
    RAISE EXCEPTION 'You already have orders waiting. The staff will confirm them shortly.';
  END IF;
  -- Whole-restaurant flood guard grows with the floor: 3 orders a minute per table or room (at least 60),
  -- so tables added later raise it automatically.
  IF (SELECT count(*) FROM guest_orders WHERE restaurant_id = rr.id AND created_at > now() - interval '1 minute')
     >= greatest(60, 3 * (SELECT count(*) FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'table' AND NOT deleted)) THEN
    RAISE EXCEPTION 'The kitchen is very busy. Please try again in a minute.';
  END IF;
  FOR line IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    qty := CASE WHEN (line ->> 'qty') ~ '^[0-9]{1,3}$' THEN (line ->> 'qty')::integer ELSE 0 END;
    IF qty < 1 OR qty > 30 THEN RAISE EXCEPTION 'Choose between 1 and 30 of each dish'; END IF;
    SELECT payload INTO item FROM restaurant_records
      WHERE restaurant_id = rr.id AND kind = 'menu' AND record_id = line ->> 'itemId' AND NOT deleted;
    IF item IS NULL OR NOT coalesce((item ->> 'available')::boolean, true) THEN
      RAISE EXCEPTION 'A dish in your order is no longer available. Please refresh the menu.';
    END IF;
    variant := NULL;
    IF jsonb_array_length(coalesce(item -> 'variants', '[]'::jsonb)) > 0 THEN
      SELECT v INTO variant FROM jsonb_array_elements(item -> 'variants') v WHERE v ->> 'id' = line ->> 'variantId';
      IF variant IS NULL THEN RAISE EXCEPTION 'Choose a portion for %', item ->> 'name'; END IF;
      price := (variant ->> 'price')::numeric;
    ELSE
      price := coalesce((item #>> ARRAY['prices', order_type])::numeric, (item ->> 'price')::numeric);
    END IF;
    addon_names := '';
    addon_ids := '[]'::jsonb;
    FOR addon_id IN SELECT DISTINCT jsonb_array_elements_text(coalesce(line -> 'addonIds', '[]'::jsonb)) ORDER BY 1 LOOP
      SELECT a INTO addon FROM jsonb_array_elements(coalesce(item -> 'addons', '[]'::jsonb)) a WHERE a ->> 'id' = addon_id;
      IF addon IS NULL THEN RAISE EXCEPTION 'An extra for % is no longer offered. Please refresh the menu.', item ->> 'name'; END IF;
      price := price + (addon ->> 'price')::numeric;
      addon_names := addon_names || ' + ' || (addon ->> 'name');
      addon_ids := addon_ids || to_jsonb(addon_id);
    END LOOP;
    lname := CASE WHEN variant IS NULL THEN item ->> 'name' ELSE (item ->> 'name') || ' (' || (variant ->> 'name') || ')' END || addon_names;
    out_lines := out_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'itemId', item ->> 'id', 'variantId', variant ->> 'id', 'addonIds', addon_ids, 'qty', qty,
      'note', nullif(left(trim(coalesce(line ->> 'note', '')), 120), ''), 'name', lname, 'price', price,
      'veg', coalesce((variant ->> 'veg')::boolean, (item ->> 'veg')::boolean, false))));
    subtotal := subtotal + price * qty;
  END LOOP;
  min_order := coalesce((rr.ordering ->> 'minOrder')::numeric, 0);
  IF _channel = 'online' AND order_type <> 'dine-in' AND subtotal < min_order THEN RAISE EXCEPTION 'The minimum order for pickup or delivery is Rs %', min_order; END IF;
  new_code := CASE WHEN _channel = 'table' THEN 'Q' ELSE 'W' END || '-' || lpad((floor(random() * 10000))::integer::text, 4, '0');
  INSERT INTO guest_orders (restaurant_id, code, channel, table_id, table_label, customer_name, customer_phone, note, pickup_at, lines, subtotal, payment, order_type, delivery_address, delivery_landmark)
  VALUES (rr.id, new_code, _channel, CASE WHEN _channel = 'table' THEN _table_id END, tlabel,
          left(trim(coalesce(_name, '')), 60), digits, left(trim(coalesce(_note, '')), 240),
          CASE WHEN _channel = 'online' AND order_type = 'takeaway' THEN _pickup_at END, out_lines, subtotal, _payment, order_type,
          CASE WHEN order_type = 'delivery' THEN address END, CASE WHEN order_type = 'delivery' THEN nullif(landmark, '') END)
  RETURNING id, token INTO new_id, new_token;
  RETURN jsonb_build_object('id', new_id, 'token', new_token, 'code', new_code, 'subtotal', subtotal);
END $function$
;

CREATE OR REPLACE FUNCTION public.plan_seats(_restaurant uuid, _app text)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a accounts; p plans; o text;
BEGIN
  SELECT * INTO a FROM accounts WHERE id = (SELECT account_id FROM restaurants WHERE id = _restaurant);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO p FROM plans WHERE id = a.plan_id;
  IF _app = 'waiter' AND NOT coalesce((a.feature_overrides ->> 'waiter_app')::boolean, (p.features ->> 'waiter_app')::boolean, false) THEN RETURN 0; END IF;
  o := a.seat_overrides ->> _app;
  IF o IS NOT NULL AND o ~ '^[0-9]{1,4}$' THEN RETURN o::integer; END IF;
  RETURN CASE _app WHEN 'pos' THEN p.billdesk_seats WHEN 'waiter' THEN p.waiter_seats WHEN 'manager' THEN p.admin_seats ELSE NULL END;
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_activity(_restaurant uuid DEFAULT NULL::uuid, _before bigint DEFAULT NULL::bigint, _limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE _account uuid;
BEGIN
  IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE = '42501'; END IF;
  IF _restaurant IS NOT NULL THEN SELECT account_id INTO _account FROM restaurants WHERE id = _restaurant; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', e.id, 'at', e.created_at, 'kind', e.kind, 'detail', e.detail, 'amount', e.amount,
      'outlet', coalesce(rd.name, ra.name), 'actor', u.email) ORDER BY e.id DESC)
    FROM (
      SELECT * FROM account_events ev
       WHERE (_before IS NULL OR ev.id < _before)
         AND (_restaurant IS NULL
              OR ev.detail ->> 'restaurant' = _restaurant::text
              OR (ev.account_id = _account AND NOT (ev.detail ? 'restaurant')))
       ORDER BY ev.id DESC LIMIT least(greatest(coalesce(_limit, 100), 1), 200)
    ) e
    LEFT JOIN restaurants rd ON rd.id::text = e.detail ->> 'restaurant'
    LEFT JOIN LATERAL (SELECT r.name FROM restaurants r WHERE r.account_id = e.account_id ORDER BY r.created_at LIMIT 1) ra ON true
    LEFT JOIN auth.users u ON u.id = e.by_user), '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE result jsonb;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  SELECT jsonb_build_object(
    'restaurants', (SELECT count(*) FROM restaurants),
    'accounts', (SELECT count(*) FROM accounts),
    'liveAccounts', (SELECT count(*) FROM accounts a WHERE account_is_live(a.id)),
    'byPlan', (SELECT coalesce(jsonb_object_agg(plan_id, n), '{}'::jsonb) FROM (SELECT plan_id, count(*) n FROM accounts GROUP BY plan_id) q),
    'mrr', (SELECT coalesce(sum(p.monthly_price), 0) FROM accounts a JOIN plans p ON p.id = a.plan_id
            WHERE account_is_live(a.id) AND NOT a.complimentary AND NOT p.quote AND a.status IN ('active', 'past_due')),
    'complimentary', (SELECT count(*) FROM accounts WHERE complimentary),
    'devices', (SELECT count(*) FROM terminals),
    'devicesOnline', (SELECT count(*) FROM terminals WHERE last_seen > now() - interval '5 minutes' AND status = 'active'),
    'devicesToday', (SELECT count(*) FROM terminals WHERE last_seen > now() - interval '24 hours'),
    'devicesOverPlan', (SELECT count(*) FROM terminals WHERE status = 'over_plan'),
    'devicesBlocked', (SELECT count(*) FROM terminals WHERE status = 'blocked'),
    'staffUsers', (SELECT count(DISTINCT user_id) FROM restaurant_members),
    'records', (SELECT count(*) FROM restaurant_records),
    'changes1h', (SELECT count(*) FROM restaurant_records WHERE updated_at > now() - interval '1 hour'),
    'changes24h', (SELECT count(*) FROM restaurant_records WHERE updated_at > now() - interval '24 hours'),
    'bills24h', (SELECT count(*) FROM restaurant_records WHERE kind = 'order' AND updated_at > now() - interval '24 hours'),
    'kots24h', (SELECT count(*) FROM restaurant_records WHERE kind = 'kot' AND updated_at > now() - interval '24 hours'),
    'guestOrders24h', (SELECT count(*) FROM guest_orders WHERE created_at > now() - interval '24 hours'),
    'bookings7d', (SELECT count(*) FROM guest_reservations WHERE created_at > now() - interval '7 days'),
    'auditEvents24h', (SELECT count(*) FROM restaurant_audit_log WHERE at > now() - interval '24 hours'),
    'changesByHour', (SELECT coalesce(jsonb_agg(jsonb_build_object('hour', h, 'n', n) ORDER BY h), '[]'::jsonb) FROM (
        SELECT date_trunc('hour', updated_at) h, count(*) n FROM restaurant_records WHERE updated_at > now() - interval '24 hours' GROUP BY 1) q),
    'database', jsonb_build_object(
      'sizeBytes', pg_database_size(current_database()),
      'connections', (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()),
      'activeQueries', (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND state = 'active'),
      'longestQuerySeconds', (SELECT coalesce(max(extract(epoch FROM now() - query_start)), 0) FROM pg_stat_activity WHERE datname = current_database() AND state = 'active'),
      'cacheHitRatio', (SELECT round(100.0 * sum(blks_hit) / nullif(sum(blks_hit) + sum(blks_read), 0), 2) FROM pg_stat_database WHERE datname = current_database()),
      'commits', (SELECT xact_commit FROM pg_stat_database WHERE datname = current_database()),
      'rollbacks', (SELECT xact_rollback FROM pg_stat_database WHERE datname = current_database()),
      'deadlocks', (SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()),
      'statsSince', (SELECT stats_reset FROM pg_stat_database WHERE datname = current_database()),
      'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', relname, 'bytes', bytes, 'rows', n_live_tup, 'dead', n_dead_tup) ORDER BY bytes DESC), '[]'::jsonb) FROM (
          SELECT s.relname, pg_total_relation_size(s.relid) bytes, s.n_live_tup, s.n_dead_tup FROM pg_stat_user_tables s WHERE s.schemaname = 'public'
          ORDER BY pg_total_relation_size(s.relid) DESC LIMIT 12) q)),
    'events', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', e.created_at, 'kind', e.kind, 'account', a.name, 'detail', e.detail) ORDER BY e.created_at DESC), '[]'::jsonb)
               FROM (SELECT * FROM account_events ORDER BY created_at DESC LIMIT 20) e LEFT JOIN accounts a ON a.id = e.account_id),
    'at', now()
  ) INTO result;
  RETURN result;
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_payments(_account uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('at', created_at, 'detail', detail) ORDER BY created_at DESC)
                   FROM (SELECT created_at, detail FROM account_events WHERE account_id = _account AND kind = 'payment_recorded' ORDER BY created_at DESC LIMIT 24) q), '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_pending_gift_cards()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'code', g.code, 'amount', g.initial_amount, 'outlet', r.name,
      'buyer', g.guest_name, 'phone', g.guest_phone, 'issuedAt', g.created_at,
      'payMode', e.pay_mode, 'payRef', e.pay_ref) ORDER BY g.created_at)
    FROM gift_cards g JOIN restaurants r ON r.id = g.issued_restaurant_id
    LEFT JOIN gift_card_events e ON e.card_id = g.id AND e.kind = 'issue'
    WHERE g.status = 'pending'), '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_record_payment(_account uuid, _amount numeric, _months integer, _method text, _reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a accounts; starts timestamptz; ends timestamptz;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  SELECT * INTO a FROM accounts WHERE id = _account;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
  IF _months IS NULL OR _months < 1 OR _months > 36 THEN RAISE EXCEPTION 'Renew for 1 to 36 months.'; END IF;
  IF _amount IS NULL OR _amount < 0 OR _amount > 10000000 THEN RAISE EXCEPTION 'Check the amount.'; END IF;
  IF coalesce(_method, '') NOT IN ('cash', 'upi', 'bank', 'card', 'other') THEN RAISE EXCEPTION 'Unknown payment method.'; END IF;
  starts := greatest(coalesce(a.paid_until, now()), now());
  ends := starts + (_months || ' months')::interval;
  UPDATE accounts SET paid_until = ends, status = 'active' WHERE id = _account;
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (_account, 'payment_recorded', jsonb_build_object(
    'amount', _amount, 'months', _months, 'method', _method, 'reference', left(coalesce(_reference, ''), 120),
    'from', a.paid_until, 'until', ends, 'planAtPayment', a.plan_id), auth.uid());
  RETURN jsonb_build_object('paidUntil', ends, 'status', 'active');
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_restaurants()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY x ->> 'createdAt') FROM (
    SELECT jsonb_build_object(
      'id', r.id, 'name', r.name, 'slug', r.slug, 'city', r.city, 'createdAt', r.created_at, 'launchedAt', r.launched_at,
      'account', jsonb_build_object('id', a.id, 'name', a.name, 'planId', a.plan_id, 'status', a.status, 'paidUntil', a.paid_until,
        'trialEndsAt', a.trial_ends_at, 'notes', a.notes, 'complimentary', a.complimentary, 'seatOverrides', a.seat_overrides,
        'featureOverrides', a.feature_overrides, 'live', account_is_live(a.id), 'billingPhone', a.billing_phone, 'billingEmail', a.billing_email),
      'seats', jsonb_build_object(
        'manager', jsonb_build_object('limit', plan_seats(r.id, 'manager'), 'used', (SELECT count(*) FROM terminals t WHERE t.restaurant_id = r.id AND t.app = 'manager' AND t.status = 'active')),
        'pos', jsonb_build_object('limit', plan_seats(r.id, 'pos'), 'used', (SELECT count(*) FROM terminals t WHERE t.restaurant_id = r.id AND t.app = 'pos' AND t.status = 'active')),
        'waiter', jsonb_build_object('limit', plan_seats(r.id, 'waiter'), 'used', (SELECT count(*) FROM terminals t WHERE t.restaurant_id = r.id AND t.app = 'waiter' AND t.status = 'active'))),
      'logins', (SELECT coalesce(jsonb_agg(jsonb_build_object('login', s.login, 'email', s.email, 'role', s.role, 'active', s.active) ORDER BY s.login), '[]'::jsonb) FROM staff_logins s WHERE s.restaurant_id = r.id),
      'devices', (SELECT coalesce(jsonb_agg(jsonb_build_object('deviceId', t.device_id, 'series', t.series, 'description', t.description, 'app', t.app, 'kind', t.device_kind,
                    'login', t.login_email, 'status', t.status, 'lastSeen', t.last_seen, 'firstSeen', t.first_seen, 'location', t.last_location) ORDER BY t.last_seen DESC), '[]'::jsonb)
                  FROM terminals t WHERE t.restaurant_id = r.id),
      'lastActivity', (SELECT max(updated_at) FROM restaurant_records WHERE restaurant_id = r.id),
      'records', (SELECT count(*) FROM restaurant_records WHERE restaurant_id = r.id),
      'bills30d', (SELECT count(*) FROM restaurant_records WHERE restaurant_id = r.id AND kind = 'order' AND updated_at > now() - interval '30 days'),
      'changes24h', (SELECT count(*) FROM restaurant_records WHERE restaurant_id = r.id AND updated_at > now() - interval '24 hours'),
      'guestOrders7d', (SELECT count(*) FROM guest_orders g WHERE g.restaurant_id = r.id AND g.created_at > now() - interval '7 days'),
      'auditEvents24h', (SELECT count(*) FROM restaurant_audit_log l WHERE l.restaurant_id = r.id AND l.at > now() - interval '24 hours')
    ) AS x
    FROM restaurants r LEFT JOIN accounts a ON a.id = r.account_id) s), '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_save_plan(_id text, _name text, _monthly integer, _billdesk integer, _waiter integer, _admin integer, _features jsonb, _active boolean, _quote boolean, _tagline text, _set_rooms boolean DEFAULT false, _included_rooms integer DEFAULT NULL::integer, _extra_room_price integer DEFAULT NULL::integer, _max_outlets integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  IF _id !~ '^[a-z0-9_]{2,24}$' THEN RAISE EXCEPTION 'Plan id: 2-24 lower-case letters, digits or _'; END IF;
  IF _set_rooms AND _included_rooms IS NOT NULL AND (_included_rooms < 1 OR _included_rooms > 2000) THEN RAISE EXCEPTION 'Included rooms must be 1 to 2000'; END IF;
  IF _set_rooms AND _extra_room_price IS NOT NULL AND (_extra_room_price < 0 OR _extra_room_price > 100000) THEN RAISE EXCEPTION 'Extra room price must be ₹0 to ₹1,00,000'; END IF;
  IF _max_outlets IS NOT NULL AND (_max_outlets < 1 OR _max_outlets > 500) THEN RAISE EXCEPTION 'Properties/outlets must be 1 to 500'; END IF;
  INSERT INTO plans (id, name, monthly_price, yearly_price, max_outlets, max_staff, features, active, sort, billdesk_seats, waiter_seats, admin_seats, quote, tagline, included_rooms, extra_room_price)
  VALUES (_id, _name, coalesce(_monthly, 0), 0, coalesce(_max_outlets, 1), coalesce(_billdesk, 50) + coalesce(_waiter, 50) + coalesce(_admin, 50), coalesce(_features, '{}'), coalesce(_active, true),
          (SELECT coalesce(max(sort), 0) + 10 FROM plans WHERE sort < 99), _billdesk, _waiter, _admin, coalesce(_quote, false), left(coalesce(_tagline, ''), 120),
          CASE WHEN _set_rooms THEN _included_rooms END, CASE WHEN _set_rooms THEN _extra_room_price END)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, monthly_price = EXCLUDED.monthly_price, features = EXCLUDED.features, active = EXCLUDED.active,
    billdesk_seats = EXCLUDED.billdesk_seats, waiter_seats = EXCLUDED.waiter_seats, admin_seats = EXCLUDED.admin_seats, quote = EXCLUDED.quote,
    tagline = EXCLUDED.tagline, max_staff = EXCLUDED.max_staff,
    max_outlets = coalesce(_max_outlets, plans.max_outlets),
    included_rooms = CASE WHEN _set_rooms THEN _included_rooms ELSE plans.included_rooms END,
    extra_room_price = CASE WHEN _set_rooms THEN _extra_room_price ELSE plans.extra_room_price END;
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_set_account_price(_account uuid, _price integer, _included_rooms integer, _extra_room_price integer, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE before accounts;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  SELECT * INTO before FROM accounts WHERE id = _account;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
  IF _price IS NOT NULL AND (_price < 0 OR _price > 1000000) THEN RAISE EXCEPTION 'Price must be between ₹0 and ₹10,00,000'; END IF;
  IF _included_rooms IS NOT NULL AND (_included_rooms < 1 OR _included_rooms > 2000) THEN RAISE EXCEPTION 'Included rooms must be 1 to 2000'; END IF;
  IF _extra_room_price IS NOT NULL AND (_extra_room_price < 0 OR _extra_room_price > 100000) THEN RAISE EXCEPTION 'Extra room price must be ₹0 to ₹1,00,000'; END IF;
  IF _price IS NULL AND (_included_rooms IS NOT NULL OR _extra_room_price IS NOT NULL) THEN RAISE EXCEPTION 'Set a monthly price with the room terms'; END IF;
  IF _price IS NOT NULL AND length(trim(coalesce(_note, ''))) < 3 THEN RAISE EXCEPTION 'Say why this client has its own price (the offer)'; END IF;
  UPDATE accounts SET custom_price = _price, custom_included_rooms = _included_rooms, custom_extra_room_price = _extra_room_price,
    price_note = CASE WHEN _price IS NULL THEN NULL ELSE left(trim(_note), 200) END,
    price_set_at = CASE WHEN _price IS NULL THEN NULL ELSE now() END
  WHERE id = _account;
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (_account, 'price_changed', jsonb_build_object(
    'from', jsonb_build_object('price', before.custom_price, 'includedRooms', before.custom_included_rooms, 'extraRoomPrice', before.custom_extra_room_price, 'note', before.price_note),
    'to', jsonb_build_object('price', _price, 'includedRooms', _included_rooms, 'extraRoomPrice', _extra_room_price, 'note', _note)), auth.uid());
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_set_terminal(_restaurant uuid, _device text, _action text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result text; t terminals; _account uuid;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  IF _action NOT IN ('active', 'blocked', 'release') THEN RAISE EXCEPTION 'Unknown action'; END IF;
  SELECT * INTO t FROM terminals WHERE restaurant_id = _restaurant AND device_id = _device;
  SELECT account_id INTO _account FROM restaurants WHERE id = _restaurant;
  IF _action = 'release' THEN
    DELETE FROM terminals WHERE restaurant_id = _restaurant AND device_id = _device;
    result := 'released';
  ELSE
    UPDATE terminals SET status = _action WHERE restaurant_id = _restaurant AND device_id = _device RETURNING status INTO result;
    result := coalesce(result, 'missing');
  END IF;
  IF t.device_id IS NOT NULL AND _account IS NOT NULL THEN
    INSERT INTO account_events (account_id, kind, detail, by_user)
    VALUES (_account, 'device_changed', jsonb_build_object('restaurant', _restaurant, 'action', _action,
      'device', coalesce(nullif(t.description, ''), nullif(t.series, ''), left(t.device_id, 8)), 'app', t.app, 'from', t.status), auth.uid());
  END IF;
  RETURN result;
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_staff(_restaurant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'userId', m.user_id, 'email', coalesce(u.email, m.email), 'role', m.role, 'displayName', coalesce(nullif(m.display_name, ''), split_part(coalesce(u.email, m.email), '@', 1)),
      'internal', s.login, 'lastSignIn', u.last_sign_in_at, 'createdAt', u.created_at,
      'signInOff', coalesce(u.banned_until > now(), false),
      'devices', (SELECT count(*) FROM terminals t WHERE t.restaurant_id = _restaurant AND t.user_id = m.user_id))
    ORDER BY array_position(ARRAY['owner','manager','cashier','captain','kitchen']::text[], m.role::text), coalesce(u.email, m.email))
    FROM restaurant_members m LEFT JOIN auth.users u ON u.id = m.user_id LEFT JOIN staff_logins s ON s.user_id = m.user_id
    WHERE m.restaurant_id = _restaurant), '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_update_account(_id uuid, _plan text, _status text, _paid_until timestamp with time zone, _complimentary boolean, _seat_overrides jsonb, _feature_overrides jsonb, _notes text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE before accounts;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  SELECT * INTO before FROM accounts WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
  IF jsonb_typeof(coalesce(_seat_overrides, '{}')) <> 'object' OR jsonb_typeof(coalesce(_feature_overrides, '{}')) <> 'object' THEN RAISE EXCEPTION 'Overrides must be objects'; END IF;
  UPDATE accounts SET plan_id = _plan, status = _status, paid_until = _paid_until, complimentary = coalesce(_complimentary, false),
    seat_overrides = coalesce(_seat_overrides, '{}'), feature_overrides = coalesce(_feature_overrides, '{}'), notes = left(coalesce(_notes, ''), 500)
  WHERE id = _id;
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (_id, 'plan_changed', jsonb_build_object(
    'from', jsonb_build_object('plan', before.plan_id, 'status', before.status, 'paidUntil', before.paid_until, 'complimentary', before.complimentary, 'seats', before.seat_overrides, 'features', before.feature_overrides),
    'to', jsonb_build_object('plan', _plan, 'status', _status, 'paidUntil', _paid_until, 'complimentary', _complimentary, 'seats', _seat_overrides, 'features', _feature_overrides)), auth.uid());
  UPDATE terminals SET status = 'active' WHERE status = 'over_plan' AND restaurant_id IN (SELECT id FROM restaurants WHERE account_id = _id);
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_update_restaurant(_id uuid, _name text, _slug text, _city text, _billing_phone text, _billing_email text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE before restaurants; slug_clean text := lower(trim(coalesce(_slug, '')));
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Super admin only'; END IF;
  SELECT * INTO before FROM restaurants WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  IF length(trim(coalesce(_name, ''))) < 2 THEN RAISE EXCEPTION 'Give the restaurant a name.'; END IF;
  IF slug_clean <> '' AND slug_clean !~ '^[a-z0-9][a-z0-9-]{2,39}$' THEN RAISE EXCEPTION 'The QR address can use 3-40 lower-case letters, digits and dashes.'; END IF;
  IF slug_clean <> '' AND EXISTS (SELECT 1 FROM restaurants x WHERE x.slug = slug_clean AND x.id <> _id) THEN RAISE EXCEPTION 'Another restaurant already uses that QR address.'; END IF;
  UPDATE restaurants SET name = trim(_name), slug = nullif(slug_clean, ''), city = left(trim(coalesce(_city, '')), 80) WHERE id = _id;
  UPDATE accounts SET name = trim(_name), billing_phone = left(trim(coalesce(_billing_phone, '')), 20), billing_email = left(lower(trim(coalesce(_billing_email, ''))), 120)
  WHERE id = before.account_id;
  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (before.account_id, 'info_changed', jsonb_build_object(
    'restaurant', _id,
    'from', jsonb_build_object('name', before.name, 'slug', before.slug, 'city', before.city),
    'to', jsonb_build_object('name', trim(_name), 'slug', nullif(slug_clean, ''), 'city', left(trim(coalesce(_city, '')), 80))), auth.uid());
END $function$
;

CREATE OR REPLACE FUNCTION public.platform_whoami()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('userId', auth.uid(), 'email', auth.jwt() ->> 'email', 'superAdmin', is_platform_admin()) $function$
;

CREATE OR REPLACE FUNCTION public.preserve_historical_purchase_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.kind = 'stock_entry' AND NEW.payload->>'type' IN ('sale', 'count', 'wastage', 'return')
     AND coalesce(NEW.payload->>'purchaseId','') = ''
     AND jsonb_typeof(NEW.payload->'at') = 'number'
     AND (NEW.payload->>'at')::numeric <= 1794204123000
     AND NOT EXISTS (SELECT 1 FROM public.restaurant_records r WHERE r.restaurant_id = NEW.restaurant_id AND r.kind = NEW.kind AND r.record_id = NEW.record_id) THEN
    RETURN NEW;
  END IF;
  RETURN public.protect_purchase_ledger();
END;
$function$
;

CREATE OR REPLACE FUNCTION public.protect_closed_bills()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  was text := OLD.payload ->> 'status';
  now_status text := NEW.payload ->> 'status';
  approval_id uuid;
  reason text := btrim(coalesce(NEW.payload ->> 'voidReason', ''));
BEGIN
  IF NEW.kind <> 'order' OR was NOT IN ('settled', 'void') THEN
    RETURN NEW;
  END IF;

  -- Requests without a signed-in user (service role / maintenance) pass.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Preserve the existing owner/manager override.
  IF public.is_restaurant_admin_of(NEW.restaurant_id) THEN
    IF now_status = 'void' AND reason = '' THEN
      RAISE EXCEPTION 'A void reason is required' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  -- Staff may only make the single allowed transition: settled -> void.
  -- No deletion, amount/item/payment edits, or bill-number changes.
  IF was = 'settled'
     AND now_status = 'void'
     AND NOT NEW.deleted
     AND (NEW.payload -> 'total') IS NOT DISTINCT FROM (OLD.payload -> 'total')
     AND (NEW.payload -> 'lines') IS NOT DISTINCT FROM (OLD.payload -> 'lines')
     AND (NEW.payload -> 'payments') IS NOT DISTINCT FROM (OLD.payload -> 'payments')
     AND (NEW.payload -> 'discountAmt') IS NOT DISTINCT FROM (OLD.payload -> 'discountAmt')
     AND (NEW.payload ->> 'billNo') IS NOT DISTINCT FROM (OLD.payload ->> 'billNo')
     AND reason <> ''
     AND length(reason) <= 500
     AND NEW.record_id IS NOT NULL
  THEN
    -- Lock the exact approval row, then consume it in this transaction.
    -- The trigger update and approval consumption commit/rollback together.
    SELECT a.id
      INTO approval_id
      FROM public.restaurant_void_approvals AS a
     WHERE a.restaurant_id = NEW.restaurant_id
       AND a.user_id = auth.uid()
       AND a.bill_uid = NEW.record_id
       AND a.expires_at > clock_timestamp()
       AND a.consumed_at IS NULL
     ORDER BY a.created_at DESC
     LIMIT 1
     FOR UPDATE;

    IF approval_id IS NULL THEN
      RAISE EXCEPTION 'Valid admin approval required to void this settled bill'
        USING ERRCODE = '42501';
    END IF;

    UPDATE public.restaurant_void_approvals
       SET consumed_at = clock_timestamp()
     WHERE id = approval_id
       AND consumed_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Admin approval was already consumed'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  -- A void bill is immutable for staff. Feedback-only updates remain allowed.
  IF NEW.deleted
     OR now_status IS DISTINCT FROM was
     OR (NEW.payload -> 'total') IS DISTINCT FROM (OLD.payload -> 'total')
     OR (NEW.payload -> 'lines') IS DISTINCT FROM (OLD.payload -> 'lines')
     OR (NEW.payload -> 'payments') IS DISTINCT FROM (OLD.payload -> 'payments')
     OR (NEW.payload -> 'discountAmt') IS DISTINCT FROM (OLD.payload -> 'discountAmt')
     OR (NEW.payload ->> 'billNo') IS DISTINCT FROM (OLD.payload ->> 'billNo') THEN
    RAISE EXCEPTION 'Only the owner or a manager can change a % bill', CASE WHEN was = 'void' THEN 'cancelled' ELSE 'settled' END
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.protect_kot_submission_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.kind = 'kot' AND (NEW.kind <> 'kot' OR OLD.record_id IS DISTINCT FROM NEW.record_id OR OLD.restaurant_id IS DISTINCT FROM NEW.restaurant_id OR
    OLD.payload->>'submissionId' IS DISTINCT FROM NEW.payload->>'submissionId'
    OR OLD.payload->>'station' IS DISTINCT FROM NEW.payload->>'station'
    OR OLD.payload->>'kind' IS DISTINCT FROM NEW.payload->>'kind'
    OR OLD.payload->>'orderUid' IS DISTINCT FROM NEW.payload->>'orderUid'
  ) THEN
    RAISE EXCEPTION 'KOT submission identity is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.protect_purchase_ledger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  prior public.restaurant_records;
  purchase public.restaurant_records;
  line jsonb;
  purchased_qty numeric;
  returned_qty numeric;
  return_qty numeric;
  purchase_at numeric;
  return_at numeric;
  current_ms numeric := extract(epoch from clock_timestamp()) * 1000;
BEGIN
  IF NEW.kind NOT IN ('material', 'stock_entry') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.restaurant_id::text || ':purchase-ledger', 0));
  SELECT * INTO prior FROM public.restaurant_records WHERE restaurant_id = NEW.restaurant_id AND kind = NEW.kind AND record_id = NEW.record_id;
  IF FOUND THEN
    IF NEW.kind = 'material' AND NOT prior.deleted AND NEW.deleted THEN
      IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]) THEN
        RAISE EXCEPTION 'Only restaurant administrators can delete purchase items.' USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.kind = 'material' AND NOT NEW.deleted AND NOT prior.deleted AND NEW.payload IS DISTINCT FROM prior.payload THEN
      IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]) THEN
        RAISE EXCEPTION 'Only restaurant administrators can edit purchase items.' USING ERRCODE = '42501';
      END IF;
      IF coalesce(trim(NEW.payload->>'name'),'') = '' OR jsonb_typeof(NEW.payload->'costPerUnit') IS DISTINCT FROM 'number' OR (NEW.payload->>'costPerUnit')::numeric < 0 THEN
        RAISE EXCEPTION 'Purchase items require a name and a nonnegative standard price.' USING ERRCODE = '22023';
      END IF;
      IF NEW.payload->>'unit' IS DISTINCT FROM prior.payload->>'unit' THEN
        RAISE EXCEPTION 'The unit of a purchase item is fixed when it is added.' USING ERRCODE = '22023';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.kind = 'stock_entry' AND NOT prior.deleted AND prior.payload->>'type' = 'purchase'
       AND (NEW.deleted OR NEW.payload IS DISTINCT FROM prior.payload) THEN
      IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]) THEN
        RAISE EXCEPTION 'Only restaurant administrators can edit or delete purchase bills.' USING ERRCODE = '42501';
      END IF;
      IF EXISTS (SELECT 1 FROM public.restaurant_records r WHERE r.restaurant_id = NEW.restaurant_id AND r.kind = 'stock_entry' AND NOT r.deleted AND r.payload->>'purchaseId' = NEW.record_id) THEN
        RAISE EXCEPTION 'This purchase has supplier returns, so it cannot be edited or deleted.' USING ERRCODE = '42501';
      END IF;
      IF NEW.deleted THEN RETURN NEW; END IF;
      IF coalesce(prior.payload #>> '{approval,status}', 'approved') = 'approved'
         AND (NEW.payload->'approval' IS DISTINCT FROM prior.payload->'approval' OR NEW.payload->'approvedAt' IS DISTINCT FROM prior.payload->'approvedAt') THEN
        RAISE EXCEPTION 'The approval time of an approved purchase cannot be changed.' USING ERRCODE = '42501';
      END IF;
      IF NEW.payload->>'type' IS DISTINCT FROM 'purchase' OR jsonb_typeof(NEW.payload->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.payload->'items') = 0 THEN
        RAISE EXCEPTION 'Invalid purchase entry.' USING ERRCODE = '22023';
      END IF;
      FOR line IN SELECT value FROM jsonb_array_elements(NEW.payload->'items') LOOP
        IF jsonb_typeof(line->'qty') IS DISTINCT FROM 'number' OR (line->>'qty')::numeric <= 0 OR jsonb_typeof(line->'unitCost') IS DISTINCT FROM 'number' OR (line->>'unitCost')::numeric < 0 OR coalesce(line->>'materialId','') = '' THEN
          RAISE EXCEPTION 'Each purchase item needs a positive quantity and nonnegative unit price.' USING ERRCODE = '22023';
        END IF;
      END LOOP;
      RETURN NEW;
    END IF;
    -- An admin approves or rejects a supplier return the bill desk sent; nothing else about it changes.
    IF NEW.kind = 'stock_entry' AND NOT prior.deleted AND NOT NEW.deleted AND prior.payload->>'type' = 'return'
       AND (NEW.payload - 'approval') = (prior.payload - 'approval') AND NEW.payload->'approval' IS DISTINCT FROM prior.payload->'approval' THEN
      IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]) THEN
        RAISE EXCEPTION 'Only restaurant administrators can approve or reject supplier returns.' USING ERRCODE = '42501';
      END IF;
      IF prior.payload->'approval'->>'status' IS DISTINCT FROM 'pending' THEN
        RAISE EXCEPTION 'This return was already approved or rejected.' USING ERRCODE = '22023';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.deleted IS DISTINCT FROM prior.deleted OR NEW.payload IS DISTINCT FROM prior.payload THEN
      RAISE EXCEPTION 'Purchase items and recorded entries cannot be modified or deleted.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.deleted THEN RAISE EXCEPTION 'Purchase records cannot be deleted.' USING ERRCODE = '42501'; END IF;
  IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[]) THEN
    -- The bill desk may send a purchase or return for the admin's approval, nothing else.
    IF NOT (public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['cashier']::public.restaurant_role[])
            AND (NEW.kind = 'material' OR (NEW.kind = 'stock_entry' AND NEW.payload->'approval'->>'status' = 'pending'
            AND NEW.payload->'approval'->>'decidedBy' IS NULL AND NEW.payload->'approval'->>'decidedAt' IS NULL))) THEN
      RAISE EXCEPTION 'Only restaurant administrators can record purchase items, bills and returns; the bill desk sends purchases and returns for approval.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.kind = 'material' THEN
    IF coalesce(trim(NEW.payload->>'name'),'') = '' OR jsonb_typeof(NEW.payload->'costPerUnit') IS DISTINCT FROM 'number' OR (NEW.payload->>'costPerUnit')::numeric < 0 THEN
      RAISE EXCEPTION 'Purchase items require a name and a nonnegative standard price.' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;
  IF jsonb_typeof(NEW.payload->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.payload->'items') = 0 OR jsonb_typeof(NEW.payload->'at') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'Invalid purchase entry.' USING ERRCODE = '22023';
  END IF;
  IF NEW.payload->>'type' = 'purchase' THEN
    FOR line IN SELECT value FROM jsonb_array_elements(NEW.payload->'items') LOOP
      IF jsonb_typeof(line->'qty') IS DISTINCT FROM 'number' OR (line->>'qty')::numeric <= 0 OR jsonb_typeof(line->'unitCost') IS DISTINCT FROM 'number' OR (line->>'unitCost')::numeric < 0 OR coalesce(line->>'materialId','') = '' THEN
        RAISE EXCEPTION 'Each purchase item needs a positive quantity and nonnegative unit price.' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;
  IF NEW.payload->>'type' IS DISTINCT FROM 'return' OR coalesce(NEW.payload->>'purchaseId','') = '' THEN
    RAISE EXCEPTION 'Recipe deductions are disabled; only purchases and linked supplier returns are allowed.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO purchase FROM public.restaurant_records WHERE restaurant_id = NEW.restaurant_id AND kind = 'stock_entry' AND record_id = NEW.payload->>'purchaseId' AND NOT deleted;
  IF NOT FOUND OR purchase.payload->>'type' IS DISTINCT FROM 'purchase' THEN
    RAISE EXCEPTION 'Original supplier purchase not found.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(purchase.payload->'approval'->>'status', 'approved') <> 'approved' THEN
    RAISE EXCEPTION 'Returns can only be made against an approved purchase.' USING ERRCODE = '22023';
  END IF;
  -- The bill desk returns only purchases it recorded itself (the audit log knows who created each one).
  IF NOT public.has_restaurant_role(NEW.restaurant_id, auth.uid(), ARRAY['owner','manager']::public.restaurant_role[])
     AND NOT EXISTS (SELECT 1 FROM public.restaurant_audit_log l WHERE l.restaurant_id = NEW.restaurant_id AND l.kind = 'stock_entry'
                     AND l.record_id = purchase.record_id AND l.action = 'created' AND l.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'The bill desk can return only purchases it recorded.' USING ERRCODE = '42501';
  END IF;
  purchase_at := coalesce((purchase.payload #>> '{approval,decidedAt}')::numeric, (purchase.payload->>'approvedAt')::numeric, (purchase.payload->>'at')::numeric);
  return_at := (NEW.payload->>'at')::numeric;
  IF current_ms < purchase_at OR current_ms > purchase_at + 172800000 OR return_at < purchase_at OR return_at > purchase_at + 172800000 OR return_at > current_ms + 60000 THEN
    RAISE EXCEPTION 'Supplier returns must be recorded and synced within 48 hours of admin approval.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(NEW.payload->'items')) <> (SELECT count(DISTINCT value->>'materialId') FROM jsonb_array_elements(NEW.payload->'items')) THEN
    RAISE EXCEPTION 'Duplicate return items are not allowed.' USING ERRCODE = '22023';
  END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(NEW.payload->'items') LOOP
    IF jsonb_typeof(line->'qty') IS DISTINCT FROM 'number' OR (line->>'qty')::numeric >= 0 THEN
      RAISE EXCEPTION 'Return quantities must be negative.' USING ERRCODE = '22023';
    END IF;
    return_qty := abs((line->>'qty')::numeric);
    SELECT coalesce(sum((value->>'qty')::numeric),0) INTO purchased_qty FROM jsonb_array_elements(purchase.payload->'items') WHERE value->>'materialId' = line->>'materialId';
    SELECT coalesce(sum(abs((i.value->>'qty')::numeric)),0) INTO returned_qty FROM public.restaurant_records r CROSS JOIN LATERAL jsonb_array_elements(r.payload->'items') i WHERE r.restaurant_id = NEW.restaurant_id AND r.kind = 'stock_entry' AND NOT r.deleted AND r.payload->>'purchaseId' = purchase.record_id AND i.value->>'materialId' = line->>'materialId' AND r.record_id <> NEW.record_id AND coalesce(r.payload->'approval'->>'status', 'approved') <> 'rejected';
    IF return_qty > purchased_qty - returned_qty THEN
      RAISE EXCEPTION 'Return exceeds remaining purchased quantity.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(purchase.payload->'items') i WHERE i->>'materialId' = line->>'materialId' AND coalesce((i->>'unitCost')::numeric,0) = coalesce((line->>'unitCost')::numeric,-1)) THEN
      RAISE EXCEPTION 'Return unit price must match the original purchase.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.public_booking_availability(_slug text, _arrival timestamp with time zone, _hours integer DEFAULT 2)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.restaurants;
BEGIN
  SELECT * INTO r FROM public.restaurants WHERE slug = _slug;
  IF r.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('name', r.name, 'slug', r.slug,
    'enabled', public.account_feature(r.account_id, 'bookings') AND (coalesce((r.ordering->>'table')::boolean, false) OR coalesce((r.ordering->>'online')::boolean, false)),
    'maxParty', 15, 'places', '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.public_storefront(_slug text, _table text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rr restaurants; s jsonb; qr boolean; web boolean; menu jsonb; tbls jsonb;
BEGIN
  SELECT * INTO rr FROM restaurants WHERE slug = lower(trim(_slug));
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT payload INTO s FROM restaurant_records WHERE restaurant_id = rr.id AND kind = 'settings' AND NOT deleted LIMIT 1;
  s := coalesce(s, '{}'::jsonb);
  qr := coalesce((rr.ordering ->> 'table')::boolean, false) AND account_feature(rr.account_id, 'qr_ordering');
  web := coalesce((rr.ordering ->> 'online')::boolean, false) AND account_feature(rr.account_id, 'online_ordering');
  IF qr OR web THEN
    SELECT coalesce(jsonb_agg(
      (m.payload - 'recipe' - 'stockTracked' - 'prices') || jsonb_build_object(
        'id', m.record_id,
        'takeawayPrice', m.payload #> '{prices,takeaway}',
        'variants', (SELECT coalesce(jsonb_agg(v - 'recipe'), '[]'::jsonb) FROM jsonb_array_elements(coalesce(m.payload -> 'variants', '[]'::jsonb)) v),
        'addons', (SELECT coalesce(jsonb_agg(a - 'recipe'), '[]'::jsonb) FROM jsonb_array_elements(coalesce(m.payload -> 'addons', '[]'::jsonb)) a))
      ORDER BY m.payload ->> 'category', m.payload ->> 'name'), '[]'::jsonb)
    INTO menu
    FROM restaurant_records m
    WHERE m.restaurant_id = rr.id AND m.kind = 'menu' AND NOT m.deleted AND coalesce((m.payload ->> 'available')::boolean, true);
  END IF;
  IF qr THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.record_id, 'label', t.payload ->> 'label', 'section', t.payload ->> 'section') ORDER BY t.payload ->> 'section', t.payload ->> 'label'), '[]'::jsonb)
    INTO tbls FROM restaurant_records t
    WHERE t.restaurant_id = rr.id AND t.kind = 'table' AND NOT t.deleted
      AND (trim(coalesce(t.payload ->> 'section', '')) ~* '^rooms?$'
           OR (_table IS NOT NULL AND t.record_id = left(_table, 120)));
  END IF;
  RETURN jsonb_build_object(
    'id', rr.id, 'slug', rr.slug,
    'name', coalesce(nullif(s ->> 'name', ''), rr.name),
    'address', coalesce(s ->> 'address', ''), 'phone', coalesce(s ->> 'phone', ''), 'fssai', coalesce(s ->> 'fssai', ''),
    'upiVpa', CASE WHEN coalesce((rr.ordering ->> 'upi')::boolean, false) THEN coalesce(s ->> 'upiVpa', '') ELSE '' END,
    'gstMode', coalesce(s ->> 'gstMode', 'regular'), 'pricesIncludeGst', coalesce((s ->> 'pricesIncludeGst')::boolean, false),
    'categoryOrder', coalesce(s -> 'categoryOrder', '[]'::jsonb),
    'qr', qr, 'online', web, 'paused', coalesce((rr.ordering ->> 'paused')::boolean, false),
    'prepMinutes', coalesce((rr.ordering ->> 'prepMinutes')::integer, 20),
    'minOrder', coalesce((rr.ordering ->> 'minOrder')::numeric, 0),
    'message', coalesce(rr.ordering ->> 'message', ''),
    'live', account_is_live(rr.account_id),
    'branding', coalesce(rr.branding, '{}'::jsonb),
    'menu', coalesce(menu, '[]'::jsonb), 'tables', coalesce(tbls, '[]'::jsonb), 'rooms', coalesce(rr.ordering -> 'rooms', '{}'::jsonb));
END $function$
;

CREATE OR REPLACE FUNCTION public.push_menu(_from uuid, _to uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); target uuid; acc uuid; n integer := 0; c integer;
BEGIN
  IF NOT has_restaurant_role(_from, uid, ARRAY['owner','manager']::restaurant_role[]) THEN RAISE EXCEPTION 'Only owners and managers can push the menu'; END IF;
  SELECT account_id INTO acc FROM restaurants WHERE id = _from;
  FOREACH target IN ARRAY coalesce(_to, ARRAY[]::uuid[]) LOOP
    CONTINUE WHEN target = _from;
    IF NOT EXISTS (SELECT 1 FROM restaurants WHERE id = target AND account_id IS NOT DISTINCT FROM acc)
       OR NOT has_restaurant_role(target, uid, ARRAY['owner','manager']::restaurant_role[]) THEN
      RAISE EXCEPTION 'You can only push the menu to outlets you manage';
    END IF;
    INSERT INTO restaurant_records (restaurant_id, kind, record_id, payload, deleted)
    SELECT target, kind, record_id, payload, deleted FROM restaurant_records WHERE restaurant_id = _from AND kind IN ('menu','material')
    ON CONFLICT (restaurant_id, kind, record_id) DO UPDATE SET payload = EXCLUDED.payload, deleted = EXCLUDED.deleted;
    GET DIAGNOSTICS c = ROW_COUNT;
    n := n + c;
  END LOOP;
  RETURN n;
END $function$
;

CREATE OR REPLACE FUNCTION public.push_restaurant_records(_restaurant_id uuid, _units jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _unit jsonb;
  _row jsonb;
  _results jsonb := '[]'::jsonb;
  _unit_results jsonb;
  _kind text;
  _id text;
  _payload jsonb;
  _deleted boolean;
  _base bigint;
  _cur record;
  _version bigint;
  _canonical text;
  _failed_kind text;
  _failed_id text;
  _code text;
  _msg text;
  _detail text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant_id) THEN
    RAISE EXCEPTION 'Not a member of this restaurant' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_units) <> 'array' OR jsonb_array_length(_units) > 200 THEN
    RAISE EXCEPTION 'Invalid push batch' USING ERRCODE = '22023';
  END IF;

  FOR _unit IN SELECT value FROM jsonb_array_elements(_units) LOOP
    _unit_results := '[]'::jsonb;
    _failed_kind := NULL; _failed_id := NULL;
    BEGIN
      FOR _row IN SELECT value FROM jsonb_array_elements(_unit->'rows') LOOP
        _kind := _row->>'kind';
        _id := _row->>'record_id';
        _payload := coalesce(_row->'payload', '{}'::jsonb);
        _deleted := coalesce((_row->>'deleted')::boolean, false);
        _base := nullif(_row->>'base_version', '')::bigint;
        _failed_kind := _kind; _failed_id := _id;

        -- Idempotent KOT: a ticket already stored for this submission wins.
        IF _kind = 'kot' AND NOT _deleted AND coalesce(_payload->>'submissionId', '') <> '' THEN
          SELECT t.record_id INTO _canonical FROM public.kot_submission_tickets t
           WHERE t.restaurant_id = _restaurant_id AND t.submission_id = _payload->>'submissionId'
             AND t.station = coalesce(_payload->>'station', '') AND t.ticket_kind = coalesce(_payload->>'kind', 'new');
          IF _canonical IS NOT NULL AND _canonical <> _id THEN
            _unit_results := _unit_results || jsonb_build_object('kind', _kind, 'record_id', _id, 'status', 'duplicate', 'canonical_record_id', _canonical);
            CONTINUE;
          END IF;
        END IF;

        SELECT r.version, r.payload, r.deleted INTO _cur FROM public.restaurant_records r
         WHERE r.restaurant_id = _restaurant_id AND r.kind = _kind AND r.record_id = _id
         FOR UPDATE;

        IF NOT FOUND THEN
          INSERT INTO public.restaurant_records (restaurant_id, kind, record_id, payload, deleted, updated_by)
          VALUES (_restaurant_id, _kind, _id, _payload, _deleted, auth.uid())
          ON CONFLICT (restaurant_id, kind, record_id) DO NOTHING
          RETURNING version INTO _version;
          IF _version IS NULL THEN
            -- Lost an insert race (or the KOT trigger skipped a duplicate): let the client retry.
            RAISE EXCEPTION 'record_conflict' USING ERRCODE = '40001',
              DETAIL = jsonb_build_object('kind', _kind, 'record_id', _id, 'race', true)::text;
          END IF;
        ELSE
          -- Stale write: the client edited an older copy. Identical content is a retry, not a conflict.
          -- Bills with no known base (first push from an upgraded device) are also checked.
          IF ((_base IS NOT NULL AND _cur.version <> _base) OR (_base IS NULL AND _kind = 'order'))
             AND NOT (_cur.payload = _payload AND _cur.deleted = _deleted) THEN
            RAISE EXCEPTION 'record_conflict' USING ERRCODE = '40001',
              DETAIL = jsonb_build_object('kind', _kind, 'record_id', _id, 'version', _cur.version,
                                          'payload', _cur.payload, 'deleted', _cur.deleted)::text;
          END IF;
          IF _cur.payload = _payload AND _cur.deleted = _deleted THEN
            _version := _cur.version;
          ELSE
            UPDATE public.restaurant_records
               SET payload = _payload, deleted = _deleted, updated_by = auth.uid()
             WHERE restaurant_id = _restaurant_id AND kind = _kind AND record_id = _id
            RETURNING version INTO _version;
          END IF;
        END IF;

        -- Settlement: record each payment exactly once in the same transaction.
        IF _kind = 'order' AND NOT _deleted AND _payload->>'status' = 'settled'
           AND jsonb_typeof(_payload->'payments') = 'array' THEN
          INSERT INTO public.bill_payments (restaurant_id, order_uid, payment_key, mode, amount, settled_at, recorded_by)
          SELECT _restaurant_id, _id, (p.ord - 1)::text || ':' || coalesce(p.value->>'mode', ''),
                 coalesce(p.value->>'mode', ''), coalesce((p.value->>'amount')::numeric, 0),
                 CASE WHEN _payload ? 'settledAt' THEN to_timestamp((_payload->>'settledAt')::double precision / 1000) END,
                 auth.uid()
            FROM jsonb_array_elements(_payload->'payments') WITH ORDINALITY AS p(value, ord)
          ON CONFLICT (restaurant_id, order_uid, payment_key) DO NOTHING;
        END IF;

        _unit_results := _unit_results || jsonb_build_object('kind', _kind, 'record_id', _id, 'status', 'applied', 'version', _version);
      END LOOP;
      _results := _results || _unit_results;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS _code = RETURNED_SQLSTATE, _msg = MESSAGE_TEXT, _detail = PG_EXCEPTION_DETAIL;
      -- The whole unit was rolled back; report the failing row and mark its siblings.
      FOR _row IN SELECT value FROM jsonb_array_elements(_unit->'rows') LOOP
        IF _row->>'kind' = _failed_kind AND _row->>'record_id' = _failed_id THEN
          IF _code = '40001' AND _msg = 'record_conflict' THEN
            _results := _results || (jsonb_build_object('status', 'conflict') || coalesce(_detail::jsonb, '{}'::jsonb)
                                     || jsonb_build_object('kind', _failed_kind, 'record_id', _failed_id));
          ELSE
            _results := _results || jsonb_build_object('kind', _failed_kind, 'record_id', _failed_id,
                                                       'status', 'error', 'code', _code, 'message', _msg);
          END IF;
        ELSE
          _results := _results || jsonb_build_object('kind', _row->>'kind', 'record_id', _row->>'record_id', 'status', 'rolled_back');
        END IF;
      END LOOP;
    END;
  END LOOP;
  RETURN _results;
END $function$
;

CREATE OR REPLACE FUNCTION public.push_restaurant_records_from(_restaurant_id uuid, _units jsonb, _device text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _device IS NOT NULL AND _device ~ '^[a-z0-9-]{8,64}$' THEN
    IF public.terminal_is_blocked(_restaurant_id, _device) THEN
      RAISE EXCEPTION 'This terminal is blocked by the admin.' USING ERRCODE = '42501';
    END IF;
    PERFORM set_config('xtsy.device', _device, true);
  END IF;
  RETURN public.push_restaurant_records(_restaurant_id, _units);
END $function$
;

CREATE OR REPLACE FUNCTION public.readable_restaurant_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT m.restaurant_id
  FROM public.restaurant_members m JOIN public.restaurants r ON r.id = m.restaurant_id
  WHERE m.user_id = auth.uid()
    AND (public.account_is_live(r.account_id) OR m.role IN ('owner', 'manager'))
$function$
;

CREATE OR REPLACE FUNCTION public.redeem_gift_card(_restaurant uuid, _code text, _amount numeric, _bill_no text DEFAULT NULL::text)
 RETURNS public.gift_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _acc uuid; _card gift_cards;
BEGIN
  IF NOT public.is_member(_restaurant, auth.uid()) THEN RAISE EXCEPTION 'Not a member of this outlet'; END IF;
  SELECT account_id INTO _acc FROM restaurants WHERE id = _restaurant;
  SELECT * INTO _card FROM gift_cards WHERE code = upper(trim(_code)) AND account_id = _acc FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No gift card with that code in this brand'; END IF;
  IF _card.status <> 'active' THEN RAISE EXCEPTION 'This gift card has been cancelled'; END IF;
  IF _card.expires_on IS NOT NULL AND _card.expires_on < current_date THEN RAISE EXCEPTION 'This gift card expired on %', _card.expires_on; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Enter an amount above 0'; END IF;
  IF round(_amount, 2) > _card.balance THEN RAISE EXCEPTION 'Only % left on this card', _card.balance; END IF;
  UPDATE gift_cards SET balance = balance - round(_amount, 2) WHERE id = _card.id RETURNING * INTO _card;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, bill_no, by_user)
  VALUES (_card.id, _acc, _restaurant, 'redeem', round(_amount, 2), nullif(trim(_bill_no), ''), auth.uid());
  RETURN _card;
END $function$
;

CREATE OR REPLACE FUNCTION public.reject_prelaunch_records()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  cutoff timestamptz;
  made bigint;
BEGIN
  IF NEW.deleted OR NEW.kind NOT IN ('order', 'kot', 'stock_entry', 'day_close') THEN
    RETURN NEW;
  END IF;
  SELECT launched_at INTO cutoff FROM public.restaurants WHERE id = NEW.restaurant_id;
  IF cutoff IS NULL THEN
    RETURN NEW;
  END IF;
  made := COALESCE(
    CASE WHEN NEW.payload->>'createdAt' ~ '^[0-9]+$' THEN (NEW.payload->>'createdAt')::bigint END,
    CASE WHEN NEW.payload->>'at' ~ '^[0-9]+$' THEN (NEW.payload->>'at')::bigint END
  );
  IF made IS NOT NULL AND to_timestamp(made / 1000.0) < cutoff THEN
    RAISE EXCEPTION 'Made before launch: % % is a pre-launch record and is not kept.', NEW.kind, NEW.record_id
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.remove_member(_restaurant_id uuid, _user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner']::restaurant_role[]) THEN RAISE EXCEPTION 'Only the owner can remove staff'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot remove yourself'; END IF;
  DELETE FROM restaurant_members WHERE restaurant_id=_restaurant_id AND user_id=_user_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.request_guest_booking(_slug text, _request uuid, _name text, _phone text, _party integer, _arrival timestamp with time zone, _hours integer DEFAULT 2, _note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.restaurants; g public.guest_reservations; digits text := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g');
BEGIN
  SELECT * INTO r FROM public.restaurants WHERE slug = lower(trim(_slug));
  IF r.id IS NULL THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  IF NOT (public.account_feature(r.account_id, 'bookings') AND (coalesce((r.ordering->>'table')::boolean, false) OR coalesce((r.ordering->>'online')::boolean, false))) THEN
    RAISE EXCEPTION 'Table booking is off right now. Please call the restaurant.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(r.id::text, 0));
  SELECT * INTO g FROM public.guest_reservations WHERE restaurant_id = r.id AND request_id = _request;
  IF g.id IS NOT NULL THEN
    IF g.guest_phone <> digits OR g.arrival_at <> _arrival THEN RAISE EXCEPTION 'Request identity mismatch'; END IF;
    RETURN jsonb_build_object('id', g.id, 'token', g.token, 'status', g.status);
  END IF;
  IF _arrival IS NULL OR _arrival <= now() OR _arrival > now() + interval '60 days' OR _hours NOT BETWEEN 1 AND 6 THEN
    RAISE EXCEPTION 'Choose a future time within 60 days, for 1 to 6 hours';
  END IF;
  IF length(trim(coalesce(_name, ''))) NOT BETWEEN 2 AND 80 OR digits !~ '^[0-9]{10,13}$' THEN RAISE EXCEPTION 'Enter your name and a valid mobile number'; END IF;
  IF _party IS NULL OR _party < 1 OR _party > 15 THEN RAISE EXCEPTION 'Bookings are for 1 to 15 guests. For larger groups, please call us.'; END IF;
  IF (SELECT count(*) FROM public.guest_reservations WHERE restaurant_id = r.id AND guest_phone = digits AND status = 'pending') >= 3 THEN
    RAISE EXCEPTION 'You already have bookings waiting. We will confirm them shortly.';
  END IF;
  INSERT INTO public.guest_reservations (restaurant_id, request_id, guest_name, guest_phone, party_size, arrival_at, end_at, note)
  VALUES (r.id, _request, trim(_name), digits, _party, _arrival, _arrival + make_interval(hours => _hours), nullif(left(trim(coalesce(_note, '')), 240), ''))
  RETURNING * INTO g;
  RETURN jsonb_build_object('id', g.id, 'token', g.token, 'status', g.status);
END $function$
;

CREATE OR REPLACE FUNCTION public.request_guest_reservation(_slug text, _request uuid, _table text, _name text, _phone text, _party integer, _arrival timestamp with time zone, _hours integer DEFAULT 2)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.restaurants; g public.guest_reservations; p jsonb; availability jsonb;
BEGIN
 SELECT * INTO r FROM public.restaurants WHERE slug=_slug;
 IF r.id IS NULL THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(r.id::text,0));
 SELECT * INTO g FROM public.guest_reservations WHERE restaurant_id=r.id AND request_id=_request;
 IF g.id IS NOT NULL THEN
  IF g.guest_phone <> regexp_replace(_phone,'[^0-9]','','g') OR g.table_id<>_table OR g.arrival_at<>_arrival THEN RAISE EXCEPTION 'Request identity mismatch'; END IF;
  RETURN jsonb_build_object('id',g.id,'token',g.token,'status',g.status);
 END IF;
 IF _arrival IS NULL OR _arrival<=now() OR _arrival>now()+interval '90 days' OR _hours NOT BETWEEN 1 AND 24 THEN RAISE EXCEPTION 'Choose a future arrival within 90 days and duration of 1 to 24 hours'; END IF;
 IF length(trim(_name)) NOT BETWEEN 2 AND 80 OR regexp_replace(_phone,'[^0-9]','','g') !~ '^[0-9]{10,15}$' THEN RAISE EXCEPTION 'Enter a guest name and valid mobile number'; END IF;
 availability := public.public_booking_availability(_slug,_arrival,_hours);
 IF NOT COALESCE((availability->>'enabled')::boolean,false) THEN RAISE EXCEPTION 'Guest reservations are off'; END IF;
 SELECT value INTO p FROM jsonb_array_elements(availability->'places') WHERE value->>'id'=_table;
 IF p IS NULL OR p->>'occupancy'<>'free' THEN RAISE EXCEPTION 'This place is no longer available. Choose another.'; END IF;
 IF _party IS NULL OR _party<1 OR _party>(p->>'seats')::integer THEN RAISE EXCEPTION 'Guest count exceeds capacity'; END IF;
 INSERT INTO public.guest_reservations(restaurant_id,request_id,table_id,table_label,section,guest_name,guest_phone,party_size,arrival_at,end_at)
 VALUES(r.id,_request,_table,p->>'label',p->>'section',trim(_name),regexp_replace(_phone,'[^0-9]','','g'),_party,_arrival,_arrival+make_interval(hours=>_hours)) RETURNING * INTO g;
 RETURN jsonb_build_object('id',g.id,'token',g.token,'status',g.status);
END $function$
;

CREATE OR REPLACE FUNCTION public.reset_counter_bill_numbers(_restaurant uuid, _source text, _year text, _keep text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE old_series text; wanted text := 'TBX/' || _year || '/0001'; n integer;
BEGIN
 IF NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner']::public.restaurant_role[]) THEN RAISE EXCEPTION 'Only the owner can reset bill numbers' USING ERRCODE='42501'; END IF;
 IF _source !~ '^[A-Z0-9]{1,4}$' OR _year !~ '^[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid bill series'; END IF;
 PERFORM 1 FROM public.restaurants WHERE id=_restaurant FOR UPDATE;
 SELECT series INTO old_series FROM public.counter_numbering WHERE restaurant_id=_restaurant AND source_series=_source;
 old_series := coalesce(old_series,_source);
 IF EXISTS (SELECT 1 FROM public.counter_numbering WHERE restaurant_id=_restaurant AND series='TBX' AND financial_year=_year AND source_series<>_source) THEN RAISE EXCEPTION 'TBX is already assigned to another counter'; END IF;
 IF _keep IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='order' AND record_id=_keep AND NOT deleted AND split_part(payload->>'billNo','/',1) IN (_source,old_series,'TBX') AND split_part(payload->>'billNo','/',2)=_year) THEN RAISE EXCEPTION 'Retained bill not found in this counter series'; END IF;
 SELECT count(*) INTO n FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='order' AND NOT deleted AND split_part(payload->>'billNo','/',1) IN (_source,old_series,'TBX') AND split_part(payload->>'billNo','/',2)=_year AND (_keep IS NULL OR record_id<>_keep);
 IF n>0 THEN RAISE EXCEPTION 'Reset would reuse existing bill numbers. Keep the existing series.'; END IF;
 INSERT INTO public.counter_numbering(restaurant_id,source_series,series,financial_year,last_sequence,retained_uid) VALUES (_restaurant,_source,'TBX',_year,CASE WHEN _keep IS NULL THEN 0 ELSE 1 END,_keep)
 ON CONFLICT(restaurant_id,source_series) DO UPDATE SET series=excluded.series,financial_year=excluded.financial_year,last_sequence=excluded.last_sequence,retained_uid=excluded.retained_uid,reset_at=clock_timestamp();
 IF _keep IS NOT NULL THEN
 UPDATE public.restaurant_records SET payload=jsonb_set(payload,'{billNo}',to_jsonb(wanted)) WHERE restaurant_id=_restaurant AND NOT deleted AND ((kind='order' AND record_id=_keep) OR (kind='kot' AND payload->>'orderUid'=_keep));
 UPDATE public.guest_orders SET bill_no=wanted WHERE restaurant_id=_restaurant AND order_uid=_keep;
 UPDATE public.cloud_orders SET bill_no=wanted,payload=jsonb_set(payload,'{billNo}',to_jsonb(wanted)) WHERE payload->>'uid'=_keep;
 END IF;
 RETURN jsonb_build_object('series','TBX','lastSequence',CASE WHEN _keep IS NULL THEN 0 ELSE 1 END,'retainedBill',CASE WHEN _keep IS NULL THEN NULL ELSE wanted END);
END $function$
;

CREATE OR REPLACE FUNCTION public.restaurant_entitlements(_restaurant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a accounts; p plans; feats jsonb;
BEGIN
  IF NOT (is_member(_restaurant, auth.uid()) OR is_platform_admin()) THEN RAISE EXCEPTION 'Not permitted'; END IF;
  SELECT * INTO a FROM accounts WHERE id = (SELECT account_id FROM restaurants WHERE id = _restaurant);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO p FROM plans WHERE id = a.plan_id;
  SELECT jsonb_object_agg(k, account_feature(a.id, k)) INTO feats FROM unnest(ARRAY[
    'billing','menu','gst_reports','manager_app','insights',
    'purchases','vendors','recipes','loyalty','bookings','admin_approval','aggregators',
    'waiter_app','qr_ordering','online_ordering','marketing','gift_cards','feedback',
    'kds','accounting','audit_log','multi_outlet','pms',
    'booking_engine','channel_manager','rate_suggestions','multi_property','restaurant_link']) k;
  RETURN jsonb_build_object('plan', p.id, 'planName', p.name, 'price', coalesce(a.custom_price, p.monthly_price), 'listPrice', p.monthly_price, 'priceNote', a.price_note,
    'includedRooms', CASE WHEN a.custom_price IS NOT NULL THEN a.custom_included_rooms ELSE p.included_rooms END,
    'extraRoomPrice', CASE WHEN a.custom_price IS NOT NULL THEN a.custom_extra_room_price ELSE p.extra_room_price END, 'quote', p.quote,
    'status', a.status, 'paidUntil', a.paid_until, 'trialEndsAt', a.trial_ends_at, 'live', account_is_live(a.id), 'complimentary', a.complimentary, 'features', feats,
    'seats', jsonb_build_object(
      'manager', jsonb_build_object('limit', plan_seats(_restaurant, 'manager'), 'used', (SELECT count(*) FROM terminals WHERE restaurant_id = _restaurant AND app = 'manager' AND status = 'active')),
      'pos', jsonb_build_object('limit', plan_seats(_restaurant, 'pos'), 'used', (SELECT count(*) FROM terminals WHERE restaurant_id = _restaurant AND app = 'pos' AND status = 'active')),
      'waiter', jsonb_build_object('limit', plan_seats(_restaurant, 'waiter'), 'used', (SELECT count(*) FROM terminals WHERE restaurant_id = _restaurant AND app = 'waiter' AND status = 'active'))),
    'waiting', (SELECT count(*) FROM terminals WHERE restaurant_id = _restaurant AND status = 'over_plan'));
END $function$
;

CREATE OR REPLACE FUNCTION public.restaurant_marketing(_restaurant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record;
BEGIN
  SELECT account_id, marketing INTO r FROM public.restaurants WHERE id = _restaurant;
  IF NOT FOUND OR NOT public.has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[]) THEN
    RAISE EXCEPTION 'Only the owner or a manager can open marketing settings' USING ERRCODE = '42501';
  END IF;
  IF NOT public.account_feature(r.account_id, 'marketing') THEN
    RAISE EXCEPTION 'Marketing is not part of this outlet''s plan' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce(r.marketing, '{}'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.restaurant_role_of(_restaurant_id uuid)
 RETURNS public.restaurant_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role FROM public.restaurant_members
  WHERE restaurant_id = _restaurant_id AND user_id = auth.uid();
$function$
;

CREATE OR REPLACE FUNCTION public.resync_bill_payments_after_amendment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.kind <> 'order' OR NEW.deleted OR NEW.payload->>'status' IS DISTINCT FROM 'settled'
     OR (NEW.payload->'payments') IS NOT DISTINCT FROM (OLD.payload->'payments') THEN
    RETURN NULL;
  END IF;
  DELETE FROM public.bill_payments b
   WHERE b.restaurant_id = NEW.restaurant_id AND b.order_uid = NEW.record_id
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(NEW.payload->'payments') WITH ORDINALITY AS p(value, ord)
        WHERE b.payment_key = (p.ord - 1)::text || ':' || coalesce(p.value->>'mode', '')
          AND b.amount = round(coalesce((p.value->>'amount')::numeric, 0), 2));
  RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.set_admin_code_key(_restaurant uuid, _on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT (is_platform_admin() OR has_restaurant_role(_restaurant, auth.uid(), ARRAY['owner','manager']::restaurant_role[])) THEN
    RAISE EXCEPTION 'Only the owner or a manager can change the admin code' USING ERRCODE = '42501';
  END IF;
  IF NOT _on THEN
    DELETE FROM restaurant_admin_keys WHERE restaurant_id = _restaurant;
    RETURN NULL;
  END IF;
  INSERT INTO restaurant_admin_keys (restaurant_id, secret, created_at_ms, updated_at)
  VALUES (_restaurant, encode(gen_random_bytes(20), 'hex'), floor(extract(epoch FROM now()) * 1000)::bigint, now())
  ON CONFLICT (restaurant_id) DO UPDATE SET secret = EXCLUDED.secret, created_at_ms = EXCLUDED.created_at_ms, updated_at = now();
  RETURN public.admin_code_key(_restaurant);
END $function$
;

CREATE OR REPLACE FUNCTION public.set_member_role(_restaurant_id uuid, _user_id uuid, _role public.restaurant_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT has_restaurant_role(_restaurant_id, auth.uid(), ARRAY['owner']::restaurant_role[]) THEN RAISE EXCEPTION 'Only the owner can change roles'; END IF;
  IF _user_id = auth.uid() AND _role <> 'owner' AND (SELECT count(*) FROM restaurant_members WHERE restaurant_id=_restaurant_id AND role='owner') < 2 THEN
    RAISE EXCEPTION 'The restaurant needs at least one owner'; END IF;
  UPDATE restaurant_members SET role=_role WHERE restaurant_id=_restaurant_id AND user_id=_user_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.setup_void_approval_code()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  rid uuid;
  secret_value bytea;
BEGIN
  SELECT restaurant_id INTO rid
  FROM public.restaurant_members
  WHERE user_id = auth.uid() AND role IN ('owner','manager')
  ORDER BY restaurant_id LIMIT 1;
  IF rid IS NULL THEN RAISE EXCEPTION 'Owner or manager access required' USING ERRCODE='42501'; END IF;

  secret_value := gen_random_bytes(20);
  INSERT INTO public.restaurant_void_totp(restaurant_id, secret, enabled, created_by)
  VALUES (rid, secret_value, true, auth.uid())
  ON CONFLICT (restaurant_id) DO UPDATE
    SET secret = EXCLUDED.secret, enabled = true, created_by = auth.uid(), created_at = now();
  RETURN jsonb_build_object('enabled', true, 'message', 'Rotating approval code enabled');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.slugify(_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(nullif(left(trim(both '-' from regexp_replace(lower(coalesce(_text,'')), '[^a-z0-9]+', '-', 'g')), 32), ''), 'restaurant')
$function$
;

CREATE OR REPLACE FUNCTION public.strip_settings_admin_code()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.kind = 'settings' AND NEW.payload ? 'adminCode' THEN
    NEW.payload := NEW.payload - 'adminCode';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.terminal_is_blocked(_restaurant_id uuid, _device text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.terminals t WHERE t.restaurant_id = _restaurant_id AND t.device_id = _device
                   AND (t.status IN ('blocked', 'over_plan', 'pending') OR t.claim_user_id = auth.uid()))
      OR NOT public.account_is_live((SELECT r.account_id FROM public.restaurants r WHERE r.id = _restaurant_id))
$function$
;

CREATE OR REPLACE FUNCTION public.touch_guest_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN NEW.updated_at := clock_timestamp(); RETURN NEW; END $function$
;

CREATE OR REPLACE FUNCTION public.touch_record()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN NEW.updated_at := clock_timestamp(); RETURN NEW; END $function$
;

CREATE OR REPLACE FUNCTION public.touch_restaurant_record()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at := clock_timestamp();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.touch_terminal(_restaurant uuid, _device text, _series text, _app text, _kind text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result text; admin boolean; t terminals; me uuid := auth.uid(); dev text := lower(_device);
  mail text := coalesce(auth.jwt() ->> 'email', '');
BEGIN
  IF me IS NULL OR NOT public.is_member(_restaurant, me) THEN RETURN 'unknown'; END IF;
  admin := public.has_restaurant_role(_restaurant, me, ARRAY['owner','manager']::public.restaurant_role[]);
  SELECT * INTO t FROM terminals WHERE restaurant_id = _restaurant AND device_id = dev FOR UPDATE;
  -- Someone else's approved device: ask, never take. The row's holder and approval stay as they are.
  IF FOUND AND NOT admin AND t.user_id IS DISTINCT FROM me AND t.status IN ('active', 'over_plan')
     AND NOT public.has_restaurant_role(_restaurant, t.user_id, ARRAY['owner','manager']::public.restaurant_role[]) THEN
    UPDATE terminals SET claim_user_id = me, claim_email = mail, claim_at = now()
     WHERE restaurant_id = _restaurant AND device_id = dev;
    RETURN 'pending';
  END IF;
  INSERT INTO terminals (restaurant_id, device_id, series, app, device_kind, login_email, user_id, status)
  VALUES (_restaurant, dev, left(coalesce(_series, ''), 12),
          CASE WHEN _app IN ('manager', 'pos', 'waiter') THEN _app ELSE '' END,
          CASE WHEN _kind IN ('android', 'ios', 'desktop') THEN _kind ELSE '' END,
          mail, me, 'pending')
  ON CONFLICT (restaurant_id, device_id) DO UPDATE SET
    series = EXCLUDED.series, app = EXCLUDED.app, device_kind = EXCLUDED.device_kind,
    login_email = EXCLUDED.login_email, user_id = EXCLUDED.user_id, last_seen = now(),
    last_ip = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.last_ip END,
    last_location = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.last_location END,
    network_seen_at = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.network_seen_at END,
    claim_user_id = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.claim_user_id END,
    claim_email = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.claim_email END,
    claim_at = CASE WHEN terminals.user_id IS DISTINCT FROM EXCLUDED.user_id THEN NULL ELSE terminals.claim_at END,
    status = CASE WHEN terminals.status = 'over_plan' THEN 'active' ELSE terminals.status END
  RETURNING status INTO result;
  RETURN result;
END $function$
;

CREATE OR REPLACE FUNCTION public.transfer_stock(_from uuid, _to uuid, _items jsonb, _note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  acc uuid;
  transfer uuid := gen_random_uuid();
  now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  sender_name text;
  receiver_name text;
  out_items jsonb;
  who text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF _from = _to THEN RAISE EXCEPTION 'Choose a different outlet to send to.'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one item to the transfer.';
  END IF;
  IF jsonb_array_length(_items) > 200 THEN RAISE EXCEPTION 'Send at most 200 items at a time.'; END IF;

  IF NOT has_restaurant_role(_from, uid, ARRAY['owner','manager']::restaurant_role[])
     OR NOT has_restaurant_role(_to, uid, ARRAY['owner','manager']::restaurant_role[]) THEN
    RAISE EXCEPTION 'You can only move stock between outlets you manage.';
  END IF;
  SELECT account_id INTO acc FROM restaurants WHERE id = _from;
  IF acc IS NULL OR NOT EXISTS (SELECT 1 FROM restaurants WHERE id = _to AND account_id = acc) THEN
    RAISE EXCEPTION 'Both outlets must belong to the same brand.';
  END IF;
  IF NOT account_is_live(acc) THEN RAISE EXCEPTION 'Your plan has ended. Renew it to move stock.'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_items) i
    WHERE coalesce((i ->> 'qty')::numeric, 0) <= 0 OR (i ->> 'materialId') IS NULL
  ) THEN RAISE EXCEPTION 'Every item needs an item and a quantity above zero.'; END IF;

  SELECT name INTO sender_name FROM restaurants WHERE id = _from;
  SELECT name INTO receiver_name FROM restaurants WHERE id = _to;
  who := coalesce((SELECT display_name FROM profiles WHERE id = uid), '');

  SELECT jsonb_agg(jsonb_build_object(
           'materialId', i ->> 'materialId',
           'qty', -((i ->> 'qty')::numeric),
           'unitCost', coalesce((i ->> 'unitCost')::numeric, 0),
           'name', i ->> 'name',
           'unit', i ->> 'unit'))
  INTO out_items FROM jsonb_array_elements(_items) i;

  INSERT INTO restaurant_records (restaurant_id, kind, record_id, payload, deleted) VALUES
    (_from, 'stock_entry', 'transfer-out:' || transfer, jsonb_build_object(
       'id', 'transfer-out:' || transfer, 'type', 'transfer_out', 'at', now_ms, 'by', who,
       'transferId', transfer, 'otherOutlet', _to, 'otherOutletName', receiver_name,
       'reference', 'To ' || receiver_name, 'note', left(coalesce(_note, ''), 200),
       'items', out_items), false),
    (_to, 'stock_entry', 'transfer-in:' || transfer, jsonb_build_object(
       'id', 'transfer-in:' || transfer, 'type', 'transfer_in', 'at', now_ms, 'by', who,
       'transferId', transfer, 'otherOutlet', _from, 'otherOutletName', sender_name,
       'reference', 'From ' || sender_name, 'note', left(coalesce(_note, ''), 200),
       'items', _items), false);

  INSERT INTO account_events (account_id, kind, detail, by_user) VALUES (acc, 'stock_transferred',
    jsonb_build_object('transfer', transfer, 'from', _from, 'to', _to, 'lines', jsonb_array_length(_items)), uid);

  RETURN transfer;
END $function$
;

CREATE OR REPLACE FUNCTION public.unique_slug(_text text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE base text := trim(both '-' from slugify(_text)); candidate text; n integer := 1;
BEGIN
  IF base = '' THEN base := 'restaurant'; END IF;
  candidate := base;
  WHILE EXISTS (SELECT 1 FROM restaurants WHERE slug = candidate) LOOP
    n := n + 1;
    candidate := base || '-' || n;
  END LOOP;
  RETURN candidate;
END $function$
;

CREATE OR REPLACE FUNCTION public.update_account_billing(_account uuid, _name text, _email text, _phone text, _gstin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_account_owner(_account) THEN RAISE EXCEPTION 'Only the owner can change billing details'; END IF;
  UPDATE accounts SET name = coalesce(nullif(trim(_name), ''), name), billing_email = trim(coalesce(_email,'')),
    billing_phone = trim(coalesce(_phone,'')), billing_gstin = upper(trim(coalesce(_gstin,''))) WHERE id = _account;
END $function$
;

CREATE OR REPLACE FUNCTION public.use_staff_approval(_id text, _purpose text, _restaurant uuid, _user uuid, _bill text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE appr uuid;
BEGIN
  IF coalesce(_id, '') = '' THEN RETURN false; END IF;
  SELECT a.id INTO appr FROM settle_approvals a
   WHERE a.id::text = _id AND a.purpose = _purpose
     AND a.restaurant_id = _restaurant AND a.user_id = _user
     AND a.created_at > now() - interval '15 minutes'
     AND (a.bill_key IS NULL OR a.bill_key = _bill)
   FOR UPDATE;
  IF appr IS NULL THEN RETURN false; END IF;
  UPDATE settle_approvals SET bill_key = _bill WHERE id = appr AND bill_key IS NULL;
  RETURN true;
END $function$
;

CREATE OR REPLACE FUNCTION public.validate_bill_payment_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _order jsonb; _payments jsonb; _index integer; _expected jsonb; _amount numeric;
BEGIN
  IF auth.uid() IS NULL OR NEW.recorded_by IS DISTINCT FROM auth.uid()
     OR NOT public.is_restaurant_member(NEW.restaurant_id) THEN
    RAISE EXCEPTION 'Not authorised to record this bill payment' USING ERRCODE = '42501';
  END IF;
  SELECT payload INTO _order FROM public.restaurant_records
   WHERE restaurant_id = NEW.restaurant_id AND kind = 'order' AND record_id = NEW.order_uid AND NOT deleted
   FOR UPDATE;
  IF _order IS NULL OR _order->>'status' IS DISTINCT FROM 'settled' THEN
    RAISE EXCEPTION 'Payment must belong to an already-settled bill' USING ERRCODE = '23514';
  END IF;
  IF split_part(NEW.payment_key, ':', 1) !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'Invalid payment idempotency key' USING ERRCODE = '23514';
  END IF;
  _index := split_part(NEW.payment_key, ':', 1)::integer;
  _payments := _order->'payments';
  IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' OR _index < 0 OR _index >= jsonb_array_length(_payments) THEN
    RAISE EXCEPTION 'Payment does not exist on the settled bill' USING ERRCODE = '23514';
  END IF;
  _expected := _payments->_index;
  IF NEW.mode IS DISTINCT FROM _expected->>'mode'
     OR NEW.payment_key IS DISTINCT FROM (_index::text || ':' || coalesce(_expected->>'mode', ''))
     OR coalesce(_expected->>'amount', '') !~ '^[0-9]+(\.[0-9]+)?$' THEN
    RAISE EXCEPTION 'Payment details do not match the settled bill' USING ERRCODE = '23514';
  END IF;
  _amount := round((_expected->>'amount')::numeric, 2);
  IF NEW.amount IS DISTINCT FROM _amount THEN
    RAISE EXCEPTION 'Payment amount does not match the settled bill' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.validate_settled_order_payload()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _payment jsonb; _mode text; _amount numeric; _total numeric; _paid numeric := 0; _count integer := 0;
BEGIN
 IF NEW.kind <> 'order' OR NEW.deleted OR NEW.payload->>'status' IS DISTINCT FROM 'settled' THEN RETURN NEW; END IF;
 IF jsonb_typeof(NEW.payload->'payments') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'A settled bill must contain a payment array' USING ERRCODE = '23514'; END IF;
 IF coalesce(NEW.payload->>'total','') !~ '^-?[0-9]+(\.[0-9]+)?$' THEN RAISE EXCEPTION 'A settled bill must contain a valid total' USING ERRCODE = '23514'; END IF;
 _total := round((NEW.payload->>'total')::numeric,2);
 IF _total < 0 THEN RAISE EXCEPTION 'A settled bill cannot have a negative total' USING ERRCODE = '23514'; END IF;
 FOR _payment IN SELECT value FROM jsonb_array_elements(NEW.payload->'payments') LOOP
  _mode := _payment->>'mode';
  IF _mode IS NULL OR _mode NOT IN ('cash','upi','card','wallet','credit','points','gift_card') THEN RAISE EXCEPTION 'Unsupported payment mode on settled bill' USING ERRCODE = '23514'; END IF;
  IF coalesce(_payment->>'amount','') !~ '^[0-9]+(\.[0-9]+)?$' THEN RAISE EXCEPTION 'Every payment must have a valid positive amount' USING ERRCODE = '23514'; END IF;
  _amount := round((_payment->>'amount')::numeric,2);
  IF _amount <= 0 THEN RAISE EXCEPTION 'Every payment must have a positive amount' USING ERRCODE = '23514'; END IF;
  _paid := _paid + _amount; _count := _count + 1;
 END LOOP;
 IF (_total = 0 AND _count <> 0) OR (_total > 0 AND _count = 0) OR abs(round(_paid,2) - _total) > 0.01 THEN RAISE EXCEPTION 'Recorded payments must equal the settled bill total' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.verify_admin_code(_restaurant uuid, _code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_restaurant_member(_restaurant) THEN
    RAISE EXCEPTION 'Restaurant membership required' USING ERRCODE = '42501';
  END IF;
  RETURN public.admin_code_step(_restaurant, coalesce(_code, '')) IS NOT NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.verify_guest_order_payment(_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g guest_orders;
BEGIN
  SELECT * INTO g FROM guest_orders WHERE id = _id FOR UPDATE;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF auth.uid() IS NULL OR NOT public.has_restaurant_role(g.restaurant_id, auth.uid(),
       ARRAY['owner','manager','cashier','captain']::public.restaurant_role[]) THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF g.status <> 'new' THEN RAISE EXCEPTION 'This order has already been handled.'; END IF;
  IF g.pay_state <> 'proof_sent' THEN RETURN g.pay_state; END IF;
  IF g.pay_proof IS NULL THEN RAISE EXCEPTION 'The guest has not sent a payment screenshot yet.'; END IF;
  PERFORM set_config('xtsy.payment_check', g.id::text, true);
  UPDATE guest_orders SET pay_state = 'paid', paid_at = now() WHERE id = g.id;
  RETURN 'paid';
END $function$
;

CREATE OR REPLACE FUNCTION public.verify_void_approval_code(_restaurant_id uuid, _bill_uid text, _code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  secret_value bytea;
  step_n bigint := floor(extract(epoch FROM clock_timestamp()) / 30)::bigint;
  valid_code boolean := false;
BEGIN
  IF auth.uid() IS NULL OR _bill_uid IS NULL OR length(_bill_uid) > 128
     OR _code !~ '^[0-9]{6}$' THEN RETURN false; END IF;
  IF NOT public.is_member(_restaurant_id, auth.uid()) THEN
    RAISE EXCEPTION 'Restaurant membership required' USING ERRCODE='42501';
  END IF;
  SELECT secret INTO secret_value FROM public.restaurant_void_totp
    WHERE restaurant_id = _restaurant_id AND enabled;
  IF secret_value IS NULL THEN RETURN false; END IF;

  valid_code := _code = public._void_totp_code(secret_value, step_n)
    OR _code = public._void_totp_code(secret_value, step_n - 1)
    OR _code = public._void_totp_code(secret_value, step_n + 1);
  IF NOT valid_code THEN RETURN false; END IF;

  INSERT INTO public.restaurant_void_approvals(restaurant_id, user_id, bill_uid, expires_at)
  VALUES (_restaurant_id, auth.uid(), _bill_uid, clock_timestamp() + interval '2 minutes');
  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.void_gift_card(_restaurant uuid, _card uuid)
 RETURNS public.gift_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _acc uuid; _row gift_cards;
BEGIN
  IF NOT public.is_restaurant_admin(_restaurant) THEN RAISE EXCEPTION 'Only the owner or a manager can cancel gift cards'; END IF;
  SELECT account_id INTO _acc FROM restaurants WHERE id = _restaurant;
  UPDATE gift_cards SET status = 'void' WHERE id = _card AND account_id = _acc AND status IN ('active', 'pending') RETURNING * INTO _row;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gift card not found or already cancelled'; END IF;
  INSERT INTO gift_card_events(card_id, account_id, restaurant_id, kind, amount, by_user) VALUES (_row.id, _acc, _restaurant, 'void', _row.balance, auth.uid());
  RETURN _row;
END $function$
;

CREATE OR REPLACE FUNCTION public.write_record_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE act text; diff jsonb := '[]'::jsonb; k text; p jsonb := NEW.payload; email text;
  noise text[] := ARRAY['updatedAt', 'syncedAt', 'synced', 'version', 'dirty'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    act := CASE WHEN NEW.deleted THEN 'deleted' ELSE 'created' END;
  ELSE
    IF NEW.deleted IS NOT DISTINCT FROM OLD.deleted AND NEW.payload IS NOT DISTINCT FROM OLD.payload THEN RETURN NEW; END IF;
    act := CASE WHEN NEW.deleted AND NOT OLD.deleted THEN 'deleted' WHEN OLD.deleted AND NOT NEW.deleted THEN 'restored' ELSE 'changed' END;
    IF act = 'changed' THEN
      FOR k IN SELECT key FROM jsonb_object_keys(coalesce(OLD.payload, '{}'::jsonb) || coalesce(NEW.payload, '{}'::jsonb)) AS t(key) ORDER BY 1 LOOP
        IF k = ANY (noise) THEN CONTINUE; END IF;
        IF (OLD.payload -> k) IS DISTINCT FROM (NEW.payload -> k) THEN
          diff := diff || jsonb_build_array(jsonb_build_object('field', k, 'from', OLD.payload -> k, 'to', NEW.payload -> k));
        END IF;
      END LOOP;
      IF jsonb_array_length(diff) = 0 THEN RETURN NEW; END IF;
    END IF;
    IF act = 'deleted' THEN p := OLD.payload; END IF;
  END IF;
  BEGIN email := auth.jwt() ->> 'email'; EXCEPTION WHEN OTHERS THEN email := NULL; END;
  INSERT INTO public.restaurant_audit_log (restaurant_id, user_id, user_email, device_id, kind, record_id, action, label, changes)
  VALUES (NEW.restaurant_id, auth.uid(), email, nullif(current_setting('xtsy.device', true), ''), NEW.kind, NEW.record_id, act,
    left(coalesce(p ->> 'billNo', p ->> 'kotNo', p ->> 'name', p ->> 'label', p ->> 'reference', p ->> 'tableLabel', p ->> 'phone', NEW.record_id), 120),
    CASE WHEN act = 'created' THEN jsonb_build_array(jsonb_build_object('field', '*', 'to', NEW.payload)) ELSE diff END);
  RETURN NEW;
END $function$
;

-- ===== constraints =====
ALTER TABLE public.account_events ADD CONSTRAINT account_events_pkey PRIMARY KEY (id);
ALTER TABLE public.accounts ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);
ALTER TABLE public.admin_code_uses ADD CONSTRAINT admin_code_uses_pkey PRIMARY KEY (restaurant_id, step);
ALTER TABLE public.bill_payments ADD CONSTRAINT bill_payments_pkey PRIMARY KEY (id);
ALTER TABLE public.cloud_orders ADD CONSTRAINT cloud_orders_pkey PRIMARY KEY (id);
ALTER TABLE public.counter_numbering ADD CONSTRAINT counter_numbering_pkey PRIMARY KEY (restaurant_id, source_series);
ALTER TABLE public.counter_print_jobs ADD CONSTRAINT counter_print_jobs_pkey PRIMARY KEY (id);
ALTER TABLE public.counter_print_routes ADD CONSTRAINT counter_print_routes_pkey PRIMARY KEY (restaurant_id);
ALTER TABLE public.gift_card_events ADD CONSTRAINT gift_card_events_pkey PRIMARY KEY (id);
ALTER TABLE public.gift_cards ADD CONSTRAINT gift_cards_pkey PRIMARY KEY (id);
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_pkey PRIMARY KEY (id);
ALTER TABLE public.guest_reservations ADD CONSTRAINT guest_reservations_pkey PRIMARY KEY (id);
ALTER TABLE public.inventory_items ADD CONSTRAINT inventory_items_pkey PRIMARY KEY (id);
ALTER TABLE public.kot_submission_tickets ADD CONSTRAINT kot_submission_tickets_pkey PRIMARY KEY (restaurant_id, submission_id, station, ticket_kind);
ALTER TABLE public.marketing_campaigns ADD CONSTRAINT marketing_campaigns_pkey PRIMARY KEY (id);
ALTER TABLE public.marketing_sends ADD CONSTRAINT marketing_sends_pkey PRIMARY KEY (campaign_id, phone);
ALTER TABLE public.password_reset_codes ADD CONSTRAINT password_reset_codes_pkey PRIMARY KEY (login);
ALTER TABLE public.plans ADD CONSTRAINT plans_pkey PRIMARY KEY (id);
ALTER TABLE public.platform_admin_emails ADD CONSTRAINT platform_admin_emails_pkey PRIMARY KEY (email);
ALTER TABLE public.platform_admins ADD CONSTRAINT platform_admins_pkey PRIMARY KEY (user_id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE public.qr_scans ADD CONSTRAINT qr_scans_pkey PRIMARY KEY (restaurant_id, day, source);
ALTER TABLE public.restaurant_admin_keys ADD CONSTRAINT restaurant_admin_keys_pkey PRIMARY KEY (restaurant_id);
ALTER TABLE public.restaurant_audit_log ADD CONSTRAINT restaurant_audit_log_pkey PRIMARY KEY (id);
ALTER TABLE public.restaurant_invites ADD CONSTRAINT restaurant_invites_pkey PRIMARY KEY (id);
ALTER TABLE public.restaurant_members ADD CONSTRAINT restaurant_members_pkey PRIMARY KEY (restaurant_id, user_id);
ALTER TABLE public.restaurant_number_allocations ADD CONSTRAINT restaurant_number_allocations_pkey PRIMARY KEY (restaurant_id, series, request_id);
ALTER TABLE public.restaurant_number_sequences ADD CONSTRAINT restaurant_number_sequences_pkey PRIMARY KEY (restaurant_id, series);
ALTER TABLE public.restaurant_records ADD CONSTRAINT restaurant_records_pkey PRIMARY KEY (restaurant_id, kind, record_id);
ALTER TABLE public.restaurant_void_approvals ADD CONSTRAINT restaurant_void_approvals_pkey PRIMARY KEY (id);
ALTER TABLE public.restaurant_void_totp ADD CONSTRAINT restaurant_void_totp_pkey PRIMARY KEY (restaurant_id);
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_pkey PRIMARY KEY (id);
ALTER TABLE public.settle_approvals ADD CONSTRAINT settle_approvals_pkey PRIMARY KEY (id);
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_pkey PRIMARY KEY (login);
ALTER TABLE public.terminals ADD CONSTRAINT terminals_pkey PRIMARY KEY (restaurant_id, device_id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);
ALTER TABLE public.bill_payments ADD CONSTRAINT bill_payments_restaurant_id_order_uid_payment_key_key UNIQUE (restaurant_id, order_uid, payment_key);
ALTER TABLE public.cloud_orders ADD CONSTRAINT cloud_orders_user_id_bill_no_key UNIQUE (user_id, bill_no);
ALTER TABLE public.counter_numbering ADD CONSTRAINT counter_numbering_restaurant_id_series_financial_year_key UNIQUE (restaurant_id, series, financial_year);
ALTER TABLE public.gift_cards ADD CONSTRAINT gift_cards_code_key UNIQUE (code);
ALTER TABLE public.guest_reservations ADD CONSTRAINT guest_reservations_restaurant_id_request_id_key UNIQUE (restaurant_id, request_id);
ALTER TABLE public.restaurant_invites ADD CONSTRAINT restaurant_invites_restaurant_id_email_key UNIQUE (restaurant_id, email);
ALTER TABLE public.restaurant_number_allocations ADD CONSTRAINT restaurant_number_allocations_restaurant_id_series_sequence_key UNIQUE (restaurant_id, series, sequence_number);
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_email_key UNIQUE (email);
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_user_id_key UNIQUE (user_id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);
ALTER TABLE public.accounts ADD CONSTRAINT accounts_status_check CHECK ((status = ANY (ARRAY['trialing'::text, 'active'::text, 'past_due'::text, 'suspended'::text, 'cancelled'::text])));
ALTER TABLE public.bill_payments ADD CONSTRAINT bill_payments_amount_positive CHECK ((amount > (0)::numeric));
ALTER TABLE public.bill_payments ADD CONSTRAINT bill_payments_mode_valid CHECK ((mode = ANY (ARRAY['cash'::text, 'upi'::text, 'card'::text, 'wallet'::text, 'credit'::text, 'points'::text, 'gift_card'::text]))) NOT VALID;
ALTER TABLE public.counter_print_jobs ADD CONSTRAINT counter_print_jobs_kind_check CHECK ((kind = ANY (ARRAY['bill'::text, 'kot'::text])));
ALTER TABLE public.counter_print_jobs ADD CONSTRAINT counter_print_jobs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'claimed'::text, 'dispatched'::text])));
ALTER TABLE public.gift_card_events ADD CONSTRAINT gift_card_events_kind_check CHECK ((kind = ANY (ARRAY['issue'::text, 'confirm'::text, 'redeem'::text, 'void'::text])));
ALTER TABLE public.gift_cards ADD CONSTRAINT gift_cards_balance_check CHECK ((balance >= (0)::numeric));
ALTER TABLE public.gift_cards ADD CONSTRAINT gift_cards_initial_amount_check CHECK ((initial_amount > (0)::numeric));
ALTER TABLE public.gift_cards ADD CONSTRAINT gift_cards_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'void'::text])));
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_channel_check CHECK ((channel = ANY (ARRAY['table'::text, 'online'::text])));
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_order_type_check CHECK (((order_type IS NULL) OR (order_type = ANY (ARRAY['dine-in'::text, 'takeaway'::text, 'delivery'::text]))));
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_pay_state_check CHECK ((pay_state = ANY (ARRAY['none'::text, 'awaiting_confirm'::text, 'awaiting_payment'::text, 'proof_sent'::text, 'paid'::text])));
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_payment_check CHECK ((payment = ANY (ARRAY['counter'::text, 'upi'::text, 'platform'::text])));
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_platform_check CHECK (((platform IS NULL) OR (platform = ANY (ARRAY['swiggy'::text, 'zomato'::text]))));
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_status_check CHECK ((status = ANY (ARRAY['new'::text, 'accepted'::text, 'ready'::text, 'completed'::text, 'rejected'::text, 'cancelled'::text])));
ALTER TABLE public.guest_reservations ADD CONSTRAINT guest_reservations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'arrived'::text, 'cancelled'::text, 'rejected'::text])));
ALTER TABLE public.marketing_campaigns ADD CONSTRAINT marketing_campaigns_message_check CHECK ((length(message) <= 1000));
ALTER TABLE public.marketing_campaigns ADD CONSTRAINT marketing_campaigns_mode_check CHECK ((mode = ANY (ARRAY['manual'::text, 'auto'::text])));
ALTER TABLE public.marketing_campaigns ADD CONSTRAINT marketing_campaigns_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80)));
ALTER TABLE public.marketing_sends ADD CONSTRAINT marketing_sends_phone_check CHECK ((phone ~ '^[0-9]{10,15}$'::text));
ALTER TABLE public.marketing_sends ADD CONSTRAINT marketing_sends_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'sent'::text, 'skipped'::text, 'failed'::text])));
ALTER TABLE public.platform_admin_emails ADD CONSTRAINT platform_admin_emails_email_check CHECK ((email = lower(email)));
ALTER TABLE public.restaurant_admin_keys ADD CONSTRAINT restaurant_admin_keys_secret_check CHECK ((secret ~ '^[0-9a-f]{40}$'::text));
ALTER TABLE public.restaurant_audit_log ADD CONSTRAINT restaurant_audit_log_action_check CHECK ((action = ANY (ARRAY['created'::text, 'changed'::text, 'deleted'::text, 'restored'::text])));
ALTER TABLE public.restaurant_invites ADD CONSTRAINT restaurant_invites_email_check CHECK (((email = lower(email)) AND ((char_length(email) >= 3) AND (char_length(email) <= 255))));
ALTER TABLE public.restaurant_number_allocations ADD CONSTRAINT restaurant_number_allocations_sequence_number_check CHECK ((sequence_number > 0));
ALTER TABLE public.restaurant_number_allocations ADD CONSTRAINT restaurant_number_allocations_series_check CHECK ((series = ANY (ARRAY['POS'::text, 'KOT'::text, 'STAY'::text])));
ALTER TABLE public.restaurant_number_sequences ADD CONSTRAINT restaurant_number_sequences_last_sequence_check CHECK ((last_sequence >= 0));
ALTER TABLE public.restaurant_number_sequences ADD CONSTRAINT restaurant_number_sequences_series_check CHECK ((series = ANY (ARRAY['POS'::text, 'KOT'::text, 'STAY'::text])));
ALTER TABLE public.restaurant_records ADD CONSTRAINT restaurant_records_kind_check CHECK ((kind = ANY (ARRAY['settings'::text, 'menu'::text, 'table'::text, 'order'::text, 'kot'::text, 'inventory'::text, 'material'::text, 'supplier'::text, 'stock_entry'::text, 'customer'::text, 'day_close'::text, 'ledger'::text])));
ALTER TABLE public.restaurant_records ADD CONSTRAINT restaurant_records_payload_check CHECK ((pg_column_size(payload) < 262144));
ALTER TABLE public.restaurant_records ADD CONSTRAINT restaurant_records_record_id_check CHECK (((char_length(record_id) >= 1) AND (char_length(record_id) <= 200)));
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_branding_size CHECK ((octet_length((branding)::text) <= 700000));
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_marketing_size CHECK ((octet_length((marketing)::text) <= 20000));
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 120)));
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_slug_format CHECK (((slug IS NULL) OR (slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'::text)));
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_check CHECK (((login <> 'admin'::text) OR active));
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_devices_check CHECK (((cardinality(devices) > 0) AND (devices <@ ARRAY['android'::text, 'ios'::text, 'desktop'::text])));
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_display_name_check CHECK (((length(display_name) >= 1) AND (length(display_name) <= 40)));
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_login_check CHECK ((login = ANY (ARRAY['admin'::text, 'billdesk'::text, 'waiter'::text])));
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_whatsapp_check CHECK ((whatsapp ~ '^([0-9]{11,15})?$'::text));
ALTER TABLE public.terminals ADD CONSTRAINT terminals_app_check CHECK ((app = ANY (ARRAY[''::text, 'manager'::text, 'pos'::text, 'waiter'::text])));
ALTER TABLE public.terminals ADD CONSTRAINT terminals_description_check CHECK ((length(description) <= 60));
ALTER TABLE public.terminals ADD CONSTRAINT terminals_device_id_check CHECK ((device_id ~ '^[a-z0-9-]{8,64}$'::text));
ALTER TABLE public.terminals ADD CONSTRAINT terminals_device_kind_check CHECK ((device_kind = ANY (ARRAY[''::text, 'android'::text, 'ios'::text, 'desktop'::text])));
ALTER TABLE public.terminals ADD CONSTRAINT terminals_series_check CHECK ((length(series) <= 12));
ALTER TABLE public.terminals ADD CONSTRAINT terminals_status_check CHECK ((status = ANY (ARRAY['active'::text, 'blocked'::text, 'over_plan'::text, 'pending'::text])));
ALTER TABLE public.account_events ADD CONSTRAINT account_events_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;
ALTER TABLE public.accounts ADD CONSTRAINT accounts_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.plans(id);
ALTER TABLE public.bill_payments ADD CONSTRAINT bill_payments_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.counter_numbering ADD CONSTRAINT counter_numbering_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id);
ALTER TABLE public.counter_print_jobs ADD CONSTRAINT counter_print_jobs_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.counter_print_routes ADD CONSTRAINT counter_print_routes_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.gift_card_events ADD CONSTRAINT gift_card_events_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.gift_cards(id) ON DELETE CASCADE;
ALTER TABLE public.guest_orders ADD CONSTRAINT guest_orders_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.guest_reservations ADD CONSTRAINT guest_reservations_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id);
ALTER TABLE public.kot_submission_tickets ADD CONSTRAINT kot_submission_tickets_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.marketing_campaigns ADD CONSTRAINT marketing_campaigns_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.marketing_sends ADD CONSTRAINT marketing_sends_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE;
ALTER TABLE public.marketing_sends ADD CONSTRAINT marketing_sends_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.password_reset_codes ADD CONSTRAINT password_reset_codes_login_fkey FOREIGN KEY (login) REFERENCES public.staff_logins(login) ON DELETE CASCADE;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.qr_scans ADD CONSTRAINT qr_scans_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_admin_keys ADD CONSTRAINT restaurant_admin_keys_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_invites ADD CONSTRAINT restaurant_invites_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.restaurant_invites ADD CONSTRAINT restaurant_invites_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_members ADD CONSTRAINT restaurant_members_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_members ADD CONSTRAINT restaurant_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_number_allocations ADD CONSTRAINT restaurant_number_allocations_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_number_sequences ADD CONSTRAINT restaurant_number_sequences_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_records ADD CONSTRAINT restaurant_records_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_void_approvals ADD CONSTRAINT restaurant_void_approvals_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurant_void_totp ADD CONSTRAINT restaurant_void_totp_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;
ALTER TABLE public.restaurants ADD CONSTRAINT restaurants_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.settle_approvals ADD CONSTRAINT settle_approvals_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE SET NULL;
ALTER TABLE public.staff_logins ADD CONSTRAINT staff_logins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.terminals ADD CONSTRAINT terminals_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- ===== indexes =====
CREATE INDEX account_events_account ON public.account_events USING btree (account_id, created_at DESC);
CREATE INDEX account_events_recent ON public.account_events USING btree (id DESC);
CREATE INDEX accounts_plan_id_idx ON public.accounts USING btree (plan_id);
CREATE INDEX counter_print_pending ON public.counter_print_jobs USING btree (restaurant_id, target_device, created_at) WHERE (status = 'pending'::text);
CREATE UNIQUE INDEX gift_card_bill_redemption_unique ON public.gift_card_events USING btree (restaurant_id, order_uid) WHERE ((order_uid IS NOT NULL) AND (kind = 'redeem'::text));
CREATE INDEX gift_card_events_account_idx ON public.gift_card_events USING btree (account_id, at DESC);
CREATE INDEX gift_card_events_card_idx ON public.gift_card_events USING btree (card_id, at DESC);
CREATE INDEX gift_cards_account_idx ON public.gift_cards USING btree (account_id, created_at DESC);
CREATE INDEX guest_orders_queue ON public.guest_orders USING btree (restaurant_id, status, created_at DESC);
CREATE UNIQUE INDEX guest_orders_restaurant_qr_no ON public.guest_orders USING btree (restaurant_id, qr_no) WHERE (qr_no IS NOT NULL);
CREATE INDEX guest_reservation_slot ON public.guest_reservations USING btree (restaurant_id, table_id, arrival_at, end_at) WHERE (status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'arrived'::text]));
CREATE UNIQUE INDEX inventory_items_user_menu_item_unique ON public.inventory_items USING btree (user_id, menu_item_id) WHERE (menu_item_id IS NOT NULL);
CREATE INDEX marketing_campaigns_recent ON public.marketing_campaigns USING btree (restaurant_id, created_at DESC);
CREATE INDEX marketing_sends_phone ON public.marketing_sends USING btree (restaurant_id, phone, at DESC);
CREATE INDEX restaurant_audit_log_at ON public.restaurant_audit_log USING btree (restaurant_id, at DESC);
CREATE INDEX restaurant_audit_log_device ON public.restaurant_audit_log USING btree (restaurant_id, device_id, at DESC);
CREATE INDEX restaurant_audit_log_record_idx ON public.restaurant_audit_log USING btree (restaurant_id, kind, record_id, at DESC);
CREATE INDEX restaurant_invites_email_idx ON public.restaurant_invites USING btree (email);
CREATE INDEX restaurant_invites_invited_by_idx ON public.restaurant_invites USING btree (invited_by);
CREATE INDEX restaurant_members_user_idx ON public.restaurant_members USING btree (user_id);
CREATE INDEX restaurant_records_cursor ON public.restaurant_records USING btree (restaurant_id, updated_at);
CREATE INDEX restaurant_void_approvals_restaurant_id_idx ON public.restaurant_void_approvals USING btree (restaurant_id);
CREATE INDEX restaurants_account ON public.restaurants USING btree (account_id);
CREATE INDEX restaurants_created_by_idx ON public.restaurants USING btree (created_by);
CREATE UNIQUE INDEX restaurants_slug ON public.restaurants USING btree (slug);
CREATE INDEX settle_approvals_restaurant_idx ON public.settle_approvals USING btree (restaurant_id, user_id, created_at DESC);
CREATE INDEX staff_logins_restaurant_id_idx ON public.staff_logins USING btree (restaurant_id);

-- ===== replica identity =====


-- ===== triggers =====
CREATE TRIGGER accounts_clear_custom_price BEFORE UPDATE OF plan_id ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.clear_custom_price_on_plan_change();
CREATE TRIGGER bill_payments_validate_row BEFORE INSERT ON public.bill_payments FOR EACH ROW EXECUTE FUNCTION public.validate_bill_payment_row();
CREATE TRIGGER guest_orders_origin BEFORE UPDATE ON public.guest_orders FOR EACH ROW EXECUTE FUNCTION public.guard_guest_order_origin();
CREATE TRIGGER guest_orders_pay_state BEFORE INSERT ON public.guest_orders FOR EACH ROW EXECUTE FUNCTION public.guest_order_pay_state_default();
CREATE TRIGGER guest_orders_qr_no BEFORE INSERT ON public.guest_orders FOR EACH ROW EXECUTE FUNCTION public.assign_guest_order_qr_no();
CREATE TRIGGER guest_orders_touch BEFORE UPDATE ON public.guest_orders FOR EACH ROW EXECUTE FUNCTION public.touch_guest_order();
CREATE TRIGGER enforce_booking_entitlement BEFORE UPDATE ON public.guest_reservations FOR EACH ROW EXECUTE FUNCTION public.guard_booking_entitlement();
CREATE TRIGGER marketing_sends_count AFTER INSERT OR DELETE OR UPDATE ON public.marketing_sends FOR EACH ROW EXECUTE FUNCTION public.count_campaign_sends();
CREATE TRIGGER plans_keep_customer_prices AFTER UPDATE OF monthly_price, included_rooms, extra_room_price ON public.plans FOR EACH ROW EXECUTE FUNCTION public.keep_price_for_current_customers();
CREATE TRIGGER plans_log_changes AFTER INSERT OR DELETE OR UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.log_plan_catalogue_change();
CREATE TRIGGER restaurant_invites_staff_limit BEFORE INSERT ON public.restaurant_invites FOR EACH ROW EXECUTE FUNCTION public.check_staff_limit();
CREATE TRIGGER a_strip_settings_admin_code BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.strip_settings_admin_code();
CREATE TRIGGER guard_bill_print_number BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_bill_print_number();
CREATE TRIGGER guard_cashier_bill_lines BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_bill_lines();
CREATE TRIGGER guard_cashier_line_prices BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_line_prices();
CREATE TRIGGER guard_customer_points_adjustment BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_customer_points_adjustment();
CREATE TRIGGER guard_loyalty_points BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_loyalty_points();
CREATE TRIGGER restaurant_records_audit AFTER INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.write_record_audit();
CREATE TRIGGER restaurant_records_canonical_number BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.canonical_retained_bill_number();
CREATE TRIGGER restaurant_records_kot_dedupe BEFORE INSERT ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.dedupe_kot_submission();
CREATE TRIGGER restaurant_records_kot_identity BEFORE UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.protect_kot_submission_identity();
CREATE TRIGGER restaurant_records_launch_cutoff BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.reject_prelaunch_records();
CREATE TRIGGER restaurant_records_ledger_guard BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW WHEN ((new.kind = 'ledger'::text)) EXECUTE FUNCTION public.guard_ledger_entry();
CREATE TRIGGER restaurant_records_link_gift_card AFTER INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.link_bill_gift_card();
CREATE TRIGGER restaurant_records_numbering_guard BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_restaurant_numbered_records();
CREATE TRIGGER restaurant_records_points_value BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_settled_bill_points_value();
CREATE TRIGGER restaurant_records_protect_bills BEFORE UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.protect_closed_bills();
CREATE TRIGGER restaurant_records_purchase_guard BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.protect_purchase_ledger();
CREATE TRIGGER restaurant_records_resync_payments AFTER UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.resync_bill_payments_after_amendment();
CREATE TRIGGER restaurant_records_settle_role BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW WHEN ((new.kind = 'order'::text)) EXECUTE FUNCTION public.guard_settle_role();
CREATE TRIGGER restaurant_records_settled_amendment BEFORE UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.guard_settled_bill_amendment();
CREATE TRIGGER restaurant_records_staff_bill_changes BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW WHEN ((new.kind = 'order'::text)) EXECUTE FUNCTION public.guard_staff_bill_changes();
CREATE TRIGGER restaurant_records_touch BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.touch_record();
CREATE TRIGGER restaurant_records_validate_settlement BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.validate_settled_order_payload();
CREATE TRIGGER restaurant_records_version BEFORE INSERT OR UPDATE ON public.restaurant_records FOR EACH ROW EXECUTE FUNCTION public.bump_record_version();
CREATE TRIGGER guard_branding_feature BEFORE UPDATE ON public.restaurants FOR EACH ROW EXECUTE FUNCTION public.guard_branding_feature();
CREATE TRIGGER staff_logins_apply BEFORE INSERT OR UPDATE ON public.staff_logins FOR EACH ROW EXECUTE FUNCTION public.apply_staff_login();
CREATE TRIGGER terminals_enforce_seats BEFORE INSERT OR UPDATE OF status, app ON public.terminals FOR EACH ROW EXECUTE FUNCTION public.enforce_terminal_seats();

-- ===== row level security =====
ALTER TABLE public.account_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_code_uses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counter_numbering ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counter_print_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counter_print_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_card_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kot_submission_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admin_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_admin_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_number_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_number_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_void_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_void_totp ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settle_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_logins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- ===== policies =====
CREATE POLICY "owners read account events" ON public.account_events AS PERMISSIVE FOR SELECT TO authenticated USING ((public.is_account_owner(account_id) OR public.is_platform_admin()));
CREATE POLICY "members read account" ON public.accounts AS PERMISSIVE FOR SELECT TO authenticated USING ((public.is_account_member(id) OR public.is_platform_admin()));
CREATE POLICY "Members read bill payments" ON public.bill_payments AS PERMISSIVE FOR SELECT TO authenticated USING (((restaurant_id IN ( SELECT public.admin_restaurant_ids() AS admin_restaurant_ids)) OR (public.is_restaurant_member(restaurant_id) AND (recorded_by = ( SELECT auth.uid() AS uid)) AND (created_at > (now() - '36:00:00'::interval)))));
CREATE POLICY "Members record bill payments" ON public.bill_payments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((public.has_restaurant_role(restaurant_id, ( SELECT auth.uid() AS uid), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role, 'cashier'::public.restaurant_role]) AND (recorded_by = ( SELECT auth.uid() AS uid))));
CREATE POLICY "Users can insert their own cloud orders" ON public.cloud_orders AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can read their own cloud orders" ON public.cloud_orders AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can update their own cloud orders" ON public.cloud_orders AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY members_read_numbering ON public.counter_numbering AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_member(restaurant_id, auth.uid()));
CREATE POLICY own_print_job_status ON public.counter_print_jobs AS PERMISSIVE FOR SELECT TO authenticated USING (((requested_by = auth.uid()) AND public.is_member(restaurant_id, auth.uid())));
CREATE POLICY member_read_print_route ON public.counter_print_routes AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_member(restaurant_id, auth.uid()));
CREATE POLICY "Brand members read gift card history" ON public.gift_card_events AS PERMISSIVE FOR SELECT TO authenticated USING ((public.is_account_member(account_id) AND public.member_account_feature(account_id, 'gift_cards'::text)));
CREATE POLICY "Brand members read gift cards" ON public.gift_cards AS PERMISSIVE FOR SELECT TO authenticated USING ((public.is_account_member(account_id) AND public.member_account_feature(account_id, 'gift_cards'::text)));
CREATE POLICY "staff handle guest orders" ON public.guest_orders AS PERMISSIVE FOR UPDATE TO authenticated USING ((public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role, 'cashier'::public.restaurant_role, 'captain'::public.restaurant_role]) AND (restaurant_id IN ( SELECT public.readable_restaurant_ids() AS readable_restaurant_ids)))) WITH CHECK ((public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role, 'cashier'::public.restaurant_role, 'captain'::public.restaurant_role]) AND (restaurant_id IN ( SELECT public.readable_restaurant_ids() AS readable_restaurant_ids))));
CREATE POLICY "staff read guest orders" ON public.guest_orders AS PERMISSIVE FOR SELECT TO authenticated USING ((public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role, 'cashier'::public.restaurant_role, 'captain'::public.restaurant_role]) AND (restaurant_id IN ( SELECT public.readable_restaurant_ids() AS readable_restaurant_ids))));
CREATE POLICY reservation_staff_read ON public.guest_reservations AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_member(restaurant_id, auth.uid()));
CREATE POLICY "Users can delete their own inventory" ON public.inventory_items AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert their own inventory" ON public.inventory_items AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can read their own inventory" ON public.inventory_items AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can update their own inventory" ON public.inventory_items AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "admins manage campaigns" ON public.marketing_campaigns AS PERMISSIVE FOR ALL TO authenticated USING ((public.has_restaurant_role(restaurant_id, ( SELECT auth.uid() AS uid), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]) AND public.member_account_feature(public.account_of(restaurant_id), 'marketing'::text))) WITH CHECK ((public.has_restaurant_role(restaurant_id, ( SELECT auth.uid() AS uid), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]) AND public.member_account_feature(public.account_of(restaurant_id), 'marketing'::text)));
CREATE POLICY "admins manage sends" ON public.marketing_sends AS PERMISSIVE FOR ALL TO authenticated USING ((public.has_restaurant_role(restaurant_id, ( SELECT auth.uid() AS uid), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]) AND public.member_account_feature(public.account_of(restaurant_id), 'marketing'::text))) WITH CHECK ((public.has_restaurant_role(restaurant_id, ( SELECT auth.uid() AS uid), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]) AND public.member_account_feature(public.account_of(restaurant_id), 'marketing'::text)));
CREATE POLICY "anyone reads active plans" ON public.plans AS PERMISSIVE FOR SELECT TO anon, authenticated USING (active);
CREATE POLICY "platform admins read all plans" ON public.plans AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_platform_admin());
CREATE POLICY "admins see themselves" ON public.platform_admins AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "Users can read their own profile" ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = id));
CREATE POLICY "Users can update their own profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));
CREATE POLICY "admins read scans" ON public.qr_scans AS PERMISSIVE FOR SELECT TO authenticated USING ((public.has_restaurant_role(restaurant_id, ( SELECT auth.uid() AS uid), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]) AND public.member_account_feature(public.account_of(restaurant_id), 'marketing'::text)));
CREATE POLICY "Admins read the audit log" ON public.restaurant_audit_log AS PERMISSIVE FOR SELECT TO authenticated USING ((public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]) AND public.member_account_feature(( SELECT r.account_id
   FROM public.restaurants r
  WHERE (r.id = restaurant_audit_log.restaurant_id)), 'audit_log'::text)));
CREATE POLICY "Admins can cancel invites" ON public.restaurant_invites AS PERMISSIVE FOR DELETE TO authenticated USING (public.is_restaurant_admin(restaurant_id));
CREATE POLICY "Admins can invite staff" ON public.restaurant_invites AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((public.is_restaurant_admin(restaurant_id) AND ((role <> 'owner'::public.restaurant_role) OR (public.restaurant_role_of(restaurant_id) = 'owner'::public.restaurant_role)) AND (invited_by = auth.uid())));
CREATE POLICY "Admins can see invites" ON public.restaurant_invites AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_restaurant_admin(restaurant_id));
CREATE POLICY "managers add invites" ON public.restaurant_invites AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]) AND ((role <> 'owner'::public.restaurant_role) OR public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role]))));
CREATE POLICY "managers read invites" ON public.restaurant_invites AS PERMISSIVE FOR SELECT TO authenticated USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]));
CREATE POLICY "managers remove invites" ON public.restaurant_invites AS PERMISSIVE FOR DELETE TO authenticated USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]));
CREATE POLICY "Members can see their team" ON public.restaurant_members AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_restaurant_member(restaurant_id));
CREATE POLICY "members read team" ON public.restaurant_members AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_member(restaurant_id, auth.uid()));
CREATE POLICY restaurant_members_read_number_sequences ON public.restaurant_number_sequences AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_restaurant_member(restaurant_id));
CREATE POLICY "members read records while live; owners after expiry" ON public.restaurant_records AS PERMISSIVE FOR SELECT TO authenticated USING (((restaurant_id IN ( SELECT public.readable_restaurant_ids() AS readable_restaurant_ids)) AND ((restaurant_id IN ( SELECT public.admin_restaurant_ids() AS admin_restaurant_ids)) OR (kind <> ALL (ARRAY['ledger'::text, 'day_close'::text, 'order'::text, 'stock_entry'::text])) OR ((kind = 'order'::text) AND ((COALESCE((payload ->> 'status'::text), ''::text) <> ALL (ARRAY['settled'::text, 'cancelled'::text, 'void'::text])) OR (updated_at > (now() - '02:00:00'::interval)) OR ((updated_by = ( SELECT auth.uid() AS uid)) AND (updated_at > (now() - '36:00:00'::interval))))) OR ((kind = 'stock_entry'::text) AND (updated_at > (now() - '3 days'::interval))))));
CREATE POLICY "members update records" ON public.restaurant_records AS PERMISSIVE FOR UPDATE TO authenticated USING ((public.is_member(restaurant_id, auth.uid()) AND (restaurant_id IN ( SELECT public.readable_restaurant_ids() AS readable_restaurant_ids)))) WITH CHECK ((public.is_member(restaurant_id, auth.uid()) AND (restaurant_id IN ( SELECT public.readable_restaurant_ids() AS readable_restaurant_ids)) AND ((kind <> ALL (ARRAY['settings'::text, 'menu'::text, 'material'::text, 'supplier'::text])) OR public.is_restaurant_admin_of(restaurant_id))));
CREATE POLICY "members write records" ON public.restaurant_records AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((public.is_member(restaurant_id, auth.uid()) AND (restaurant_id IN ( SELECT public.readable_restaurant_ids() AS readable_restaurant_ids)) AND ((kind <> ALL (ARRAY['settings'::text, 'menu'::text, 'material'::text, 'supplier'::text])) OR public.is_restaurant_admin_of(restaurant_id) OR ((kind = 'material'::text) AND public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['cashier'::public.restaurant_role])))));
CREATE POLICY "Admins can rename their restaurant" ON public.restaurants AS PERMISSIVE FOR UPDATE TO authenticated USING (public.is_restaurant_admin(id)) WITH CHECK (public.is_restaurant_admin(id));
CREATE POLICY "Members can read their restaurant" ON public.restaurants AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_restaurant_member(id));
CREATE POLICY "members read restaurant" ON public.restaurants AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_member(id, auth.uid()));
CREATE POLICY "owners rename restaurant" ON public.restaurants AS PERMISSIVE FOR UPDATE TO authenticated USING (public.has_restaurant_role(id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role])) WITH CHECK (public.has_restaurant_role(id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]));
CREATE POLICY "admins change logins" ON public.staff_logins AS PERMISSIVE FOR UPDATE TO authenticated USING (((restaurant_id IS NOT NULL) AND public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]))) WITH CHECK (((restaurant_id IS NOT NULL) AND public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role])));
CREATE POLICY "see own login or all as admin" ON public.staff_logins AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR ((restaurant_id IS NOT NULL) AND public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]))));
CREATE POLICY "admins change terminals" ON public.terminals AS PERMISSIVE FOR UPDATE TO authenticated USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role])) WITH CHECK (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]));
CREATE POLICY "admins release terminals" ON public.terminals AS PERMISSIVE FOR DELETE TO authenticated USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]));
CREATE POLICY "admins see terminals" ON public.terminals AS PERMISSIVE FOR SELECT TO authenticated USING (public.has_restaurant_role(restaurant_id, auth.uid(), ARRAY['owner'::public.restaurant_role, 'manager'::public.restaurant_role]));
CREATE POLICY "Users can read their own role" ON public.user_roles AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));

-- ===== table and sequence privileges =====
REVOKE ALL ON SEQUENCE public.account_events_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.account_events_id_seq TO anon;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.account_events_id_seq TO authenticated;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.account_events_id_seq TO service_role;
REVOKE ALL ON SEQUENCE public.restaurant_audit_log_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.restaurant_audit_log_id_seq TO anon;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.restaurant_audit_log_id_seq TO authenticated;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.restaurant_audit_log_id_seq TO service_role;
REVOKE ALL ON TABLE public.account_events FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.account_events TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.account_events TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.account_events TO service_role;
REVOKE ALL ON TABLE public.accounts FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.accounts TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.accounts TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.accounts TO service_role;
REVOKE ALL ON TABLE public.admin_code_uses FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.admin_code_uses TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.admin_code_uses TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.admin_code_uses TO service_role;
REVOKE ALL ON TABLE public.bill_payments FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.bill_payments TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.bill_payments TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.bill_payments TO service_role;
REVOKE ALL ON TABLE public.cloud_orders FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.cloud_orders TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.cloud_orders TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.cloud_orders TO service_role;
REVOKE ALL ON TABLE public.counter_numbering FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_numbering TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_numbering TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_numbering TO service_role;
REVOKE ALL ON TABLE public.counter_print_jobs FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_print_jobs TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_print_jobs TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_print_jobs TO service_role;
REVOKE ALL ON TABLE public.counter_print_routes FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_print_routes TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_print_routes TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.counter_print_routes TO service_role;
REVOKE ALL ON TABLE public.gift_card_events FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.gift_card_events TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.gift_card_events TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.gift_card_events TO service_role;
REVOKE ALL ON TABLE public.gift_cards FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.gift_cards TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.gift_cards TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.gift_cards TO service_role;
REVOKE ALL ON TABLE public.guest_orders FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.guest_orders TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.guest_orders TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.guest_orders TO service_role;
REVOKE ALL ON TABLE public.guest_reservations FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.guest_reservations TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.guest_reservations TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.guest_reservations TO service_role;
REVOKE ALL ON TABLE public.inventory_items FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inventory_items TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inventory_items TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.inventory_items TO service_role;
REVOKE ALL ON TABLE public.kot_submission_tickets FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.kot_submission_tickets TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.kot_submission_tickets TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.kot_submission_tickets TO service_role;
REVOKE ALL ON TABLE public.marketing_campaigns FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.marketing_campaigns TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.marketing_campaigns TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.marketing_campaigns TO service_role;
REVOKE ALL ON TABLE public.marketing_sends FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.marketing_sends TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.marketing_sends TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.marketing_sends TO service_role;
REVOKE ALL ON TABLE public.password_reset_codes FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.password_reset_codes TO service_role;
REVOKE ALL ON TABLE public.plans FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.plans TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.plans TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.plans TO service_role;
REVOKE ALL ON TABLE public.platform_admin_emails FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.platform_admin_emails TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.platform_admin_emails TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.platform_admin_emails TO service_role;
REVOKE ALL ON TABLE public.platform_admins FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.platform_admins TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.platform_admins TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.platform_admins TO service_role;
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.profiles TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.profiles TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.profiles TO service_role;
REVOKE ALL ON TABLE public.qr_scans FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.qr_scans TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.qr_scans TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.qr_scans TO service_role;
REVOKE ALL ON TABLE public.restaurant_admin_keys FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_admin_keys TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_admin_keys TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_admin_keys TO service_role;
REVOKE ALL ON TABLE public.restaurant_audit_log FROM PUBLIC, anon, authenticated, service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE public.restaurant_audit_log TO anon;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER ON TABLE public.restaurant_audit_log TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_audit_log TO service_role;
REVOKE ALL ON TABLE public.restaurant_invites FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_invites TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_invites TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_invites TO service_role;
REVOKE ALL ON TABLE public.restaurant_members FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_members TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_members TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_members TO service_role;
REVOKE ALL ON TABLE public.restaurant_number_allocations FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_number_allocations TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_number_allocations TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_number_allocations TO service_role;
REVOKE ALL ON TABLE public.restaurant_number_sequences FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_number_sequences TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_number_sequences TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_number_sequences TO service_role;
REVOKE ALL ON TABLE public.restaurant_records FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_records TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_records TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_records TO service_role;
REVOKE ALL ON TABLE public.restaurant_void_approvals FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_void_approvals TO service_role;
REVOKE ALL ON TABLE public.restaurant_void_totp FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurant_void_totp TO service_role;
REVOKE ALL ON TABLE public.restaurants FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurants TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE public.restaurants TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.restaurants TO service_role;
REVOKE ALL ON TABLE public.settle_approvals FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.settle_approvals TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.settle_approvals TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.settle_approvals TO service_role;
REVOKE ALL ON TABLE public.staff_logins FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.staff_logins TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.staff_logins TO service_role;
REVOKE ALL ON TABLE public.terminals FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, SELECT ON TABLE public.terminals TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.terminals TO service_role;
REVOKE ALL ON TABLE public.user_roles FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.user_roles TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.user_roles TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.user_roles TO service_role;

-- ===== column privileges =====
GRANT SELECT (account_id) ON TABLE public.restaurants TO anon;
GRANT SELECT (account_id) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (branding) ON TABLE public.restaurants TO authenticated;
GRANT UPDATE (branding) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (branding) ON TABLE public.restaurants TO anon;
GRANT SELECT (city) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (city) ON TABLE public.restaurants TO anon;
GRANT UPDATE (city) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (created_at) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (created_at) ON TABLE public.restaurants TO anon;
GRANT SELECT (created_by) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (created_by) ON TABLE public.restaurants TO anon;
GRANT SELECT (id) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (id) ON TABLE public.restaurants TO anon;
GRANT SELECT (launched_at) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (launched_at) ON TABLE public.restaurants TO anon;
GRANT UPDATE (marketing) ON TABLE public.restaurants TO authenticated;
GRANT UPDATE (name) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (name) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (name) ON TABLE public.restaurants TO anon;
GRANT UPDATE (ordering) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (ordering) ON TABLE public.restaurants TO authenticated;
GRANT SELECT (ordering) ON TABLE public.restaurants TO anon;
GRANT SELECT (slug) ON TABLE public.restaurants TO anon;
GRANT SELECT (slug) ON TABLE public.restaurants TO authenticated;
GRANT UPDATE (slug) ON TABLE public.restaurants TO authenticated;
GRANT UPDATE (active) ON TABLE public.staff_logins TO authenticated;
GRANT UPDATE (devices) ON TABLE public.staff_logins TO authenticated;
GRANT UPDATE (display_name) ON TABLE public.staff_logins TO authenticated;
GRANT UPDATE (whatsapp) ON TABLE public.staff_logins TO authenticated;
GRANT UPDATE (description) ON TABLE public.terminals TO authenticated;
GRANT UPDATE (status) ON TABLE public.terminals TO authenticated;

-- ===== function privileges =====
REVOKE ALL ON FUNCTION public._void_totp_code(bytea,bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._void_totp_code(bytea,bigint) TO service_role;
REVOKE ALL ON FUNCTION public.accept_restaurant_invites() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_restaurant_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_restaurant_invites() TO service_role;
REVOKE ALL ON FUNCTION public.account_feature(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.account_feature(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.account_is_live(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.account_is_live(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.account_of(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.account_of(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.admin_accounts() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_accounts() TO service_role;
REVOKE ALL ON FUNCTION public.admin_code_key(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_code_key(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_code_key(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.admin_code_step(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_code_step(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.admin_record_payment(uuid,numeric,integer,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_record_payment(uuid,numeric,integer,text) TO service_role;
REVOKE ALL ON FUNCTION public.admin_restaurant_ids() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_restaurant_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_restaurant_ids() TO service_role;
REVOKE ALL ON FUNCTION public.admin_save_plan(text,text,integer,integer,integer,integer,jsonb,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_plan(text,text,integer,integer,integer,integer,jsonb,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.admin_update_account(uuid,text,text,timestamp with time zone,timestamp with time zone,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_account(uuid,text,text,timestamp with time zone,timestamp with time zone,text) TO service_role;
REVOKE ALL ON FUNCTION public.allocate_restaurant_number(uuid,text,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.allocate_restaurant_number(uuid,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_restaurant_number(uuid,text,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.allot_guest_reservation(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.allot_guest_reservation(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allot_guest_reservation(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.apply_staff_login() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_staff_login() TO service_role;
REVOKE ALL ON FUNCTION public.approve_admin_action(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_admin_action(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_admin_action(uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.approve_bill_print(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_bill_print(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_bill_print(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.approve_settlement(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_settlement(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_settlement(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.approve_this_terminal(uuid,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_this_terminal(uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_this_terminal(uuid,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.assign_guest_order_qr_no() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_guest_order_qr_no() TO service_role;
REVOKE ALL ON FUNCTION public.bump_record_version() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bump_record_version() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.bump_record_version() TO anon;
GRANT EXECUTE ON FUNCTION public.bump_record_version() TO authenticated;
GRANT EXECUTE ON FUNCTION public.bump_record_version() TO service_role;
REVOKE ALL ON FUNCTION public.canonical_retained_bill_number() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.canonical_retained_bill_number() TO service_role;
REVOKE ALL ON FUNCTION public.check_staff_limit() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_staff_limit() TO service_role;
REVOKE ALL ON FUNCTION public.claim_counter_print(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_counter_print(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_counter_print(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.claim_offline_number(uuid,text,uuid,bigint,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_offline_number(uuid,text,uuid,bigint,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_offline_number(uuid,text,uuid,bigint,text) TO service_role;
REVOKE ALL ON FUNCTION public.clear_custom_price_on_plan_change() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.clear_custom_price_on_plan_change() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_custom_price_on_plan_change() TO anon;
GRANT EXECUTE ON FUNCTION public.clear_custom_price_on_plan_change() TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_custom_price_on_plan_change() TO service_role;
REVOKE ALL ON FUNCTION public.configure_counter_printer(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.configure_counter_printer(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.configure_counter_printer(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.confirm_gift_card_payment(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_gift_card_payment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_gift_card_payment(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.confirm_guest_order_payment(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_guest_order_payment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_guest_order_payment(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.count_campaign_sends() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.count_campaign_sends() TO service_role;
REVOKE ALL ON FUNCTION public.create_outlet(uuid,text,text,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_outlet(uuid,text,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_outlet(uuid,text,text,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.create_restaurant(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_restaurant(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_restaurant(text) TO service_role;
REVOKE ALL ON FUNCTION public.create_restaurant_user_records() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_restaurant_user_records() TO service_role;
REVOKE ALL ON FUNCTION public.decide_terminal(uuid,text,text,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_terminal(uuid,text,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_terminal(uuid,text,text,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.dedupe_kot_submission() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.dedupe_kot_submission() TO service_role;
REVOKE ALL ON FUNCTION public.enforce_terminal_seats() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enforce_terminal_seats() TO service_role;
REVOKE ALL ON FUNCTION public.enqueue_counter_print(uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_counter_print(uuid,uuid,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_counter_print(uuid,uuid,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.finish_counter_print(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finish_counter_print(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finish_counter_print(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.get_void_approval_code() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_void_approval_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_void_approval_code() TO service_role;
REVOKE ALL ON FUNCTION public.guard_bill_print_number() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_bill_print_number() TO service_role;
REVOKE ALL ON FUNCTION public.guard_booking_entitlement() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_booking_entitlement() TO service_role;
REVOKE ALL ON FUNCTION public.guard_branding_feature() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_branding_feature() TO service_role;
REVOKE ALL ON FUNCTION public.guard_cashier_bill_lines() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_cashier_bill_lines() TO service_role;
REVOKE ALL ON FUNCTION public.guard_cashier_line_prices() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_cashier_line_prices() TO service_role;
REVOKE ALL ON FUNCTION public.guard_customer_points_adjustment() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_customer_points_adjustment() TO service_role;
REVOKE ALL ON FUNCTION public.guard_guest_order_origin() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_guest_order_origin() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.guard_guest_order_origin() TO anon;
GRANT EXECUTE ON FUNCTION public.guard_guest_order_origin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.guard_guest_order_origin() TO service_role;
REVOKE ALL ON FUNCTION public.guard_ledger_entry() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_ledger_entry() TO service_role;
REVOKE ALL ON FUNCTION public.guard_loyalty_points() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_loyalty_points() TO service_role;
REVOKE ALL ON FUNCTION public.guard_num(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_num(text) TO service_role;
REVOKE ALL ON FUNCTION public.guard_restaurant_numbered_records() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_restaurant_numbered_records() TO service_role;
REVOKE ALL ON FUNCTION public.guard_settle_role() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_settle_role() TO service_role;
REVOKE ALL ON FUNCTION public.guard_settled_bill_amendment() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_settled_bill_amendment() TO service_role;
REVOKE ALL ON FUNCTION public.guard_settled_bill_points_value() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_settled_bill_points_value() TO service_role;
REVOKE ALL ON FUNCTION public.guard_staff_bill_changes() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_staff_bill_changes() TO service_role;
REVOKE ALL ON FUNCTION public.guest_order_marketing(uuid,uuid,boolean,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_order_marketing(uuid,uuid,boolean,text) TO anon;
GRANT EXECUTE ON FUNCTION public.guest_order_marketing(uuid,uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.guest_order_marketing(uuid,uuid,boolean,text) TO service_role;
REVOKE ALL ON FUNCTION public.guest_order_pay_state_default() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_order_pay_state_default() TO service_role;
REVOKE ALL ON FUNCTION public.guest_order_status(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_order_status(uuid,uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_order_status(uuid,uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.guest_order_status(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.guest_order_status(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.guest_order_update(uuid,uuid,boolean,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_order_update(uuid,uuid,boolean,text) TO anon;
GRANT EXECUTE ON FUNCTION public.guest_order_update(uuid,uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.guest_order_update(uuid,uuid,boolean,text) TO service_role;
REVOKE ALL ON FUNCTION public.guest_reservation_status(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_reservation_status(uuid,uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.guest_reservation_status(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.guest_reservation_status(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.has_restaurant_role(uuid,uuid,public.restaurant_role[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_restaurant_role(uuid,uuid,public.restaurant_role[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_restaurant_role(uuid,uuid,public.restaurant_role[]) TO service_role;
REVOKE ALL ON FUNCTION public.is_account_member(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_account_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_account_member(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.is_account_owner(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_account_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_account_owner(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.is_member(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_member(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_member(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO service_role;
REVOKE ALL ON FUNCTION public.is_restaurant_admin(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_restaurant_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_restaurant_admin(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.is_restaurant_admin_of(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_restaurant_admin_of(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_restaurant_admin_of(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.is_restaurant_member(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_restaurant_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_restaurant_member(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.issue_gift_card(uuid,numeric,text,text,date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_gift_card(uuid,numeric,text,text,date) TO service_role;
REVOKE ALL ON FUNCTION public.issue_gift_card_paid(uuid,numeric,text,text,text,text,date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_gift_card_paid(uuid,numeric,text,text,text,text,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_gift_card_paid(uuid,numeric,text,text,text,text,date) TO service_role;
REVOKE ALL ON FUNCTION public.keep_price_for_current_customers() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.keep_price_for_current_customers() TO service_role;
REVOKE ALL ON FUNCTION public.link_bill_gift_card() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.link_bill_gift_card() TO service_role;
REVOKE ALL ON FUNCTION public.log_plan_catalogue_change() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_plan_catalogue_change() TO service_role;
REVOKE ALL ON FUNCTION public.log_qr_scan(text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_qr_scan(text,text) TO anon;
GRANT EXECUTE ON FUNCTION public.log_qr_scan(text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_qr_scan(text,text) TO service_role;
REVOKE ALL ON FUNCTION public.loyalty_balance(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.loyalty_balance(uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.loyalty_phone(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.loyalty_phone(text) TO service_role;
REVOKE ALL ON FUNCTION public.manage_guest_reservation(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manage_guest_reservation(uuid,text) TO anon;
GRANT EXECUTE ON FUNCTION public.manage_guest_reservation(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_guest_reservation(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.member_account_feature(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.member_account_feature(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.member_account_feature(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.outlet_purchases(uuid[],timestamp with time zone,timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.outlet_purchases(uuid[],timestamp with time zone,timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.outlet_purchases(uuid[],timestamp with time zone,timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.outlet_sales(uuid[],timestamp with time zone,timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.outlet_sales(uuid[],timestamp with time zone,timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.outlet_sales(uuid[],timestamp with time zone,timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.place_guest_order(text,text,text,text,text,text,jsonb,text,timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_guest_order(text,text,text,text,text,text,jsonb,text,timestamp with time zone) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_guest_order(text,text,text,text,text,text,jsonb,text,timestamp with time zone) TO anon;
GRANT EXECUTE ON FUNCTION public.place_guest_order(text,text,text,text,text,text,jsonb,text,timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_guest_order(text,text,text,text,text,text,jsonb,text,timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.place_guest_order_v2(text,text,text,text,text,text,jsonb,text,timestamp with time zone,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_guest_order_v2(text,text,text,text,text,text,jsonb,text,timestamp with time zone,text,text,text) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_guest_order_v2(text,text,text,text,text,text,jsonb,text,timestamp with time zone,text,text,text) TO anon;
GRANT EXECUTE ON FUNCTION public.place_guest_order_v2(text,text,text,text,text,text,jsonb,text,timestamp with time zone,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_guest_order_v2(text,text,text,text,text,text,jsonb,text,timestamp with time zone,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.plan_seats(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.plan_seats(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.platform_activity(uuid,bigint,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_activity(uuid,bigint,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_activity(uuid,bigint,integer) TO service_role;
REVOKE ALL ON FUNCTION public.platform_overview() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_overview() TO service_role;
REVOKE ALL ON FUNCTION public.platform_payments(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_payments(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_payments(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.platform_pending_gift_cards() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_pending_gift_cards() TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_pending_gift_cards() TO service_role;
REVOKE ALL ON FUNCTION public.platform_record_payment(uuid,numeric,integer,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_record_payment(uuid,numeric,integer,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_record_payment(uuid,numeric,integer,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.platform_restaurants() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_restaurants() TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_restaurants() TO service_role;
REVOKE ALL ON FUNCTION public.platform_save_plan(text,text,integer,integer,integer,integer,jsonb,boolean,boolean,text,boolean,integer,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_save_plan(text,text,integer,integer,integer,integer,jsonb,boolean,boolean,text,boolean,integer,integer,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_save_plan(text,text,integer,integer,integer,integer,jsonb,boolean,boolean,text,boolean,integer,integer,integer) TO service_role;
REVOKE ALL ON FUNCTION public.platform_set_account_price(uuid,integer,integer,integer,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_set_account_price(uuid,integer,integer,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_set_account_price(uuid,integer,integer,integer,text) TO service_role;
REVOKE ALL ON FUNCTION public.platform_set_terminal(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_set_terminal(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_set_terminal(uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.platform_staff(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_staff(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_staff(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.platform_update_account(uuid,text,text,timestamp with time zone,boolean,jsonb,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_update_account(uuid,text,text,timestamp with time zone,boolean,jsonb,jsonb,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_update_account(uuid,text,text,timestamp with time zone,boolean,jsonb,jsonb,text) TO service_role;
REVOKE ALL ON FUNCTION public.platform_update_restaurant(uuid,text,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_update_restaurant(uuid,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_update_restaurant(uuid,text,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.platform_whoami() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_whoami() TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_whoami() TO service_role;
REVOKE ALL ON FUNCTION public.preserve_historical_purchase_sync() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preserve_historical_purchase_sync() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.preserve_historical_purchase_sync() TO anon;
GRANT EXECUTE ON FUNCTION public.preserve_historical_purchase_sync() TO authenticated;
GRANT EXECUTE ON FUNCTION public.preserve_historical_purchase_sync() TO service_role;
REVOKE ALL ON FUNCTION public.protect_closed_bills() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.protect_closed_bills() TO service_role;
REVOKE ALL ON FUNCTION public.protect_kot_submission_identity() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.protect_kot_submission_identity() TO service_role;
REVOKE ALL ON FUNCTION public.protect_purchase_ledger() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.protect_purchase_ledger() TO service_role;
REVOKE ALL ON FUNCTION public.public_booking_availability(text,timestamp with time zone,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_booking_availability(text,timestamp with time zone,integer) TO anon;
GRANT EXECUTE ON FUNCTION public.public_booking_availability(text,timestamp with time zone,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.public_booking_availability(text,timestamp with time zone,integer) TO service_role;
REVOKE ALL ON FUNCTION public.public_storefront(text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_storefront(text,text) TO anon;
GRANT EXECUTE ON FUNCTION public.public_storefront(text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.public_storefront(text,text) TO service_role;
REVOKE ALL ON FUNCTION public.push_menu(uuid,uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.push_menu(uuid,uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.push_menu(uuid,uuid[]) TO service_role;
REVOKE ALL ON FUNCTION public.push_restaurant_records(uuid,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.push_restaurant_records(uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.push_restaurant_records(uuid,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.push_restaurant_records_from(uuid,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.push_restaurant_records_from(uuid,jsonb,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.push_restaurant_records_from(uuid,jsonb,text) TO service_role;
REVOKE ALL ON FUNCTION public.readable_restaurant_ids() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.readable_restaurant_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.readable_restaurant_ids() TO service_role;
REVOKE ALL ON FUNCTION public.redeem_gift_card(uuid,text,numeric,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.redeem_gift_card(uuid,text,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_gift_card(uuid,text,numeric,text) TO service_role;
REVOKE ALL ON FUNCTION public.reject_prelaunch_records() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reject_prelaunch_records() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.reject_prelaunch_records() TO anon;
GRANT EXECUTE ON FUNCTION public.reject_prelaunch_records() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_prelaunch_records() TO service_role;
REVOKE ALL ON FUNCTION public.remove_member(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_member(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_member(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.request_guest_booking(text,uuid,text,text,integer,timestamp with time zone,integer,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_guest_booking(text,uuid,text,text,integer,timestamp with time zone,integer,text) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_guest_booking(text,uuid,text,text,integer,timestamp with time zone,integer,text) TO anon;
GRANT EXECUTE ON FUNCTION public.request_guest_booking(text,uuid,text,text,integer,timestamp with time zone,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_guest_booking(text,uuid,text,text,integer,timestamp with time zone,integer,text) TO service_role;
REVOKE ALL ON FUNCTION public.request_guest_reservation(text,uuid,text,text,text,integer,timestamp with time zone,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_guest_reservation(text,uuid,text,text,text,integer,timestamp with time zone,integer) TO anon;
GRANT EXECUTE ON FUNCTION public.request_guest_reservation(text,uuid,text,text,text,integer,timestamp with time zone,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_guest_reservation(text,uuid,text,text,text,integer,timestamp with time zone,integer) TO service_role;
REVOKE ALL ON FUNCTION public.reset_counter_bill_numbers(uuid,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_counter_bill_numbers(uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_counter_bill_numbers(uuid,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.restaurant_entitlements(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restaurant_entitlements(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_entitlements(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.restaurant_marketing(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restaurant_marketing(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_marketing(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.restaurant_role_of(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restaurant_role_of(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_role_of(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.resync_bill_payments_after_amendment() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resync_bill_payments_after_amendment() TO service_role;
REVOKE ALL ON FUNCTION public.set_admin_code_key(uuid,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_admin_code_key(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_admin_code_key(uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.set_member_role(uuid,uuid,public.restaurant_role) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid,uuid,public.restaurant_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid,uuid,public.restaurant_role) TO service_role;
REVOKE ALL ON FUNCTION public.setup_void_approval_code() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.setup_void_approval_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.setup_void_approval_code() TO service_role;
REVOKE ALL ON FUNCTION public.slugify(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.slugify(text) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.slugify(text) TO anon;
GRANT EXECUTE ON FUNCTION public.slugify(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.slugify(text) TO service_role;
REVOKE ALL ON FUNCTION public.strip_settings_admin_code() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.strip_settings_admin_code() TO service_role;
REVOKE ALL ON FUNCTION public.terminal_is_blocked(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.terminal_is_blocked(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.terminal_is_blocked(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.touch_guest_order() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.touch_guest_order() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.touch_guest_order() TO anon;
GRANT EXECUTE ON FUNCTION public.touch_guest_order() TO authenticated;
GRANT EXECUTE ON FUNCTION public.touch_guest_order() TO service_role;
REVOKE ALL ON FUNCTION public.touch_record() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.touch_record() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.touch_record() TO anon;
GRANT EXECUTE ON FUNCTION public.touch_record() TO authenticated;
GRANT EXECUTE ON FUNCTION public.touch_record() TO service_role;
REVOKE ALL ON FUNCTION public.touch_restaurant_record() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.touch_restaurant_record() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.touch_restaurant_record() TO anon;
GRANT EXECUTE ON FUNCTION public.touch_restaurant_record() TO authenticated;
GRANT EXECUTE ON FUNCTION public.touch_restaurant_record() TO service_role;
REVOKE ALL ON FUNCTION public.touch_terminal(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.touch_terminal(uuid,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.touch_terminal(uuid,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.transfer_stock(uuid,uuid,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_stock(uuid,uuid,jsonb,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_stock(uuid,uuid,jsonb,text) TO service_role;
REVOKE ALL ON FUNCTION public.unique_slug(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unique_slug(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unique_slug(text) TO service_role;
REVOKE ALL ON FUNCTION public.update_account_billing(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_account_billing(uuid,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_account_billing(uuid,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.use_staff_approval(text,text,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.use_staff_approval(text,text,uuid,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.validate_bill_payment_row() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_bill_payment_row() TO service_role;
REVOKE ALL ON FUNCTION public.validate_settled_order_payload() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_settled_order_payload() TO service_role;
REVOKE ALL ON FUNCTION public.verify_admin_code(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_admin_code(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_admin_code(uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.verify_guest_order_payment(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_guest_order_payment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_guest_order_payment(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.verify_void_approval_code(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_void_approval_code(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_void_approval_code(uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.void_gift_card(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_gift_card(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.void_gift_card(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.write_record_audit() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.write_record_audit() TO service_role;

-- ===== live updates =====
ALTER PUBLICATION supabase_realtime ADD TABLE public.guest_orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.restaurant_records;

-- ===== one-time data copy helpers (removed by _migration_finish) =====
CREATE FUNCTION public._migration_import(_table text, _rows jsonb) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname = 'public' AND tablename = _table) THEN
    RAISE EXCEPTION 'Unknown table %', _table;
  END IF;
  -- Rows arrive exactly as they were saved: guards, audit and version triggers must not rewrite them.
  EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', _table);
  EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT DO NOTHING', _table, _table) USING _rows;
  GET DIAGNOSTICS n = ROW_COUNT;
  EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', _table);
  RETURN n;
END;
$function$;

CREATE FUNCTION public._migration_finish() RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  PERFORM setval('public.account_events_id_seq', GREATEST((SELECT COALESCE(max(id), 0) FROM public.account_events), 1));
  PERFORM setval('public.restaurant_audit_log_id_seq', GREATEST((SELECT COALESCE(max(id), 0) FROM public.restaurant_audit_log), 1));
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgname = 'on_auth_user_created_restaurant_records') THEN
    CREATE TRIGGER on_auth_user_created_restaurant_records AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_restaurant_user_records();
  END IF;
  DROP FUNCTION public._migration_import(text, jsonb);
  DROP FUNCTION public._migration_finish();
  RETURN 'done';
END;
$function$;

REVOKE ALL ON FUNCTION public._migration_import(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._migration_finish() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._migration_import(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public._migration_finish() TO service_role;
NOTIFY pgrst, 'reload schema';
