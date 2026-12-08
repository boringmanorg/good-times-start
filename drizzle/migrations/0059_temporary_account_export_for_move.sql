CREATE FUNCTION public._migration_export_accounts() RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', u.id, 'email', u.email, 'password_hash', u.encrypted_password,
    'confirmed', u.email_confirmed_at IS NOT NULL,
    'user_metadata', u.raw_user_meta_data, 'app_metadata', u.raw_app_meta_data,
    'banned', u.banned_until IS NOT NULL AND u.banned_until > now(), 'phone', u.phone)), '[]'::jsonb)
  FROM auth.users u;
$function$;
REVOKE ALL ON FUNCTION public._migration_export_accounts() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._migration_export_accounts() TO service_role;