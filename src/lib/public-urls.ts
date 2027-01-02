/**
 * Restaurant POS screens live under /restaurant/ in the address bar (owner, 27 Nov 2026):
 * /restaurant/bill?table=…, /restaurant/tables, /restaurant/dashboard, /restaurant/menu,
 * /restaurant/purchase, /restaurant/guests, /restaurant/reports, /restaurant/accounts,
 * /restaurant/settings, /restaurant/waiter … Sign-in is /restaurantpos.
 *
 * The screens keep their internal routes (/tables, /stock …): the router rewrites the public
 * address to the internal one on the way in and back on the way out (router.tsx). Old addresses
 * (/tables, /dashboard …) still open the screen, so installed counter apps and bookmarks keep
 * working. Hostel POS has no app (website pilot only, 3 Dec 2026). Pure; tested.
 */
export type UrlModel = "restaurant";

/** Restaurant POS: public name → internal path. */
const RESTAURANT: Record<string, string> = {
  tables: "/tables", dashboard: "/dashboard", menu: "/menu", purchase: "/stock", guests: "/customers",
  reports: "/reports", accounts: "/accounts", brand: "/brand", kitchen: "/kitchen", marketing: "/marketing",
  settings: "/settings", waiter: "/waiter", setup: "/setup", manager: "/manager",
};
/** The hostel's own section (owner, 2 Jan 2027); "/restaurant/front-desk" still opens it. */
const HOSTEL_DESK = /^\/(?:hostel|restaurant)\/front-desk(\/.*)?$/;
const RESTAURANT_OUT = Object.fromEntries(Object.entries(RESTAURANT).map(([k, v]) => [v, k]));

/** Kept for callers; there is one app. */
export function setUrlModel(_model: UrlModel): void {}
export function urlModel(): UrlModel { return "restaurant"; }
export function urlModelOf(_product?: string | null): UrlModel { return "restaurant"; }

const isBill = (search: string) => /[?&](table|bill)=/.test(search);

/**
 * Public address → internal path, or null to leave it alone. "/restaurant/bill" is the bill screen
 * (internally "/" with ?table= or ?bill=); with neither it opens Tables.
 */
export function toInternal(pathname: string, search: string): { pathname: string; model: UrlModel } | null {
  const desk = HOSTEL_DESK.exec(pathname);
  if (desk) return { pathname: `/frontdesk${desk[1] ?? ""}`, model: "restaurant" };
  const m = /^\/restaurant(\/[^/]+)?(\/.*)?$/.exec(pathname);
  if (!m) return null;
  const name = (m[1] ?? "").slice(1);
  const rest = m[2] ?? "";
  if (!name) return null; // "/restaurant" alone is nothing (the model page is /restaurant-pos)
  if (name === "bill") return { pathname: isBill(search) ? "/" : "/tables", model: "restaurant" };
  const to = RESTAURANT[name];
  return to ? { pathname: `${to}${rest}`, model: "restaurant" } : null;
}

/** Internal path → public address, or null to leave it alone. */
export function toPublic(pathname: string, search: string, _model: UrlModel = "restaurant"): string | null {
  if (pathname === "/") return isBill(search) ? "/restaurant/bill" : null;
  const p = pathname.replace(/\/$/, "") || "/";
  if (p === "/frontdesk") return "/hostel/front-desk";
  return RESTAURANT_OUT[p] ? `/restaurant/${RESTAURANT_OUT[p]}` : null;
}

/** The internal path of any address, public or old ("/restaurant/waiter" → "/waiter"). */
export function internalPath(pathname: string, search = ""): string {
  return toInternal(pathname, search)?.pathname ?? pathname;
}
