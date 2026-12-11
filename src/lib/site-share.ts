/*
 * Website spread levers (owner, 11 Dec 2026): share buttons on website pages, a referral offer
 * (refer an outlet, both get 1 month free; honoured by hand when the referred outlet's first
 * payment is recorded) and screen glimpses per outlet type. Pure; tested in site-share.test.ts.
 */
import { APP_ORIGIN } from "./site-config";
import { whatsappLink } from "./plans";

export const REFERRAL = {
  freeMonths: 1,
  terms: [
    "Your outlet must be on a paid Restaurant POS plan, and the outlet you refer must be new to XTSY POS.",
    "Both outlets get 1 month free once the referred outlet's first payment is recorded.",
    "The XTSY team adds the free month to each outlet's paid-until date. It has no cash value.",
  ],
} as const;

/** WhatsApp message a subscriber sends to XTSY to register a referral. */
export function referralMessage(): string {
  return "Hi XTSY, I'd like to refer an outlet to XTSY POS. My outlet: … · Outlet I'm referring (name, city, owner's mobile): …";
}
export const referralLink = (): string => whatsappLink(referralMessage());

export type ShareTarget = "whatsapp" | "linkedin" | "x" | "facebook";

/** Share links for a website page. Only our own pages are shared (a path starting with one "/"). */
export function shareLinks(path: string, text: string): Record<ShareTarget, string> {
  const url = `${APP_ORIGIN}${path.startsWith("/") && !path.startsWith("//") ? path : "/"}`;
  const u = encodeURIComponent(url);
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${u}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
  };
}

/** Recorded-demo stills (DEMOS ids) that show what each kind of page is about. */
const GLIMPSES: Record<string, string[]> = {
  "/cafe-pos": ["billing", "qr-order", "dashboard"],
  "/pos/small-restaurant": ["billing", "waiter", "qr-order"],
  "/pos/bakery": ["billing", "dashboard", "purchase"],
  "/pos/street-food": ["billing", "dashboard", "accounts"],
  "/pos/bar": ["billing", "waiter", "dashboard"],
  "/pos/hotel-restaurant": ["qr-order", "billing", "waiter"],
  "/pos/hostel-cafe": ["qr-order", "billing", "dashboard"],
  "/pos/multi-outlet": ["dashboard", "accounts", "purchase"],
};
const DEFAULT_GLIMPSES = ["billing", "waiter", "qr-order", "dashboard"];
export const glimpsesFor = (path: string): string[] => GLIMPSES[path] ?? DEFAULT_GLIMPSES;
