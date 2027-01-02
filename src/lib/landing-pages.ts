/*
 * Keyword pages and headlines for search and answer engines (owner, 11 Dec 2026): each search
 * phrase people type gets its own page with its own H1, title and answer, instead of one page
 * that swaps its heading. Pure data plus small helpers; tested in landing-pages.test.ts.
 *
 * Rules:
 * - An H1 says what the page is, in the words people search with. "Best" is used only on the
 *   buyer's guide, which compares named products on published facts, never as a bare claim about
 *   XTSY POS (unprovable superlatives mislead buyers and are what Google and answer engines skip).
 * - Competitor facts carry their source and the day they were read. Re-check before changing.
 */

import { OUTLET_PAGES } from "./outlet-pages";

export interface LandingPage {
  path: string;
  /** The search phrases this page is written for. */
  keywords: string[];
  eyebrow: string;
  h1: string;
  title: string;
  description: string;
  /** The first answer on the page: what answer engines lift. Plain text. */
  answer: string;
  sections: { h2: string; body: string[] }[];
  faq: { q: string; a: string }[];
  /** Figures quoted on the page, each with where it comes from. */
  facts?: { text: string; source: { href: string; label: string } }[];
}

const FEATURES_ANSWER = "table and counter billing, kitchen order tickets (KOTs), GST invoices, UPI, card and cash payments, waiter ordering, supplier purchases and daily sales reports";

