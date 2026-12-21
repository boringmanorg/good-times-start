import { PUBLIC_PLANS, type PublicPlan } from "./plans";

/** Words for the XTSY POS website, kept apart from the layout so structured data reuses them. */

export const SITE_TITLE = "XTSY POS: Restaurant billing and management software for India";
export const SITE_DESCRIPTION =
  "Restaurant POS by XTSY: billing, KOTs, GST, purchases, dish costing, accounts and your own QR ordering for restaurants and cafés. Keeps billing offline.";

/** The demo videos on the website: real XTSY POS screens, recorded with TAB Bistro's menu. */
export interface Demo { id: string; title: string; text: string; app: string; device: "computer" | "phone"; sample?: boolean }
export const DEMOS: Demo[] = [
  { id: "billing", title: "Bill a table", app: "POS Billdesk", device: "computer",
    text: "Open a table, find dishes by name, send the KOT to each kitchen station, take UPI and offer the bill on WhatsApp." },
  { id: "waiter", title: "Take the order at the table", app: "Waiter Pro", device: "phone",
    text: "The waiter adds dishes on an Android phone and sends them to the kitchen. The table turns busy on every device." },
  { id: "qr-order", title: "Guests order from a QR", app: "Guest's phone", device: "phone",
    text: "No app to install. The guest picks dishes and places the order; the restaurant confirms it before the guest pays by UPI." },
  { id: "purchase", title: "Record a supplier bill, pay it later", app: "POS Manager", device: "computer", sample: true,
    text: "Mark a supplier bill Pay later, then pay it off. What you owe each vendor updates as you go." },
  { id: "accounts", title: "See your profit", app: "POS Manager", device: "computer", sample: true,
    text: "Sales, purchases and expenses become a profit and loss, money in and out by mode, and a day book." },
  { id: "dashboard", title: "Today at a glance", app: "POS Manager", device: "computer", sample: true,
    text: "Sales by order type, the last 15 days and a forecast for how today will close." },
];

/** Where XTSY POS stands today. Only what is built goes under "live". */
export const STATUS: { live: string[]; testing: { name: string; note: string }[]; next: { name: string; note: string }[] } = {
  live: [
    "Restaurant POS: billing, KOTs, tables and rooms",
    "Cash, UPI, card and split payments",
    "Waiter Pro on Android phones and tablets",
    "Guest QR ordering, with UPI checked by staff",
    "Table bookings, loyalty, gift cards and feedback",
    "Purchases, vendors and Pay later",
    "Accounts: profit and loss, expenses, day book",
    "Sales dashboard and today's forecast",
    "Audit log and device control",
    "Several outlets under one brand",
    "Billing without internet",
    "Billing on a phone or tablet, with bills sent on WhatsApp when there's no printer",
    "Bar / Pub: liquor billed under state VAT, food under GST",
    "Eight outlet models: restaurant, café, cloud kitchen, bar, and hotel or hostel with a restaurant or café",
  ],
  // Restaurant POS only (owner, 10 Dec 2026): the other models appear once, in the coming-up
  // note above the footer (SiteChrome ComingUp), never here.
  testing: [
    { name: "Kitchen display screen", note: "Switched on by XTSY for restaurants that ask for it." },
  ],
  next: [],
};

/** Languages the XTSY team supports outlets in, on WhatsApp, phone and video (owner, 22 Dec 2026). One list for page, FAQ, llms.txt and schema. */
export const SUPPORT_LANGUAGES: { code: string; name: string }[] = [
  { code: "en", name: "English" }, { code: "hi", name: "Hindi" }, { code: "bn", name: "Bengali" }, { code: "mr", name: "Marathi" },
  { code: "te", name: "Telugu" }, { code: "ta", name: "Tamil" }, { code: "gu", name: "Gujarati" }, { code: "kn", name: "Kannada" }, { code: "ml", name: "Malayalam" },
];
/** "English, Hindi, … and Malayalam" */
export const SUPPORT_LANGUAGES_TEXT = `${SUPPORT_LANGUAGES.slice(0, -1).map((l) => l.name).join(", ")} and ${SUPPORT_LANGUAGES.at(-1)!.name}`;

