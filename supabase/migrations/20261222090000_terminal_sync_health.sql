-- No bill may stay on one counter unnoticed (owner, 22 Dec 2026). After every sync a terminal tells
-- the cloud how many bills and kitchen tickets it still holds that the cloud hasn't accepted, and
-- since when; the admin's bell names the terminal while that number is above zero, even when the
-- terminal then goes offline (its last report stays).
ALTER TABLE public.terminals
  ADD COLUMN IF NOT EXISTS unsent_bills integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unsent_since timestamptz,
  ADD COLUMN IF NOT EXISTS sync_reported_at timestamptz;

CREATE OR REPLACE FUNCTION public.report_terminal_sync(_restaurant uuid, _device text, _unsent integer, _oldest timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT public.is_member(_restaurant, me) THEN RETURN; END IF;
  -- Only the login that checked this device in reports for it (touch_terminal records user_id).
  UPDATE public.terminals
     SET unsent_bills = greatest(0, least(coalesce(_unsent, 0), 100000)),
         unsent_since = CASE WHEN coalesce(_unsent, 0) > 0 THEN least(coalesce(_oldest, now()), now()) END,
         sync_reported_at = now()
   WHERE restaurant_id = _restaurant AND device_id = lower(_device) AND user_id = me;
END $$;
REVOKE ALL ON FUNCTION public.report_terminal_sync(uuid, text, integer, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_terminal_sync(uuid, text, integer, timestamptz) TO authenticated;