export const LANDING_PAGES: LandingPage[] = [
  {
    path: "/restaurant-billing-software",
    keywords: ["restaurant billing software", "restaurant billing software in india", "hotel billing software", "billing software for restaurant"],
    eyebrow: "Restaurant billing software",
    h1: "Restaurant billing software for India",
    title: "Restaurant billing software for India: GST, KOT, UPI | XTSY POS",
    description: "Restaurant billing software with GST invoices, KOTs, UPI and offline billing. Plans per outlet a month, yearly with 2 months free. Set up by the XTSY team.",
    answer: `XTSY POS is restaurant billing software made in India. It covers ${FEATURES_ANSWER}, and keeps billing when the internet drops. The XTSY team sets up each outlet.`,
    sections: [
      { h2: "What the billing covers", body: [
        "Dine-in, takeaway and delivery bills, with split bills, part payments and round-off at the counter.",
        "KOTs print at each kitchen station the moment an order is sent, so the kitchen and the bill always match.",
        "Your GSTIN on every invoice, 5% restaurant GST worked out on each bill, and a GSTR-1 export for your accountant.",
        "UPI QR, cash and card on one bill, and a cashier round-off that never changes the tax.",
      ] },
      { h2: "Built for Indian counters", body: [
        "Bills and KOTs keep running offline and sync when the connection returns, with no duplicate bill numbers.",
        "Works on Windows and Mac counters (including older Windows 7 PCs with Chrome 109), Android and iPhone.",
        "58 mm and 80 mm thermal printers over USB or Bluetooth.",
      ] },
      { h2: "What owners get", body: [
        "Sales live on the owner's phone, then by day, item and order type, with cancellations and discounts shown plainly.",
        "Staff roles and a 30-second admin code for discounts, item cancellations and reprints.",
        "Supplier purchases entered at the counter and approved by the owner.",
      ] },
      { h2: "Hotel billing software, if your hotel serves food", body: [
        "In much of India a place that serves meals is called a hotel. If that is you, this is your hotel billing software: tables, parcels, KOTs and GST bills.",
        "A hotel with rooms can use it for the restaurant, with room service orders and the food put on the room's bill.",
        "It does not book rooms or make the room-stay bill. For that, use the free hotel bill format on this website or your own front-desk software.",
      ] },
    ],
    faq: [
      { q: "Is this hotel billing software or restaurant billing software?", a: "Both, when your hotel serves food. XTSY POS bills dine-in, parcel and room service orders. It does not book rooms or bill the night's stay." },
      { q: "What is the best restaurant billing software in India?", a: "It depends on the outlet. A very small outlet that bills under ₹12 lakh a year can start on Zoho POS's free restaurant plan. Large chains often choose Petpooja for its integrations. XTSY POS suits independent restaurants and cafés that want billing, KOTs, waiter ordering, purchases and reports set up for them, at a fixed monthly price per outlet. Our buyer's guide compares them on published facts." },
      { q: "Does the billing software work without internet?", a: "Yes. Bills and KOTs keep running offline on the counter and sync when the connection returns, keeping the bill-number series in order." },
      { q: "Does it make GST bills?", a: "Yes. Every invoice carries your GSTIN, and the software works out 5% restaurant GST (2.5% CGST + 2.5% SGST) and exports GSTR-1 data for your accountant." },
    ],
  },
  {
    path: "/restaurant-billing-app",
    keywords: ["restaurant billing app", "best restaurant billing app", "restaurant billing app for android", "hotel billing app"],
    eyebrow: "Restaurant billing app",
    h1: "Restaurant billing app for phone, tablet and PC",
    title: "Restaurant billing app for Android, iPhone and PC | XTSY POS",
    description: "One restaurant billing app for the counter, waiters' phones and the owner: KOTs, GST bills, UPI, offline billing. On Android, iPhone, Windows and Mac.",
    answer: "XTSY POS is a restaurant billing app that installs on Android, iPhone, iPad, Windows and Mac. The counter bills on POS Billdesk, waiters take orders on Waiter Pro from their phones, and the owner sees sales live on POS Manager. All three stay in sync and keep working offline.",
    sections: [
      { h2: "Three apps, one software", body: [
        "POS Billdesk on the counter's computer, tablet or phone: tables, bills, KOTs, payments and printing.",
        "No printer? Each bill goes to the guest on WhatsApp as a picture with your brand.",
        "Waiter Pro on waiters' phones: take the order at the table and send the KOT straight to the kitchen.",
        "POS Manager on the owner's phone: today's sales, reports, purchases to approve and staff controls.",
      ] },
      { h2: "Installs like an app, updates by itself", body: [
        "Install from the browser on any device; no app store download or licence key.",
        "Every device updates to the latest version on its own, between services.",
        "Each new device waits for the owner's approval before it can bill.",
      ] },
    ],
    faq: [
      { q: "Which is the best restaurant billing app for Android?", a: "Look for an app that keeps billing offline, sends KOTs to the kitchen, prints to your thermal printer and lets waiters order from their phones. XTSY POS does all of these on Android, iPhone, Windows and Mac. Our buyer's guide compares it with Zoho POS and Petpooja." },
      { q: "Can waiters take orders on their own phones?", a: "Yes. Waiter Pro runs on Android and iPhone and is part of both plans: Basic includes 2 waiter devices, Pro has no limit." },
      { q: "Can I use it as a hotel billing app?", a: "Yes, for a hotel that serves food. Bill tables, parcels and room service from a phone, tablet or computer. It does not book rooms or bill the night's stay." },
      { q: "Does the app need internet?", a: "Billing and KOTs keep running offline and sync when the connection returns." },
    ],
  },
  {
    path: "/cafe-pos",
    keywords: ["cafe pos", "best cafe pos in india", "cafe billing software"],
    eyebrow: "Café POS",
    h1: "Café POS and billing software for India",
    title: "Café POS and billing software for India | XTSY POS",
    description: "Café POS for India: a quick counter, UPI at the till, KOTs to the coffee bar and kitchen, GST bills and the day's sales on your phone. Works offline.",
    answer: "XTSY POS is café billing software for India: a quick counter with a compact menu, UPI at the till, KOTs to the coffee bar and kitchen, GST bills, guest loyalty, and the day's sales on the owner's phone. It keeps billing when the internet drops.",
    sections: [
      { h2: "Made for a quick counter", body: [
        "Takeaway and dine-in from one screen, with item options for size, milk and add-ons.",
        "Separate KOTs for the coffee bar and the kitchen.",
        "Regular guests found by name or mobile, with loyalty points and their standing discount.",
      ] },
      { h2: "Grows with the café", body: [
        "Guest QR ordering, gift cards, feedback and recipe costing on Pro.",
        "Several cafés under one brand on Pro, with sales together and menus pushed from one outlet to the others.",
      ] },
    ],
    faq: [
      { q: "What is the best café POS in India?", a: "For a café, check speed at the counter, UPI, separate tickets for the bar and kitchen, loyalty and offline billing. XTSY POS covers each of these from its Basic plan. Zoho POS has a free plan for outlets billing under ₹12 lakh a year; Petpooja starts at ₹12,000 before tax. Our buyer's guide sets them side by side." },
      { q: "Does the café POS support loyalty points?", a: "Yes, on both plans: guests earn points on cash, UPI and card payments and can redeem them on later bills." },
    ],
  },
  {
    path: "/restaurant-management-software",
    keywords: ["restaurant management software", "restaurant management software in india", "restaurant management system"],
    eyebrow: "Restaurant management software",
    h1: "Restaurant management software, not just a POS",
    title: "Restaurant management software for India | XTSY POS",
    description: "Billing, KOTs, waiters, purchases, dish costing, accounts and your own QR ordering in one restaurant management software. Set up by the XTSY team.",
    answer: "XTSY POS Restaurant POS is restaurant management software, not just a billing counter. It runs billing, KOTs and GST invoices, waiters' orders, supplier purchases with owner approval, dish costing, accounts, guest loyalty and your own QR ordering for dine-in, takeaway and delivery, across one outlet or several.",
    sections: [
      { h2: "The counter and the floor", body: [
        "Billing, KOTs to every kitchen station, GST invoices, UPI, card and cash, offline billing.",
        "Waiters order from their phones; tables, sections and running bills at a glance.",
      ] },
      { h2: "The stores and the money", body: [
        "Supplier purchases entered at the counter and approved by the owner, with Pay later and supplier returns.",
        "Dish costing from your own purchase bills: food cost, margin and menu engineering (Pro).",
        "Accounts: profit and loss, expenses, vendor dues and a day book (Pro).",
      ] },
      { h2: "Your own brand, without the food apps", body: [
        "Your own QR menu for dine-in, takeaway and delivery, paid at your counter or to your own UPI, with no commission to XTSY (Pro).",
        "Guest book with loyalty points, standing discounts, gift cards, feedback and WhatsApp offers to guests who agreed.",
      ] },
      { h2: "The owner's control", body: [
        "Staff roles, approved devices and a 30-second admin code for discounts, cancellations and reprints.",
        "Audit log of every change and several outlets under one brand (Pro).",
        "When list prices change, outlets already subscribed keep the price they joined at.",
      ] },
    ],
    faq: [
      { q: "What is the difference between a POS and restaurant management software?", a: "A POS bills and prints. Restaurant management software also runs what happens around the bill: purchases and vendors, recipe costing, accounts, staff controls, guests and your own ordering. XTSY POS covers both in one system." },
      { q: "Do I need Swiggy or Zomato to sell online?", a: "No. Restaurant POS Pro gives you your own QR menu for takeaway and delivery orders, paid at your counter or to your own UPI, with no commission to XTSY on any order." },
      { q: "Does it suit several outlets?", a: "Yes. Pro covers several outlets under one brand, with sales together, menus pushed from one outlet to the others and stock moved between outlets." },
    ],
  },
  {
    path: "/integration-free-restaurant-pos",
    keywords: ["integration free restaurant pos", "restaurant pos without swiggy zomato", "restaurant software for own brand"],
    eyebrow: "Integration-free restaurant POS",
    h1: "Integration-free restaurant POS for own-brand outlets",
    title: "Integration-free restaurant POS without Swiggy or Zomato",
    description: "Restaurant management software for outlets that sell on their own name: billing, KOTs, your own QR ordering and guest book. No food-app integration needed.",
    answer: "XTSY POS is integration-free restaurant management software: it runs the whole outlet on its own, with no Swiggy or Zomato connection to set up or pay for. It is built for cafés, coffee shops, small restaurants, cake shops, street food stalls, pubs and bars, and hotels and hostels with an in-house restaurant that sell from their own counter and build their own name.",
    sections: [
      { h2: "Why integration-free", body: [
        "Most of India's food business is sold at the counter, not through an app: online delivery is about one rupee in nine of the food services market.",
        "Bars and pubs cannot send liquor through food apps in most states, and most street vendors are not on them at all.",
        "Without an integration there is nothing extra to set up, sync or pay for, and the POS never stops because a partner's system changed.",
      ] },
      { h2: "Your own channel instead", body: [
        "Your own QR menu for dine-in, takeaway and delivery, with a Google Maps pin for delivery (Pro).",
        "Guests pay at your counter or to your own UPI; XTSY takes no commission on any order.",
        "Every guest stays in your guest book: loyalty points, standing discounts, gift cards, feedback and WhatsApp offers to guests who agreed (Pro for gift cards, feedback and offers).",
      ] },
    ],
    faq: [
      { q: "What is integration-free restaurant software?", a: "Software that runs the whole outlet on its own, without connecting to Swiggy, Zomato or other food apps. XTSY POS covers billing, KOTs, GST, waiters, purchases, costing, accounts and the restaurant's own QR ordering in one system." },
      { q: "Can I still be on Swiggy or Zomato?", a: "Yes. You can keep the food apps for new guests and take those orders on the partner's tablet; XTSY POS runs everything else, and your own QR menu brings returning guests straight to you." },
      { q: "Which outlets is it for?", a: "Cafés, coffee shops, small restaurants, cake shops and bakeries, street food stalls, pubs and bars, hotels with a restaurant, hostels with a café, and brands with several outlets." },
    ],
    facts: [
      { text: "Online food delivery is about 11% of India's food services market (FY26), expected to reach 18% by FY31.", source: { href: "https://redseer.com/reports/state-of-indias-food-services-market/", label: "Redseer, State of India's Food Services Market 2026" } },
      { text: "Unorganised outlets (dhabas, stalls, roadside eateries) held about 58% of the industry's value in FY23.", source: { href: "https://www.multibagg.ai/market-pulse/articles/ipo/food-services-industry-organised-share-rhp-cmue79s4r0016dgqtlsyks6ow", label: "NRAI estimate, as cited in an IPO prospectus summary" } },
      { text: "Of about 53.8 lakh identified street vendors, roughly 9,400 street food vendors had been onboarded to Swiggy and Zomato under the government's programme.", source: { href: "https://www.newsonair.gov.in/55-lakh-identifies-street-vendors-and-1-lakh-loans-disbursed-by-private-sector-banks-under-pm-svanidhi-scheme-union-minister-hardeep-singh-puri", label: "Lok Sabha reply, Ministry of Housing and Urban Affairs (All India Radio)" } },
      { text: "Home delivery of liquor through apps has been allowed in only a few states, such as Odisha and West Bengal, so bars and pubs sell from their own premises.", source: { href: "https://www.oneindia.com/india/alcohol-home-delivery-in-these-states-now-your-favourite-liquor-at-your-doorstep-3879979.html", label: "Oneindia, 2024" } },
      { text: "Restaurants pay food apps commission plus platform fees and GST, reported at 18% to 26% of the order depending on scale.", source: { href: "https://yourstory.com/2025/07/zomato-swiggy-vs-restaurants-online-food-delivery-ondc-rapido", label: "YourStory, July 2025" } },
    ],
  },
];

