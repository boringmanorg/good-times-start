-- Owner, 22 Dec 2026: an outlet's QR address (restaurants.slug) is printed on every QR card,
-- so only XTSY changes it: the super admin console (platform_update_restaurant) or the server.
-- Owners and managers keep editing ordering, branding, marketing, name and city.
create or replace function public.guard_restaurant_slug()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.slug is distinct from old.slug and auth.uid() is not null and not is_platform_admin() then
    raise exception 'Only the XTSY team can change the outlet''s QR address' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_restaurant_slug() from public, anon, authenticated;
drop trigger if exists guard_restaurant_slug on public.restaurants;
create trigger guard_restaurant_slug before update on public.restaurants
  for each row execute function public.guard_restaurant_slug();
