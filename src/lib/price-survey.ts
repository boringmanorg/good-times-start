/*
 * "What does restaurant billing software cost in India?" (owner, 26 Dec 2026: citations).
 * Every figure was read on the company's own India pricing page; the India page can show prices
 * that a reader abroad (or a crawler) does not see, so re-read them in a browser in India.
 */
import { COMPETITORS } from "./landing-pages";
import { PUBLIC_PLANS, yearlyPrice } from "./plans";

export interface PriceRow { software: string; plan: string; year: number; tax: string; note: string }
const monthly = (n: number) => n * 12;
const ours = (id: string) => yearlyPrice(PUBLIC_PLANS.find((p) => p.id === id)?.price ?? 0);

export const PRICE_ROWS: PriceRow[] = [
  { software: "Vyapar Table", plan: "Solo", year: 2499, tax: "Not stated", note: "1 user, mobile only" },
  { software: "XTSY POS", plan: "Basic", year: ours("basic"), tax: "Before GST", note: "Counter and 2 waiter phones; setup included" },
  { software: "GoFrugal cloud", plan: "Basic", year: 5000, tax: "Includes GST", note: "Onboarding extra; each additional user ₹5,000" },
  { software: "Vyapar Table", plan: "Lite", year: 5399, tax: "Not stated", note: "Mobile and desktop" },
  { software: "Zoho POS for Restaurants", plan: "Essentials", year: monthly(499), tax: "Before GST", note: "Counter service; ₹499 a month billed yearly" },
  { software: "XTSY POS", plan: "Pro", year: ours("pro"), tax: "Before GST", note: "Unlimited counters and waiters, own QR ordering" },
  { software: "Vyapar Table", plan: "Pro", year: 8799, tax: "Not stated", note: "5 users" },
  { software: "GoFrugal cloud", plan: "Elite", year: 11000, tax: "Includes GST", note: "Onboarding extra" },
  { software: "Zoho POS for Restaurants", plan: "Signature", year: monthly(1099), tax: "Before GST", note: "Tables and 10 waiter devices" },
  { software: "Zoho POS for Restaurants", plan: "Elite", year: monthly(2099), tax: "Before GST", note: "Unlimited registers and waiter devices" },
];

export const PRICE_SOURCES = [
  COMPETITORS.zoho.source, COMPETITORS.petpooja.source, COMPETITORS.vyapar.source, COMPETITORS.gofrugal.source, COMPETITORS.restroworks.source,
  { href: "https://www.posbyxtsy.club/restaurant-pos", label: "XTSY POS plans" },
];
export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