/** Who Restaurant POS is for (owner, 11 Dec 2026): outlets that sell from their own counter and
 * build their own name. Each line says only what the product does today.
 */
export const SEGMENTS: [string, string][] = [
  ["Cafés and coffee shops", "A quick counter, item options for size, milk and add-ons, separate tickets for the coffee bar and kitchen, loyalty for regulars."],
  ["Small restaurants", "Tables and running bills, waiters ordering from their phones, KOTs to every station, purchases approved by the owner."],
  ["Cake shops and bakeries", "Fast takeaway billing on a phone or tablet, item options for flavour and size, and takeaway pre-orders from your own QR menu with a pickup time."],
  ["Street food and stalls", "Bill on your phone, UPI at the counter, no printer needed: the bill goes to the guest on WhatsApp. Billing carries on without internet."],
  ["Pubs and bars", "Food under GST and liquor under state VAT on one running tab, with the VAT total ready for your return; KOTs to the bar and kitchen."],
  ["Hotels with a restaurant", "In-house guests order from a QR code in the room and the bill goes on their room, settled before check-out."],
  ["Hostels with a café", "Guests order from the room QR or at the counter; the café runs as its own outlet with its own sales and stock."],
  ["Brands with several outlets", "Sales together, menus pushed from one outlet to the others, and stock moved between outlets (Pro)."],
];

