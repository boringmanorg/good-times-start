/*
 * "Switch at renewal" (owner, 11 Dec 2026): outlets already paying for another POS compare
 * options a few weeks before they renew. One page per competitor that ranks for "best restaurant
 * billing software in India", at /compare/<competitor>-alternative, plus the renewal checklist.
 *
 * The offer: an outlet whose current POS plan ends within 3 months and that takes XTSY POS
 * yearly gets 3 extra months free on top of the yearly plan's 2 free months, so 15 months of
 * service for the price of 10. Payments are recorded by hand in the console (15 months, the
 * yearly amount). Competitor facts come only from COMPETITORS (source and date read).
 */
import { YEARLY_MONTHS_CHARGED, yearlyPrice } from "./plans";
import type { CompetitorKey } from "./landing-pages";

export const SWITCH_OFFER = {
  /** The old plan must end within this many months. */
  endsWithinMonths: 3,
  /** Extra free months on top of the yearly plan. */
  extraMonths: 3,
  /** Months of service the switch gives. */
  monthsOfService: 12 + 3,
  /** Months paid for. */
  monthsPaid: YEARLY_MONTHS_CHARGED,
} as const;

/** Months free in total: the yearly plan's 2 plus the 3 switch months. */
export const SWITCH_FREE_MONTHS = SWITCH_OFFER.monthsOfService - SWITCH_OFFER.monthsPaid;

/** What one outlet pays for the 15 months: the yearly price. */
export const switchPrice = (monthly: number): number => yearlyPrice(monthly);

/** The same 15 months paid month by month, for the saving line. */
export const switchSaving = (monthly: number): number => monthly * SWITCH_OFFER.monthsOfService - switchPrice(monthly);

export const SWITCH_TERMS = [
  `Your current POS plan ends within ${SWITCH_OFFER.endsWithinMonths} months: show the XTSY team its invoice or renewal notice.`,
  `You take XTSY POS on a yearly plan (Basic or Pro). You pay the yearly price once and get ${SWITCH_OFFER.monthsOfService} months: ${SWITCH_OFFER.extraMonths} extra months free on top of the yearly plan's 2.`,
  "One switch offer per outlet, for outlets new to XTSY POS. Prices are before GST.",
  "Your outlet keeps the price it joined at for as long as it stays on that plan.",
];

export const SWITCH_WHATSAPP = (from: string) =>
  `Hi XTSY, I'd like to switch to XTSY POS from ${from} with the renewal offer (15 months for the price of 10). My current plan ends on: `;

export interface SwitchPage {
  path: string;
  competitor: CompetitorKey;
  /** As people search: "Petpooja". */
  from: string;
  h1: string;
  title: string;
  description: string;
  /** The page's own opening answer: the competitor's published facts against XTSY POS (no shared template text). */
  answer: string;
  /** What actually differs, product by product (audit 22 Dec 2026: the five pages were 60% the same text). */
  differences: string[];
  /** Plain words: who should stay with the competitor. */
  stayIf: string[];
  faq: { q: string; a: string }[];
}

