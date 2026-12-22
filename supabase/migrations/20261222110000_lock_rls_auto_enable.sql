-- Compliance check, 22 Dec 2026: the security scanner listed rls_auto_enable() as callable by
-- anyone. It is the event-trigger function that switches row-level security on for every new table
-- (event trigger ensure_rls); event triggers run as the function's owner, so nobody needs EXECUTE.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
