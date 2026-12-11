-- The website is static (owner, 11 Dec 2026): it no longer records visits, so the table and its
-- clean-up function go. Saves database storage and writes on the free plan.
DROP FUNCTION IF EXISTS public.prune_site_visits();
DROP TABLE IF EXISTS public.site_visits;