/** Published facts about each competitor, with where and when they were read. */
export const COMPETITORS = {
  zoho: {
    name: "Zoho POS for Restaurants",
    checked: "22 December 2026",
    source: { href: "https://www.zoho.com/en-in/pos/restaurants/pricing.html", label: "Zoho POS for Restaurants pricing (India)" },
    price: "Free for outlets billing up to ₹12 lakh a year (1 register, 1 user); Essentials ₹499, Signature ₹1,099, Elite ₹2,099 a location a month billed yearly",
    tables: "Signature plan and up",
    waiters: "Signature (10 devices) and Elite (unlimited)",
    offline: "Yes, every plan",
    aggregators: "Swiggy and Zomato integration, every plan",
    recipes: "Signature plan and up",
    trial: "15-day free trial",
    setup: "Self-serve, with paid on-site setup available",
  },
  petpooja: {
    name: "Petpooja",
    checked: "26 December 2026",
    source: { href: "https://www.petpooja.com/poss/pricing", label: "Petpooja pricing page (India)" },
    price: "Base plan ₹12,000; with the captain app, QR ordering and kitchen display ₹20,000 (Growth) or ₹30,000 (Scale); before tax. The page does not say what period this covers",
    tables: "Yes",
    waiters: "Captain app, on the Growth and Scale plans",
    offline: "Yes (local and cloud versions)",
    aggregators: "Swiggy, Zomato and many marketplace apps, from the Base plan",
    recipes: "Inventory is on the Base plan; check recipe costing with them",
    trial: "Free demo; no free trial listed",
    setup: "Online installation and training included; on-site visits on higher plans",
  },
  vyapar: {
    name: "Vyapar",
    checked: "26 December 2026",
    source: { href: "https://vyapartable.com/pricing", label: "Vyapar Table plans and pricing" },
    price: "Vyapar Table, its restaurant product: Solo ₹2,499 (mobile only), Lite ₹5,399, Pro ₹8,799 a year. The Vyapar accounting app: Silver ₹4,399, Gold ₹4,799 a year on desktop and mobile",
    tables: "Table management listed for Vyapar Table",
    waiters: "Not stated on its pricing page; plans are sized by number of users",
    offline: "Not stated on its pricing page",
    aggregators: "Not stated on its pricing page",
    recipes: "Stock management listed; recipe costing not stated",
    trial: "Not stated on Vyapar Table's pricing page",
    setup: "Self-serve: download the app",
  },
  restroworks: {
    name: "Restroworks (Posist)",
    checked: "26 December 2026",
    source: { href: "https://www.restroworks.com/pricing", label: "Restroworks pricing page" },
    price: "Not published: priced by the modules you choose, number of stores and hardware, through a quote",
    tables: "Yes",
    waiters: "Not stated on its pricing page",
    offline: "Not stated on its pricing page",
    aggregators: "Listed integrations; check the quote",
    recipes: "Inventory and kitchen modules, chosen when quoting",
    trial: "Intro call; no free trial listed",
    setup: "Quoted by a solution specialist; migration support mentioned",
  },
  gofrugal: {
    name: "GoFrugal",
    checked: "26 December 2026",
    source: { href: "https://www.gofrugal.com/plans-pricing.html", label: "GoFrugal plans and pricing" },
    price: "Cloud: Basic ₹5,000, Elite ₹11,000 a store a year. On your own computer: Starter ₹8,999, Standard ₹14,999, Professional ₹24,999 a year. All including GST; Enterprise on quote",
    tables: "Yes",
    waiters: "Steward order-taking app listed",
    offline: "On-premise edition available",
    aggregators: "Listed integrations; check the quote",
    recipes: "Some features are add-ons or in higher editions",
    trial: "30-day free trial",
    setup: "On the yearly plan, training and implementation are charged on top of the licence",
  },
} as const;

