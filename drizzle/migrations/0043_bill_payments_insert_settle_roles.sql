DROP POLICY IF EXISTS "Members record bill payments" ON public.bill_payments;
CREATE POLICY "Members record bill payments" ON public.bill_payments FOR INSERT TO authenticated
WITH CHECK (has_restaurant_role(restaurant_id, (select auth.uid()), ARRAY['owner','manager','cashier']::restaurant_role[]) AND recorded_by = (select auth.uid()));