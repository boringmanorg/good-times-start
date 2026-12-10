/**
 * XTSY POS plans: what each subscription includes. Pure data and rules, tested.
 *
 * Prices are per outlet per month. The cloud keeps the live catalogue (plans table) and each restaurant's subscription
 * (accounts). This file is the shared vocabulary, the public price list shown on the
 * website (which never reads the database), and the offline-safe feature checks.
 * No payments happen in the software: XTSY records plans and renewals by hand.
 */

export type PlanId = "basic" | "pro_lite" | "pro" | "enterprise";
export type Feature =
  | "billing" | "menu" | "gst_reports" | "manager_app"
  | "insights" | "purchases" | "vendors" | "loyalty" | "bookings" | "admin_approval"
  | "waiter_app" | "qr_ordering" | "online_ordering" | "marketing"
  | "recipes" | "gift_cards" | "feedback" | "kds" | "accounting"
  | "audit_log" | "multi_outlet";
export type SeatApp = "manager" | "pos" | "waiter";

/** Every feature switch, in the order plans list them. Prices are per outlet. */
export const FEATURES: Feature[] = [
  "billing", "menu", "gst_reports", "manager_app", "insights",
  "purchases", "vendors", "recipes", "loyalty", "bookings", "admin_approval",
  "waiter_app", "qr_ordering", "online_ordering", "marketing", "gift_cards", "feedback",
  "kds", "accounting", "audit_log", "multi_outlet",
];

export const FEATURE_NAMES: Record<Feature, string> = {
  billing: "Billing, KOTs and tables",
  menu: "Menu management",
  gst_reports: "GST bills and sales reports",
  manager_app: "POS Manager for the owner on phone, tablet or computer",
  insights: "Sales dashboard and analysis",
  purchases: "Purchases, Pay later and spend analysis",
  vendors: "Vendors and what you owe each",
  loyalty: "Guest loyalty programme",
  bookings: "Table reservations",
  admin_approval: "30-second admin code for sensitive actions",
  waiter_app: "Waiter Pro app",
  qr_ordering: "Guest QR ordering",
  online_ordering: "QR takeaway and delivery orders",
  marketing: "Branded QR menu, printable QR codes and WhatsApp campaigns",
  recipes: "Recipe management and food costing",
  gift_cards: "Gift cards",
  feedback: "Guest feedback after a QR order",
  kds: "Kitchen display screen",
  accounting: "Accounting and restaurant bookkeeping",
  audit_log: "Audit log of every change",
  multi_outlet: "Several outlets under one brand",  // the Brand screen: sales together, add an outlet, push the menu
};

/** Restaurant POS is the only product with an app: every feature belongs to it. */
export const RESTAURANT_FEATURES: Feature[] = FEATURES;
export const featuresFor = (): Feature[] => FEATURES;
export const featureName = (f: Feature): string => FEATURE_NAMES[f];

/** What a new plan starts with in the console. */
export const STARTER_FEATURES: Feature[] = ["billing", "menu", "gst_reports", "manager_app", "insights"];

/** Features listed on the website (internal switches like multi_outlet stay off the price cards). */
/**
 * Features listed on the website and on the in-app plan screen.
 *
 * Left out: kds is turned on per restaurant by XTSY
 * rather than sold with a plan. A plan must not advertise what it cannot do, so a feature stays
 * off this list until it ships.
 *
 * multi_outlet is listed: the Brand screen makes it real (sales across outlets, add an outlet,
 * push the menu), so it is the headline reason to take Enterprise / Brand.
 */
// online_ordering is listed (10 Dec 2026): Pro's QR takeaway and delivery really are switched by it,
// so leaving it off undersold Pro. Price cards show exactly what the plan switches on, no more, no less.
const NOT_ON_PRICE_CARDS: Feature[] = ["kds"];
export const PUBLIC_FEATURES: Feature[] = FEATURES.filter((f) => !NOT_ON_PRICE_CARDS.includes(f));

export const SEAT_NAMES: Record<SeatApp, string> = { manager: "Admin / Manager", pos: "Billdesk", waiter: "Waiter" };
export const SEAT_APPS: Record<SeatApp, string> = { manager: "POS Manager", pos: "POS Billdesk", waiter: "Waiter Pro" };

/** The seat apps, in display order, with their names. */
export const seatAppsFor = (_product?: string | null): [SeatApp, string][] =>
  (["pos", "waiter", "manager"] as SeatApp[]).map((a) => [a, SEAT_APPS[a]]);

