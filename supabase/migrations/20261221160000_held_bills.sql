-- Bills and kitchen tickets the cloud refused from a counter (a role rule) used to stay on that
-- counter only, invisible to the admin (owner, 21 Dec 2026: Table D2 ran 10 days on the Billdesk).
-- The counter now leaves a copy here; only admins can read it, and an admin's Accept uploads it
-- under the admin's own login, so every normal rule still applies to what lands in the books.
CREATE TABLE IF NOT EXISTS public.held_bills (
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('order', 'kot')),
  record_id text NOT NULL CHECK (length(record_id) BETWEEN 1 AND 200),
  payload jsonb NOT NULL,
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 500),
  sent_by uuid NOT NULL DEFAULT auth.uid(),
  sent_by_name text NOT NULL DEFAULT '' CHECK (length(sent_by_name) <= 120),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, kind, record_id),
  CHECK (octet_length(payload::text) <= 200000)
);
ALTER TABLE public.held_bills ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.held_bills TO authenticated;
GRANT ALL ON public.held_bills TO service_role;

-- A member leaves (and refreshes) copies of their own refused records.
CREATE POLICY held_bills_member_write ON public.held_bills FOR INSERT TO authenticated
  WITH CHECK (public.is_restaurant_member(restaurant_id) AND sent_by = auth.uid());
CREATE POLICY held_bills_member_update ON public.held_bills FOR UPDATE TO authenticated
  USING (sent_by = auth.uid() OR public.is_restaurant_admin_of(restaurant_id))
  WITH CHECK (public.is_restaurant_member(restaurant_id) AND sent_by = auth.uid());
-- Admins see everything held back; a counter sees only its own copies.
CREATE POLICY held_bills_read ON public.held_bills FOR SELECT TO authenticated
  USING (public.is_restaurant_admin_of(restaurant_id) OR sent_by = auth.uid());
-- Cleared by the admin on Accept, or by the counter once the cloud takes the record itself.
CREATE POLICY held_bills_clear ON public.held_bills FOR DELETE TO authenticated
  USING (public.is_restaurant_admin_of(restaurant_id) OR sent_by = auth.uid());
