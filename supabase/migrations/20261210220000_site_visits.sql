-- First-party website analytics (owner, 10 Dec 2026).
-- Counts only the public website (home, Restaurant POS, guides, tools, policies, TAB Bistro pages),
-- never the software, guest QR pages or the console: the server function that writes here checks
-- the page and the host first (site-analytics-logic.ts). No cookies, no IP stored: `visitor` is a
-- daily SHA-256 hash, so a person is one visitor per day and cannot be followed across days.
-- Only the server (service role) reads or writes; the console reads through a super-admin check.

CREATE TABLE IF NOT EXISTS public.site_visits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 200),
  event text NOT NULL DEFAULT 'pageview' CHECK (event IN ('pageview', 'choose_plan', 'whatsapp', 'tool_used')),
  visitor text NOT NULL CHECK (char_length(visitor) BETWEEN 8 AND 64),
  referrer_host text NOT NULL DEFAULT '' CHECK (char_length(referrer_host) <= 100),
  device text NOT NULL DEFAULT '' CHECK (char_length(device) <= 12),
  country text NOT NULL DEFAULT '' CHECK (char_length(country) <= 8),
  meta jsonb
);

CREATE INDEX IF NOT EXISTS site_visits_at_idx ON public.site_visits (at DESC);

ALTER TABLE public.site_visits ENABLE ROW LEVEL SECURITY;
-- No policies: nobody signed in or signed out can read or write rows directly.
REVOKE ALL ON public.site_visits FROM PUBLIC, anon, authenticated;

-- Keep 13 months, enough for year-on-year; older rows are removed by the console's read.
CREATE OR REPLACE FUNCTION public.prune_site_visits()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$ DELETE FROM public.site_visits WHERE at < now() - interval '13 months' $$;
REVOKE ALL ON FUNCTION public.prune_site_visits() FROM PUBLIC, anon, authenticated;
