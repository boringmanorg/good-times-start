-- Lovable security report 4 Dec 2026, items 7 and the safe part of the performance tidy-up.
-- 1. Legacy console functions admin_accounts / admin_save_plan / admin_update_account /
--    admin_record_payment: each already checks is_platform_admin(), and nothing calls them
--    any more (the console uses the platform_* functions). Access is switched off, not
--    dropped, so it can be granted back if ever needed.
-- 2. Indexes for the five foreign keys the linter listed as unindexed (all small tables).
-- Left on purpose: rewriting 32 policies to (SELECT auth.uid()) and merging duplicate
-- permissive policies — no measurable gain at one outlet's size, and policy rewrites are
-- where access mistakes happen. Revisit when outlets grow.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.admin_accounts() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_save_plan(text, text, integer, integer, integer, integer, jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_account(uuid, text, text, timestamptz, timestamptz, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_record_payment(uuid, numeric, integer, text) FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS restaurants_created_by_idx ON public.restaurants (created_by);
CREATE INDEX IF NOT EXISTS restaurant_invites_invited_by_idx ON public.restaurant_invites (invited_by);
CREATE INDEX IF NOT EXISTS accounts_plan_id_idx ON public.accounts (plan_id);
CREATE INDEX IF NOT EXISTS staff_logins_restaurant_id_idx ON public.staff_logins (restaurant_id);
CREATE INDEX IF NOT EXISTS restaurant_void_approvals_restaurant_id_idx ON public.restaurant_void_approvals (restaurant_id);
NOTIFY pgrst, 'reload schema';
COMMIT;