export const SWITCH_PAGES: SwitchPage[] = [
  {
    path: "/compare/petpooja-alternative", competitor: "petpooja", from: "Petpooja",
    answer: "Petpooja does not publish rupee prices: its Core, Growth and Scale plans are quoted, and its pricing page lists the captain ordering app, kitchen display and QR ordering as add-ons. XTSY POS publishes one price per outlet, Basic ₹299 and Pro ₹699 a month, with waiter phones on Basic and your own QR ordering on Pro.",
    differences: [
      "Price: Petpooja quotes after a demo call; XTSY POS prices are published, the same for every outlet.",
      "Waiter ordering: Petpooja's captain app is an add-on; XTSY POS Basic includes 2 waiter phones and Pro unlimited.",
      "Food apps: Petpooja integrates Swiggy, Zomato and many marketplace apps; XTSY POS connects to none and gives Pro outlets their own QR ordering with no commission.",
    ],
    h1: "Petpooja alternative: switch to XTSY POS at renewal",
    title: "Petpooja alternative: switch at renewal | XTSY POS",
    description: "Thinking of renewing Petpooja? Compare published prices, move your menu from one sheet and get 15 months of XTSY POS for the price of 10.",
    stayIf: ["Most of your orders come through Swiggy and Zomato and you want them inside the POS.", "You run a large chain and want many marketplace integrations and a big partner network."],
    faq: [
      { q: "How much does Petpooja cost to renew?", a: "Petpooja does not publish rupee prices; its plans are quoted on a demo call. Ask for the renewal price in writing, with every add-on listed, before you decide." },
      { q: "Does XTSY POS connect to Swiggy and Zomato?", a: "No. XTSY POS is integration-free: Pro gives you your own QR ordering for dine-in, takeaway and delivery instead. If the food apps bring most of your orders, weigh that first." },
    ],
  },
  {
    path: "/compare/vyapar-alternative", competitor: "vyapar", from: "Vyapar",
    answer: "Vyapar is GST billing, accounting and inventory for many kinds of shop, with POS billing on its Platinum plan, not Gold. XTSY POS is made only for restaurants: tables and running bills, KOTs to each kitchen station and waiters ordering from their phones, from ₹299 a month per outlet.",
    differences: [
      "Restaurant service: XTSY POS has tables, running bills and KOTs to every station; Vyapar's pricing page lists none of these for restaurants.",
      "Waiters: XTSY POS Basic includes 2 waiter phones; Vyapar's pricing page does not mention waiter ordering.",
      "Purchases: on XTSY POS the counter enters supplier bills and the owner approves them, with Pay later and returns.",
    ],
    h1: "Vyapar alternative for restaurants: XTSY POS",
    title: "Vyapar alternative for restaurant billing | XTSY POS",
    description: "Vyapar is billing and accounting for every kind of shop. XTSY POS is built for restaurants: KOTs, tables, waiters on phones, owner-approved purchases.",
    stayIf: ["You run a shop as well as the kitchen and want one billing and accounting app for both.", "You mostly need GST invoices and accounts, not tables, KOTs and waiters."],
    faq: [
      { q: "What is the difference between Vyapar and XTSY POS?", a: "Vyapar is GST billing, accounting and inventory for many kinds of business, with POS billing on its Platinum plan. XTSY POS is made only for restaurants: tables and running bills, KOTs to each kitchen station, waiters ordering from their phones and purchases approved by the owner." },
      { q: "Can I keep Vyapar for accounts?", a: "Yes. Many outlets bill on XTSY POS and hand the sales and GSTR-1 exports to their accountant. XTSY POS Pro also has its own accounts: profit and loss, expenses and a day book." },
    ],
  },
  {
    path: "/compare/restroworks-alternative", competitor: "restroworks", from: "Restroworks (Posist)",
    answer: "Restroworks publishes no prices: its quote depends on the modules you switch on, how many locations you run and how much of your hardware it can reuse. XTSY POS publishes one price per outlet, Basic ₹299 and Pro ₹699 a month, and the XTSY team sets up independent restaurants and brands of up to 50 outlets.",
    differences: [
      "Price: a Restroworks quote follows an intro call; XTSY POS prices are published.",
      "Size: Restroworks is built for multi-unit and franchise chains; XTSY POS for single outlets and brands up to 50 outlets.",
      "Setup: Restroworks assigns a solution specialist; the XTSY team sets your outlet up with you remotely, anywhere in India, within the plan price.",
    ],
    h1: "Restroworks (Posist) alternative for independent restaurants",
    title: "Restroworks (Posist) alternative | XTSY POS",
    description: "Restroworks prices by modules, stores and hardware through a quote. XTSY POS publishes one price per outlet. Switch at renewal: 15 months for 10.",
    stayIf: ["You run dozens or hundreds of stores and need enterprise modules and integrations.", "You want a dedicated solution specialist building your setup."],
    faq: [
      { q: "How much does Restroworks cost?", a: "Restroworks does not publish prices: it quotes by the modules you choose, the number of stores and your hardware." },
      { q: "Is XTSY POS for chains?", a: "XTSY POS Pro covers up to 50 outlets under one brand, with sales together, menus pushed across outlets and stock transfers. Very large chains with enterprise needs may be better served by Restroworks." },
    ],
  },
  {
    path: "/compare/gofrugal-alternative", competitor: "gofrugal", from: "GoFrugal",
    answer: "On GoFrugal's yearly subscription the price covers the licence alone: online training and implementation are charged extra, and on-site visits add travel and stay. XTSY POS includes setup in the plan price, Basic ₹299 and Pro ₹699 a month per outlet.",
    differences: [
      "Setup and training: extra on GoFrugal's yearly plan; included with XTSY POS.",
      "Focus: GoFrugal serves retail, restaurants and distribution; XTSY POS is made only for restaurants and cafés.",
      "Price: GoFrugal's editions are quoted on request; XTSY POS prices are published.",
    ],
    h1: "GoFrugal alternative for restaurants: XTSY POS",
    title: "GoFrugal alternative for restaurant billing | XTSY POS",
    description: "GoFrugal quotes by edition, with training and setup extra on yearly plans. XTSY POS has one published price per outlet and sets you up. 15 months for 10.",
    stayIf: ["You run retail and food side by side and want one system for both.", "You want an on-premise licence you buy once."],
    faq: [
      { q: "What does GoFrugal cost?", a: "Its pricing page lists Starter, Standard, Professional and Enterprise editions with a request for quote. On the yearly subscription, it says the price is the licence alone and training and implementation are charged extra." },
      { q: "Is setup extra on XTSY POS?", a: "No. The XTSY team sets up your menu, tables, logins and devices with you; the plan price is all you pay." },
    ],
  },
  {
    path: "/compare/zoho-pos-alternative", competitor: "zoho", from: "Zoho POS",
    answer: "Zoho POS for Restaurants is free for outlets billing up to ₹12 lakh a year, then Essentials ₹499, Signature ₹1,099 or Elite ₹2,099 a location a month billed yearly; table service and waiter ordering devices start on Signature. XTSY POS Basic, at ₹299 a month, includes tables and 2 waiter phones.",
    differences: [
      "Tables and waiters: from Zoho's Signature plan (₹1,099); on XTSY POS Basic (₹299).",
      "Setup: Zoho POS is self-serve; the XTSY team sets your outlet up with you, remotely anywhere in India.",
      "Food apps: every Zoho plan integrates Swiggy and Zomato; XTSY POS does not, and gives Pro outlets their own QR ordering instead.",
    ],
    h1: "Zoho POS alternative for restaurants: XTSY POS",
    title: "Zoho POS alternative for restaurants | XTSY POS",
    description: "Outgrowing Zoho POS's free or Essentials plan? XTSY POS includes waiter phones on its entry plan and sets you up. Switch at renewal: 15 months for 10.",
    stayIf: ["Your outlet bills under ₹12 lakh a year with one counter: Zoho's free plan costs nothing.", "You run other Zoho apps and want them in one place, or need Swiggy and Zomato in the POS."],
    faq: [
      { q: "When is Zoho POS cheaper?", a: "Zoho POS for Restaurants is free for outlets billing up to ₹12 lakh a year with 1 register and 1 user. Its waiter devices start on the Signature plan." },
      { q: "What does XTSY POS include on its entry plan?", a: "Basic includes 2 counters, 2 waiter phones, KOTs, GST bills, purchases with owner approval, vendors, loyalty and table bookings." },
    ],
  },
];

export const switchFor = (path: string): SwitchPage => {
  const p = SWITCH_PAGES.find((x) => x.path === path);
  if (!p) throw new Error(`No switch page for ${path}`);
  return p;
};

/** Six years of GST records (CGST Act s.36), from CBIC's own flier. */
export const GST_RECORDS = { href: "https://cbic-gst.gov.in/hindi/pdf/e-version-gst-fliers/eflier-accts-records21062017.pdf", label: "CBIC GST flier: accounts and records (72 months)" };

/** The renewal checklist that links every switch page. */
export const RENEW_GUIDE_PATH = "/guides/before-you-renew-your-pos";
