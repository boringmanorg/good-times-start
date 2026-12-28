/**
 * The XTSY POS models the website presents: Restaurant POS only since 11 Dec 2026 (owner: the
 * hostel, hotel, resort and tourism models are removed, coming-soon notes included). Pure data
 * plus small helpers; tested in site-models.test.ts. Nothing is called live before it ships.
 */
import { PLAN_PREFIX, planProduct, type ProductId } from "./products";
import type { PlanCatalogueRow } from "./public-plans";

export type ModelStatus = "live" | "pilot" | "soon";
/** Restaurant POS is the only model on the website (owner, 11 Dec 2026: no other model, not even "coming soon"). */
export type ModelPath = "/restaurant-pos";

export interface ModelFeature { title: string; text: string; state?: string }
export interface SiteModel {
  id: ProductId;
  path: ModelPath;
  name: string;
  short: string;
  status: ModelStatus;
  for: string;
  /** Page headline and the line under it. */
  headline: string;
  intro: string;
  /** One line for the model's card on the home page. */
  line: string;
  /** Short words for the page's ticker. */
  ticker: string[];
  features: ModelFeature[];
  faq: { q: string; a: string }[];
  /** What the main button says. */
  cta: string;
  seo: { title: string; description: string };
}

export const STATUS_LABEL: Record<ModelStatus, string> = { live: "Live", pilot: "Pilot", soon: "Coming soon" };

export const SITE_MODELS: SiteModel[] = [
  {
    id: "restaurant_pos", path: "/restaurant-pos", name: "Restaurant POS", short: "Restaurant", status: "live",
    for: "In-house restaurants, small cafés, cloud kitchens and street food stalls",
    headline: "Restaurant POS: bill the table, send the KOT, see every rupee.",
    intro: "Simple software for your own restaurant: bill at the counter, send KOTs, buy from suppliers and see every rupee. No delivery-app plumbing, nothing to learn twice. The counter keeps billing when the internet drops.",
    line: "Counter, waiters, QR orders and the owner's books, in step live.",
    ticker: ["KOTs to every station", "UPI, card and split bills", "GST-ready", "Waiter Pro app", "Guest QR ordering", "Purchases and Pay later", "Profit and loss", "Works offline"],
    features: [
      { title: "POS Billdesk", text: "Tables, running bills, KOTs to each kitchen station, split and part payments, round-off and reprints, on a computer, tablet or phone at the counter." },
      { title: "Waiter Pro", text: "Waiters take the order at the table on an Android phone; the KOT reaches the kitchen and the table turns busy on every device." },
      { title: "Guest QR ordering", text: "Guests order from their phone with no app to install. Dine-in, takeaway and delivery, confirmed by your staff." },
      { title: "Purchases and vendors", text: "Supplier bills with approval, returns, Pay later and what you owe each vendor, with spend by item and vendor." },
      { title: "Accounts", text: "Profit and loss, expenses, money in and out by mode and a day book, exported to Excel for your accountant." },
      { title: "Several outlets", text: "Sales together across outlets, push one menu to all, move stock between them." },
    ],
    faq: [
      { q: "Does it work when the internet goes down?", a: "Yes. Bills are saved on the counter first, so billing carries on when the internet doesn't. Everything syncs to every device when the connection comes back." },
      { q: "Which devices does it run on?", a: "POS Billdesk and POS Manager run on a Windows or Mac computer, an Android phone or tablet, or an iPhone or iPad; Waiter Pro runs on phones and tablets. Thermal printers (58 mm and 80 mm, USB or Bluetooth) print bills and KOTs, and with no printer each bill goes to the guest on WhatsApp as a picture." },
      { q: "Does it handle GST billing?", a: "Yes. Bills carry your GSTIN, CGST and SGST are worked out per dish, and the sales summary and GSTR-1 report export for your accountant. Restaurants not registered for GST get bills without tax." },
      { q: "Is it simple enough for a small café or a street stall?", a: "Yes. Basic is one counter: menu, bills, UPI and the day's sales. Add purchases, a waiter phone or QR ordering only when you need them. It is made for running your own place, not for delivery-app integrations." },
    ],
    cta: "Start Restaurant POS",
    seo: { title: "Restaurant POS by XTSY: simple billing for restaurants and cafés", description: "Simple in-house billing for restaurants, small cafés, cloud kitchens and street food stalls: KOTs, UPI and GST bills, purchases and reports. Works offline." },
  },
];

export const modelById = (id: ProductId): SiteModel => SITE_MODELS.find((m) => m.id === id) ?? SITE_MODELS[0]!;
export const modelByPath = (path: string): SiteModel | undefined => SITE_MODELS.find((m) => m.path === path);
export const MODEL_PATHS: ModelPath[] = SITE_MODELS.map((m) => m.path);

/**
 * The model's own public plans from the catalogue: active rows with its prefix, in catalogue
 * order. Restaurant POS is handled by publicPlansFrom (its fixed ladder); the internal pilot
 * row (stay_pilot) is never shown.
 */
export function modelPlanRows(rows: PlanCatalogueRow[], id: ProductId): PlanCatalogueRow[] {
  if (id === "restaurant_pos") return [];
  return rows
    .filter((r) => r.active !== false && r.id !== "stay_pilot" && r.id.startsWith(PLAN_PREFIX[id]) && planProduct(r.id) === id)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || (a.monthly_price ?? 0) - (b.monthly_price ?? 0));
}

/** What the enquiry says the person wants. */
export const ENQUIRY_PRODUCTS = SITE_MODELS.map((m) => m.name);
