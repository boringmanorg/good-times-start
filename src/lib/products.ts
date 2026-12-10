/**
 * XTSY POS models, as the website shows them. Only Restaurant POS has an app and is managed in
 * the console; Hostel POS is a website-only pilot and the others are coming soon (owner,
 * 3 Dec 2026). Pure, tested in products.test.ts.
 *
 * Console address (hash): #overview, #outlets → #outlets/<restaurant> → #outlets/<restaurant>/<section>,
 * #plans, #activity, #system. Old #products/… and #restaurants links open Outlets.
 */
export type ProductId = "restaurant_pos" | "hotel_pos" | "resort_pos" | "hostel_pos" | "tourism_pos";

/** "pilot": open for onboarding by XTSY while the first property tries it; not sold on the website yet. */
export interface Product { id: ProductId; name: string; status: "live" | "pilot" | "soon"; blurb: string; models: string }

export const PRODUCTS: Product[] = [
  { id: "restaurant_pos", name: "Restaurant POS", status: "live", blurb: "Billing, KOTs, tables, QR ordering, purchases and the POS Manager, Billdesk and Waiter Pro apps.", models: "Restaurants, fine dine, cafés, cloud kitchens" },
  { id: "hotel_pos", name: "Hotel POS", status: "soon", blurb: "Front desk, rate plans, room service and the restaurant on one folio, with the channel manager.", models: "Hotels, boutique stays, hotel groups" },
  { id: "resort_pos", name: "Resort POS", status: "soon", blurb: "Stays, activities and packages across several outlets on one property.", models: "Resorts, glamping" },
  { id: "hostel_pos", name: "Hostel POS", status: "pilot", blurb: "PMS, channel manager and booking engine in one, being piloted. Not open for sign-up yet.", models: "Hostels, backpacker stays, homestays" },
  { id: "tourism_pos", name: "Tourism POS", status: "soon", blurb: "Tours, rentals and transfers with bookings, drivers and payments.", models: "Tour operators, rentals" },
];

export const isProductId = (v: unknown): v is ProductId => PRODUCTS.some((p) => p.id === v);

/**
 * Each POS model has its own plans in the one catalogue, told apart by the plan id's prefix:
 * hostel_* (and the pilot stay_pilot), hotel_*, resort_*, tourism_*. Everything else is a
 * Restaurant POS plan (basic, pro_lite, pro, enterprise and the internal rows).
 */
export const PLAN_PREFIX: Record<ProductId, string> = { restaurant_pos: "", hostel_pos: "hostel_", hotel_pos: "hotel_", resort_pos: "resort_", tourism_pos: "tourism_" };
export function planProduct(planId: string): ProductId {
  if (planId === "stay_pilot" || planId.startsWith("hostel_")) return "hostel_pos";
  if (planId.startsWith("hotel_")) return "hotel_pos";
  if (planId.startsWith("resort_")) return "resort_pos";
  if (planId.startsWith("tourism_")) return "tourism_pos";
  return "restaurant_pos";
}
/** A new plan's id for a model: its prefix plus the name, lower case, 2–24 characters. */
export function newPlanId(product: ProductId, name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `${PLAN_PREFIX[product]}${slug}`.slice(0, 24).replace(/_+$/, "");
}
export const productById = (id: ProductId): Product => PRODUCTS.find((p) => p.id === id) ?? PRODUCTS[0]!;

/** The product an outlet runs on: its own setting, else Restaurant POS. */
export function productOf(stored: string | null | undefined): ProductId {
  return isProductId(stored) ? stored : "restaurant_pos";
}

export type Section = "overview" | "subscription" | "users" | "devices" | "activity";
export const SECTIONS: { v: Section; l: string }[] = [
  { v: "overview", l: "Overview" },
  { v: "subscription", l: "Plan & billing" },
  { v: "users", l: "Users" },
  { v: "devices", l: "Devices" },
  { v: "activity", l: "Activity" },
];
const isSection = (v: unknown): v is Section => SECTIONS.some((s) => s.v === v);

export type ConsoleTab = "overview" | "outlets" | "plans" | "website" | "activity" | "system";
const TABS: ConsoleTab[] = ["overview", "outlets", "plans", "website", "activity", "system"];

export interface ConsoleRoute { tab: ConsoleTab; restaurant?: string; section?: Section }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseConsoleHash(hash: string): ConsoleRoute {
  let parts = hash.replace(/^#/, "").split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  // Old links: #restaurants, #products/<product>/<restaurant>/<section>, #infra.
  if (parts[0] === "restaurants") parts = ["outlets"];
  if (parts[0] === "products") parts = ["outlets", ...parts.slice(2)];
  if (parts[0] === "infra") parts = ["system"];
  const [first, restaurant, section] = parts;
  if (!TABS.includes(first as ConsoleTab)) return { tab: "overview" };
  if (first !== "outlets" || !restaurant || !UUID.test(restaurant)) return { tab: first as ConsoleTab };
  return { tab: "outlets", restaurant: restaurant.toLowerCase(), section: isSection(section) ? section : "overview" };
}

export function consoleHash(r: ConsoleRoute): string {
  if (r.tab !== "outlets" || !r.restaurant) return `#${r.tab}`;
  return `#outlets/${r.restaurant}${r.section && r.section !== "overview" ? `/${r.section}` : ""}`;
}

/** Console list search: name, slug, city, or plan name. */
export function restaurantMatches(r: { name: string; slug: string | null; city: string; planName?: string }, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [r.name, r.slug ?? "", r.city, r.planName ?? ""].some((v) => v.toLowerCase().includes(q));
}

export type ListFilter = "all" | "live" | "stopped" | "trial" | "due";
export function filterMatches(r: { live: boolean; status: string | null }, f: ListFilter): boolean {
  if (f === "all") return true;
  if (f === "live") return r.live;
  if (f === "stopped") return !r.live;
  if (f === "trial") return r.status === "trialing";
  return r.status === "past_due";
}
