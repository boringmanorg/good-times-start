import { PUBLIC_PLANS, type PublicPlan } from "./plans";

/** Words for the XTSY POS website, kept apart from the layout so structured data reuses them. */

export const SITE_TITLE = "XTSY POS: Restaurant billing and management software for India";
export const SITE_DESCRIPTION =
  "Restaurant POS by XTSY: billing, KOTs, GST, purchases, dish costing, accounts and your own QR ordering for restaurants and cafés. Keeps billing offline.";

/**
 * The demo films: one for each kind of outlet, an overview and the owner's screens. Real XTSY POS screens
 * recorded on made-up outlets with made-up figures (scripts/demos, see AGENTS.md).
 */
export interface Demo { id: string; title: string; text: string; /** Under the title: the plan that suits it, or what the film covers. */ app: string; /** The outlet page it belongs to (outlet-pages.ts). */ path?: string }
export const DEMOS: Demo[] = [
  { id: "outlets", title: "All eight, side by side", app: "Overview",
    text: "One POS, eight kinds of outlet, and what each one uses it for." },
  { id: "cafe", title: "Cafés and coffee shops", app: "Suits Basic", path: "/cafe-pos",
    text: "The counter opens first. Pick size, milk and extras, bring back a regular by name, send the ticket to the coffee bar and take UPI." },
  { id: "restaurant", title: "Small restaurants", app: "Suits Basic", path: "/pos/small-restaurant",
    text: "The waiter orders on a phone, each kitchen station gets its own ticket, the counter sees the table fill up, and friends split the bill." },
  { id: "bakery", title: "Cake shops and bakeries", app: "Suits Basic", path: "/pos/bakery",
    text: "Weight, eggless and a name on the cake, billed on a tablet. Then what you owe suppliers and what sold best today." },
  { id: "stall", title: "Street food and stalls", app: "Suits Basic", path: "/pos/street-food",
    text: "Your phone is the counter: tap the dishes, show the UPI QR and send the bill on WhatsApp. No printer." },
  { id: "bar", title: "Pubs and bars", app: "Suits Pro", path: "/pos/bar",
    text: "Running tabs, drinks to the bar and food to the kitchen, bills split by item, and GST kept apart from liquor VAT." },
  { id: "hotel", title: "Hotels with a restaurant", app: "Suits Pro", path: "/pos/hotel-restaurant",
    text: "A guest scans the QR in Room 204 and orders. It rings at the counter, joins the room's bill and is paid at check-out." },
  { id: "hostel", title: "Hostels with a café", app: "Suits Pro", path: "/pos/hostel-cafe",
    text: "Walk-ins at the counter, orders from the bunk by QR, pay now or later, and the café's sales kept apart from room rent." },
  { id: "brand", title: "Brands with several outlets", app: "Suits Pro", path: "/pos/multi-outlet",
    text: "Every outlet's sales side by side, stock sent from one to another, and one menu copied to all of them." },
  { id: "owner", title: "The owner's view", app: "POS Manager",
    text: "Today's sales, what to push next, a bill cancelled after payment, what suppliers cost and what the month really made." },
];
/** The film of an outlet page, if it has one. */
export const demoForPath = (path: string): Demo | undefined => DEMOS.find((d) => d.path === path);

/** Languages the XTSY team supports outlets in, on WhatsApp, phone and video (owner, 22 Dec 2026). One list for page, FAQ, llms.txt and schema. */
export const SUPPORT_LANGUAGES: { code: string; name: string }[] = [{ code: "en", name: "English" }];
/** "English", or "English, Hindi and Tamil" if more are added. */
export const SUPPORT_LANGUAGES_TEXT = SUPPORT_LANGUAGES.length > 1
  ? `${SUPPORT_LANGUAGES.slice(0, -1).map((l) => l.name).join(", ")} and ${SUPPORT_LANGUAGES.at(-1)!.name}`
  : SUPPORT_LANGUAGES[0]!.name;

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
    { q: "Who builds XTSY POS?", a: "XTSY Ventures Private Limited, an Indian company. Write to admin@xtsy.one." },
    { q: "When can I get support?", a: "Every day of the week, Saturday and Sunday included, except national holidays. Reach the XTSY team on WhatsApp and a person answers." },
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