export type CompetitorKey = keyof typeof COMPETITORS;

/** Headline variants for paid-search ads landing on the home page (`/?kw=…`). The canonical stays "/". */
export const HOME_HEADLINES = {
  default: "XTSY POS: restaurant billing, built for service.",
  "billing-software": "Restaurant billing software for India.",
  "billing-app": "The restaurant billing app for counter, waiters and owner.",
  "cafe-pos": "Café POS and billing, built for a busy counter.",
  "restaurant-pos": "Restaurant POS for India, built for service.",
  "management-software": "Restaurant management software, not just a POS.",
  "own-brand": "Skip the food apps. Start your own restaurant brand.",
  "integration-free": "Integration-free restaurant management software.",
} as const;

export type HeadlineKey = keyof typeof HOME_HEADLINES;

/** The home page H1 for a `kw` value; anything unknown gets the default, so a link can never put arbitrary words on the page. */
export function homeHeadline(kw: unknown): string {
  return typeof kw === "string" && kw !== "default" && Object.prototype.hasOwnProperty.call(HOME_HEADLINES, kw)
    ? HOME_HEADLINES[kw as HeadlineKey]
    : HOME_HEADLINES.default;
}

export function landingFor(path: string): LandingPage {
  const page = LANDING_PAGES.find((p) => p.path === path) ?? OUTLET_PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`No landing page for ${path}`);
  return page;
}

/** Search engines read titles up to about 65 characters and descriptions up to about 160. */
export function headProblems(p: { title: string; description: string }): string[] {
  const out: string[] = [];
  if (p.title.length > 65) out.push(`title ${p.title.length} chars`);
  if (p.description.length > 160) out.push(`description ${p.description.length} chars`);
  return out;
}