export interface PublicPlan {
  id: PlanId;
  name: string;
  /** Rupees per month for one outlet; null = call for a quote. */
  price: number | null;
  tagline: string;
  seats: Record<SeatApp, number | null>;
  features: Feature[];
  highlight?: boolean;
  /** Hostel POS: rooms in the base price per property (null = no room limit) and ₹ a month per room above it. */
  includedRooms?: number | null;
  extraRoomPrice?: number | null;
  /** How many properties (or outlets) one subscription covers at this price. */
  maxProperties?: number;
}

/**
 * A stay plan's monthly price for a property with this many rooms: the base price covers
 * `includedRooms`, each room above it adds `extraRoomPrice`. Plans without a room limit are flat.
 */
export function stayPlanTotal(plan: Pick<PublicPlan, "price" | "includedRooms" | "extraRoomPrice">, rooms: number): number | null {
  if (plan.price === null) return null;
  const included = plan.includedRooms ?? null;
  if (included === null || !plan.extraRoomPrice) return plan.price;
  return plan.price + Math.max(0, Math.floor(rooms) - included) * plan.extraRoomPrice;
}

/**
 * What one client actually pays: its own price (an offer, or the earlier price kept when the plan
 * changed) with its own room terms, else the plan's list terms. Payments are recorded by hand.
 */
export function clientTerms(
  plan: { monthly_price: number; included_rooms?: number | null; extra_room_price?: number | null },
  own: { customPrice: number | null; includedRooms: number | null; extraRoomPrice: number | null } | null | undefined,
): { price: number; includedRooms: number | null; extraRoomPrice: number | null; own: boolean } {
  if (own && own.customPrice !== null) return { price: own.customPrice, includedRooms: own.includedRooms, extraRoomPrice: own.extraRoomPrice, own: true };
  return { price: plan.monthly_price, includedRooms: plan.included_rooms ?? null, extraRoomPrice: plan.extra_room_price ?? null, own: false };
}

/** "Up to 8 rooms · ₹300 a month per extra room", "Up to 5 properties", or "". */
export function roomPriceText(plan: Pick<PublicPlan, "includedRooms" | "extraRoomPrice" | "maxProperties">): string {
  if (plan.includedRooms != null) return `Up to ${plan.includedRooms} rooms${plan.extraRoomPrice ? ` · ₹${plan.extraRoomPrice.toLocaleString("en-IN")} a month per extra room` : ""}`;
  if ((plan.maxProperties ?? 1) > 1) return `Up to ${plan.maxProperties} properties`;
  return "";
}

/* Two plans for every outlet (owner, 3 Dec 2026): Basic ₹299 for one outlet, Pro ₹699 with everything
   (prices and recipe costing moved to Pro the same evening). */
const BASIC: Feature[] = ["billing", "menu", "gst_reports", "manager_app", "insights", "waiter_app", "purchases", "vendors", "loyalty", "bookings", "admin_approval"];
const PRO: Feature[] = [...BASIC, "recipes", "qr_ordering", "online_ordering", "marketing", "gift_cards", "feedback", "accounting", "audit_log", "multi_outlet"];

/**
 * Standby copy of the price list. The website and the in-app plan screen read the cloud
 * catalogue (see public-plans.ts); this is only what they fall back to when that read fails,
 * so keep it in step with the plans table but never treat it as the published price.
 */
export const PUBLIC_PLANS: PublicPlan[] = [
  { id: "basic", name: "Basic", price: 299, tagline: "Billing, KOTs, Waiter Pro, purchases, loyalty and reservations for one outlet",
    seats: { pos: 2, waiter: 2, manager: 1 }, features: BASIC },
  { id: "pro", name: "Pro", price: 699, tagline: "Every feature, unlimited counters and waiters, several outlets under one brand", highlight: true,
    seats: { pos: null, waiter: null, manager: 4 }, features: PRO },
];