/** Questions and answers; prices come from the live plan list so they never drift. */
export function faqFor(plans: PublicPlan[]): { q: string; a: string }[] {
  const priced = plans.filter((p) => p.price !== null).map((p) => `${p.name} ₹${p.price}`).join(", ");
  return [
    { q: "What is XTSY POS?", a: "XTSY POS (also called POS by XTSY) is restaurant management software, not just a POS: table and counter billing, kitchen order tickets, GST invoices, payments, waiter ordering, supplier purchases, dish costing, accounts, guest loyalty and your own QR ordering. Restaurant POS is live and in daily service." },
    { q: "Do I need Swiggy or Zomato?", a: "No. Restaurant POS Pro gives you your own QR menu for dine-in, takeaway and delivery orders, paid at your counter or to your own UPI, with no commission to XTSY on any order. Your guests stay in your own guest book for loyalty, offers and feedback." },
    { q: "Will my price go up?", a: "Not while you stay on your plan. When list prices change, outlets already subscribed keep the price they joined at." },
    { q: "How much does a subscription cost?", a: `Restaurant POS has two plans, priced per outlet per month: ${priced}. Pay for a year in advance and two months are free (12 months for the price of 10). Basic covers everyday billing and service; Pro includes every feature.` },
    { q: "How do I subscribe and pay?", a: "The XTSY team sets up each outlet and its logins and shares the payment details. There is no sign-up, enquiry form or online payment on this website. Plans renew monthly, or yearly with two months free, and you can move between Basic and Pro on request." },
    { q: "Can I change my plan later?", a: "Yes. Ask the XTSY team to move your outlet to the other plan. The change reaches every device at once and your records stay as they are; the new plan is charged at its current price." },
    { q: "Can XTSY POS set up a restaurant anywhere in India?", a: "Yes. The XTSY team sets up outlets in every state remotely: your menu comes in from one Excel sheet, and tables, logins and devices are set up with you over WhatsApp, phone or video before your first service. Support is on WhatsApp seven days a week." },
    { q: "Does it work without internet?", a: "Yes. Restaurant POS keeps billing and printing KOTs without internet, and syncs every device once the connection returns." },
    { q: "Who builds XTSY POS?", a: "XTSY Ventures Private Limited, a DPIIT-recognised startup from Coimbatore, Tamil Nadu. It runs every day at TAB Bistro by XTSY." },
    { q: "When can I get support?", a: "Every day of the week, Saturday and Sunday included, except national holidays. Reach the XTSY team on WhatsApp and a person answers." },
    { q: "Which languages is support in?", a: `${SUPPORT_LANGUAGES_TEXT}, on WhatsApp, phone or video. Setup and training can be done in the same languages.` },
  ];
}

export const PRICE_RANGE = {
  low: Math.min(...PUBLIC_PLANS.filter((p) => p.price !== null).map((p) => p.price as number)),
  high: Math.max(...PUBLIC_PLANS.filter((p) => p.price !== null).map((p) => p.price as number)),
};

export interface Enquiry {
  /** Which POS model (SITE_MODELS name); empty reads as Restaurant POS. */
  product?: string;
  name: string;
  business: string;
  city: string;
  phone: string;
  outlets: string;
  plan: string;
  message: string;
}

/** What's missing, in plain words; null when the enquiry can be sent. */
export function enquiryProblem(e: Enquiry): string | null {
  if (!e.name.trim()) return "Please add your name.";
  if (!e.business.trim()) return e.product && e.product !== "Restaurant POS" ? "Please add your business name." : "Please add your restaurant or brand name.";
  if (!e.city.trim()) return "Please add your city.";
  if (!/^[6-9]\d{9}$/.test(e.phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, ""))) return "Please add a 10-digit mobile number.";
  return null;
}

/** The WhatsApp message the enquiry becomes. */
export function enquiryMessage(e: Enquiry): string {
  const lines = [
    `Hi XTSY, I'd like ${e.product || "XTSY POS"} for my business.`,
    "",
    `Name: ${e.name.trim()}`,
    `${e.product && e.product !== "Restaurant POS" ? "Business" : "Restaurant / brand"}: ${e.business.trim()}`,
    `City: ${e.city.trim()}`,
    `Mobile: ${e.phone.replace(/\D/g, "").slice(-10)}`,
    e.outlets ? `Outlets: ${e.outlets}` : "",
    e.plan ? `Plan: ${e.plan}` : "",
    e.message.trim() ? `Requirement: ${e.message.trim()}` : "",
  ];
  return lines.filter((l, i) => l !== "" || i === 1).join("\n");
}
