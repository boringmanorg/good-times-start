-- Owner, 23 Dec 2026: every login of a restaurant sees all of that restaurant's bills. Before, a
-- staff login lost another login's closed bill after 2 hours and its own after 36.
-- Still limited to the caller's own restaurants (readable_restaurant_ids: member, live plan).
-- Unchanged: the owner's accounts and day close stay admin only; stock entries stay 3 days.
alter policy "members read records while live; owners after expiry" on public.restaurant_records
using (
  restaurant_id in (select public.readable_restaurant_ids())
  and (
    restaurant_id in (select public.admin_restaurant_ids())
    or kind <> all (array['ledger', 'day_close', 'stock_entry'])
    or (kind = 'stock_entry' and updated_at > now() - interval '3 days')
  )
);