/** Paying for a year at once: 12 months for the price of 10 (owner, 3 Dec 2026). */
export const YEARLY_MONTHS_CHARGED = 10;
export const yearlyPrice = (monthly: number): number => monthly * YEARLY_MONTHS_CHARGED;
/** What a renewal of `months` costs at a monthly price: a full year gets 2 months free. */
export const renewalAmount = (monthly: number, months: number): number => (months === 12 ? yearlyPrice(monthly) : monthly * months);
/** How a plan is paid: monthly at the list price, or yearly (12 months for the price of 10). */
export type Billing = "monthly" | "yearly";
/** What one outlet pays for one period: the monthly price, or the yearly price (only yearly has the 2 months free). */
export const periodPrice = (monthly: number, billing: Billing): number => (billing === "yearly" ? yearlyPrice(monthly) : monthly);
/** "a month" / "a year". */
export const periodWord = (billing: Billing): string => (billing === "yearly" ? "a year" : "a month");
/** What paying yearly saves against 12 monthly payments: 2 months. */
export const yearlySaving = (monthly: number): number => monthly * 12 - yearlyPrice(monthly);
/** The WhatsApp message a "Choose" button sends. */
export function choosePlanMessage(product: string, plan: string, billing: Billing, outlets = 1): string {
  return `Hi XTSY, I'd like ${product} on the ${plan} plan, paid ${billing === "yearly" ? "yearly (2 months free)" : "monthly"}, for ${outlets} ${outlets === 1 ? "outlet" : "outlets"}.`;
}
/** "or ₹1,990 a year (2 months free)". */
export const yearlyText = (monthly: number): string => `or ₹${yearlyPrice(monthly).toLocaleString("en-IN")} a year (2 months free)`;

/** "₹199 / month", or "Call for quote". */
export function priceText(price: number | null): string {
  return price === null ? "Call for quote" : `₹${price.toLocaleString("en-IN")} / month`;
}

/** "6 Billdesk users", "No Waiter users", "Unlimited Billdesk users". */
export function seatText(app: SeatApp, n: number | null): string {
  const who = SEAT_NAMES[app];
  if (n === null) return `Unlimited ${who} users`;
  if (n === 0) return `No ${who} users`;
  return `${n} ${who} user${n === 1 ? "" : "s"}`;
}

export interface SeatUse { limit: number | null; used: number }
export interface Entitlements {
  plan: string;
  planName: string;
  price: number;
  quote: boolean;
  status: "trialing" | "active" | "past_due" | "suspended" | "cancelled";
  paidUntil: string | null;
  trialEndsAt: string | null;
  live: boolean;
  complimentary: boolean;
  features: Partial<Record<Feature, boolean>>;
  seats: Record<SeatApp, SeatUse>;
  /** Devices waiting for a free seat. */
  waiting: number;
}

/**
 * Features that fail CLOSED: unknown means off. Everything else fails open, so a restaurant is never
 * locked out of billing because the plan couldn't be read. These two are different: the kitchen
 * screen is switched on per restaurant by XTSY and is not sold with a plan, and accounting belongs
 * to Enterprise / Brand alone — neither should appear by itself on a cloud that hasn't been updated.
 */
export const DEFAULT_OFF: Feature[] = ["kds", "accounting"];

/**
 * Whether a feature is on. Unknown (offline before the first check, or an older cloud) means on,
 * except for DEFAULT_OFF features: a restaurant is never locked out of service because the plan
 * couldn't be read, but a feature XTSY has to switch on never switches itself on.
 */
export function featureOn(ent: Entitlements | null | undefined, feature: Feature): boolean {
  const failsClosed = DEFAULT_OFF.includes(feature);
  if (!ent) return !failsClosed;
  const on = ent.features[feature];
  return on === undefined ? !failsClosed : on;
}

/** "3 of 10", or "3 (no limit)". */
export function seatUseText(s: SeatUse | undefined): string {
  if (!s) return "";
  return s.limit === null ? `${s.used} in use` : `${s.used} of ${s.limit}`;
}

/** Plan line for the restaurant admin. */
export function subscriptionText(ent: Entitlements, now = Date.now()): string {
  if (ent.complimentary) return `${ent.planName} · complimentary`;
  if (ent.status === "suspended") return `${ent.planName} · paused by XTSY`;
  if (ent.status === "cancelled") return `${ent.planName} · ended`;
  if (ent.paidUntil) {
    const until = Date.parse(ent.paidUntil);
    const date = new Date(until).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    return until < now ? `${ent.planName} · renewal due since ${date}` : `${ent.planName} · renews ${date}`;
  }
  return `${ent.planName} · active`;
}

/** XTSY's WhatsApp for enquiries and upgrades (same number the admin login uses for codes). */
export const XTSY_WHATSAPP = "918837317070";
export const whatsappLink = (text: string) => `https://wa.me/${XTSY_WHATSAPP}?text=${encodeURIComponent(text)}`;
