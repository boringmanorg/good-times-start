/*
 * The website's "POS model" menu (owner, 11 Dec 2026): Restaurant POS presented by outlet type,
 * each with the plan that suits it. Basic suits cafés and coffee shops, small restaurants, cake
 * shops and bakeries, and street food and stalls; Pro suits pubs and bars, hotels with a
 * restaurant, hostels with a café and brands with several outlets.
 *
 * Every page says only what the product does today (same rules as landing-pages.ts). Hotels and
 * hostels are offered the restaurant only: XTSY POS is not a front-desk or room system, and the
 * website names no hotel or hostel software (owner, 11 Dec 2026).
 */
import type { LandingPage } from "./landing-pages";

export type PlanFit = "basic" | "pro";

export interface OutletType {
  /** Menu label. */
  name: string;
  plan: PlanFit;
  /** Page this type opens. */
  path: string;
  /** One line under the name in the menu and on cards. */
  line: string;
}

export const OUTLET_TYPES: OutletType[] = [
  { name: "Cafés and coffee shops", plan: "basic", path: "/cafe-pos", line: "Quick counter, item options, coffee bar and kitchen tickets, loyalty." },
  { name: "Small restaurants", plan: "basic", path: "/pos/small-restaurant", line: "Tables, running bills, waiters on phones, KOTs to every station." },
  { name: "Cake shops and bakeries", plan: "basic", path: "/pos/bakery", line: "Fast takeaway billing on a phone or tablet, flavour and size options." },
  { name: "Street food and stalls", plan: "basic", path: "/pos/street-food", line: "Bill on your phone, UPI at the counter, bills on WhatsApp, no printer." },
  { name: "Pubs and bars", plan: "pro", path: "/pos/bar", line: "Food under GST and liquor under state VAT on one running tab." },
  { name: "Hotels with a restaurant", plan: "pro", path: "/pos/hotel-restaurant", line: "Room QR ordering and room bills for the in-house restaurant." },
  { name: "Hostels with a café", plan: "pro", path: "/pos/hostel-cafe", line: "Guests order from the room QR or at the counter; the café's own sales and stock." },
  { name: "Brands with several outlets", plan: "pro", path: "/pos/multi-outlet", line: "Sales together, one menu pushed to every outlet, stock moved between them." },
];

export const PLAN_FIT_NAME: Record<PlanFit, string> = { basic: "Basic", pro: "Pro" };

/** "Cafés and coffee shops, small restaurants, …" for a plan's "best for" line. */
export function bestFor(plan: string): string {
  const names = OUTLET_TYPES.filter((t) => t.plan === plan).map((t, i) => (i ? t.name.charAt(0).toLowerCase() + t.name.slice(1) : t.name));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
}

const OFFLINE = "Billing and KOTs carry on without internet and sync when the connection returns, with no gaps in the bill series.";
const SETUP = "The XTSY team sets up your menu, tables, logins and devices with you before your first service.";

/** One page per outlet type under /pos/ (the café keeps its existing /cafe-pos page). */
export const OUTLET_PAGES: (LandingPage & { plan: PlanFit })[] = [
  {
    path: "/pos/small-restaurant", plan: "basic",
    keywords: ["small restaurant billing software", "small restaurant pos", "restaurant billing software for small restaurant"],
    eyebrow: "POS for small restaurants",
    h1: "Small restaurant billing software and POS",
    title: "Small restaurant billing software and POS | XTSY POS",
    description: "Billing for a small restaurant: tables, running bills, waiters ordering on phones, KOTs to each station, GST bills and purchases. Basic plan. Works offline.",
    answer: "XTSY POS Basic runs a small restaurant from one counter: tables and running bills, waiters taking orders on their phones (2 devices included), KOTs to every kitchen station, GST bills with UPI, card and cash, and supplier purchases approved by the owner. It keeps billing when the internet drops.",
    sections: [
      { h2: "On the floor", body: [
        "Sections and tables with running bills, moved or merged when guests change tables.",
        "Waiters order at the table on Waiter Pro; the KOT reaches the right kitchen station at once.",
        "Split bills, part payments and round-off at the counter.",
      ] },
      { h2: "Behind the counter", body: [
        "Supplier bills entered at the counter and approved by the owner, with Pay later and returns.",
        "Guest book with loyalty points and table bookings.",
        "A 30-second admin code for discounts, cancellations and reprints.",
        OFFLINE,
      ] },
    ],
    faq: [
      { q: "Which plan suits a small restaurant?", a: "Basic: one outlet, 2 counters, 2 waiter phones and the owner's app, with billing, KOTs, GST, purchases, vendors, loyalty and table bookings. Move to Pro when you want your own QR ordering, recipe costing or accounts." },
      { q: "Do I need a computer at the counter?", a: "No. POS Billdesk runs on a Windows or Mac computer, an Android tablet or phone, or an iPad. A thermal printer is optional: without one, bills go to guests on WhatsApp." },
      { q: "Who sets it up?", a: SETUP },
    ],
  },
  {
    path: "/pos/bakery", plan: "basic",
    keywords: ["bakery billing software", "cake shop billing software", "bakery pos india"],
    eyebrow: "POS for cake shops and bakeries",
    h1: "Bakery and cake shop billing software",
    title: "Bakery and cake shop billing software in India | XTSY POS",
    description: "Billing for cake shops and bakeries: fast takeaway bills on a phone or tablet, flavour and size options, UPI, GST bills and supplier purchases. Works offline.",
    answer: "XTSY POS bills a cake shop or bakery at the speed of a takeaway counter: tap the item, pick the flavour and size, take UPI, cash or card, and hand over a GST bill or send it on WhatsApp. Supplier purchases for flour, cream and packaging are recorded with the owner's approval. Basic covers it; Pro adds takeaway pre-orders from your own QR menu and recipe costing.",
    sections: [
      { h2: "At the counter", body: [
        "Takeaway bills on a computer, tablet or phone, with item options for flavour, size and add-ons.",
        "UPI, cash and card on one bill; a printed bill or a WhatsApp bill picture with your brand.",
        "Regular customers found by name or mobile, with loyalty points.",
        OFFLINE,
      ] },
      { h2: "Stock and costs", body: [
        "Purchases from suppliers with the owner's approval, Pay later and returns.",
        "Recipe costing from your own purchase bills: cost and margin per cake (Pro).",
        "Takeaway pre-orders from your own QR menu with a pickup time (Pro).",
      ] },
    ],
    faq: [
      { q: "Can customers pre-order a cake?", a: "On Pro, customers order takeaway from your own QR menu and choose a pickup time; your staff confirm the order before it is made. Basic bills at the counter." },
      { q: "Does it need a printer?", a: "No. With no printer, each bill goes to the customer on WhatsApp as a picture with your brand. 58 mm and 80 mm thermal printers work too." },
      { q: "Which plan suits a bakery?", a: "Basic for counter billing, purchases and loyalty. Pro when you want QR pre-orders, recipe costing, gift cards or several outlets." },
    ],
  },
  {
    path: "/pos/street-food", plan: "basic",
    keywords: ["street food billing app", "food stall billing software", "billing app for food stall"],
    eyebrow: "POS for street food and stalls",
    h1: "Billing app for street food stalls and food trucks",
    title: "Billing app for street food stalls and food trucks | XTSY POS",
    description: "Bill a food stall on your phone: UPI at the counter, GST or simple bills, bills sent on WhatsApp with no printer, and the day's sales. Keeps working offline.",
    answer: "XTSY POS turns a phone into the billing counter of a food stall or food truck: tap the dishes, take UPI or cash, and send the bill to the customer on WhatsApp as a picture, with no printer needed. The day's sales are on the owner's phone, and billing carries on without internet.",
    sections: [
      { h2: "Made for a stall", body: [
        "POS Billdesk on an Android phone or tablet, or an iPhone.",
        "No printer needed: the bill goes to the customer on WhatsApp as a picture with your stall's name.",
        "GST bills if you are registered, simple bills if you are not.",
        OFFLINE,
      ] },
      { h2: "For the owner", body: [
        "Today's sales by cash and UPI, then by day and item.",
        "Purchases from your suppliers, with what you owe each one.",
        "Add a second phone for a helper when the queue grows (Basic includes 2 counters).",
      ] },
    ],
    faq: [
      { q: "Can I bill only on my phone?", a: "Yes. POS Billdesk runs on Android and iPhone. Without a printer, bills go to customers on WhatsApp." },
      { q: "I am not registered for GST. Can I still use it?", a: "Yes. Outlets not registered for GST get bills without tax." },
      { q: "Which plan suits a stall?", a: "Basic: one outlet, billing, UPI, sales reports and purchases." },
    ],
  },
  {
    path: "/pos/bar", plan: "pro",
    keywords: ["bar billing software", "bar pos india", "pub billing software"],
    eyebrow: "POS for pubs and bars",
    h1: "Bar and pub billing software with liquor VAT",
    title: "Bar and pub billing software with liquor VAT | XTSY POS",
    description: "Bar POS for India: food under GST and liquor under state VAT on one running tab, VAT totals for your return, KOTs to the bar and kitchen. Works offline.",
    answer: "XTSY POS bills a pub or bar the way Indian tax works: food under GST and liquor under your state's VAT on one running tab, printed as separate tax lines, with the VAT totals ready in reports for your return. KOTs go to the bar and the kitchen, and the Pro plan adds the audit log and accounts a busy bar needs.",
    sections: [
      { h2: "Liquor and food on one bill", body: [
        "Each drink carries its state VAT rate; food keeps 5% GST. The bill shows liquor value and VAT separately.",
        "GST reports and GSTR-1 leave liquor out; the VAT totals are reported on their own.",
        "Running tabs per table, split at the end, with UPI, card and cash.",
      ] },
      { h2: "Control behind the bar", body: [
        "KOTs to the bar and the kitchen stations, so drinks and food go to the right place.",
        "A 30-second admin code for discounts, cancellations and reprints, and an audit log of every change (Pro).",
        "Purchases, vendors and Pay later; profit and loss and a day book (Pro).",
        OFFLINE,
      ] },
    ],
    faq: [
      { q: "Can one bill carry GST and VAT?", a: "Yes. Food is billed under GST and liquor under state VAT on the same bill, with each tax shown separately and reported separately." },
      { q: "Which plan suits a bar?", a: "Pro: the audit log, accounts and unlimited counters and waiter phones suit a bar's pace. Basic can bill a small bar too." },
      { q: "Who sets the VAT rates?", a: "You set each drink's VAT rate in the menu, as your state charges it. Your CA can confirm the rate for your state." },
    ],
  },
  {
    path: "/pos/hotel-restaurant", plan: "pro",
    keywords: ["hotel restaurant pos", "hotel restaurant billing software", "room service billing software"],
    eyebrow: "POS for hotels with a restaurant",
    h1: "Restaurant POS for hotels with an in-house restaurant",
    title: "Restaurant POS for hotels with an in-house restaurant",
    description: "Run a hotel's restaurant on XTSY POS: room QR ordering, orders on the room's running bill, KOTs to the kitchen and GST bills. Pro plan. Works offline.",
    answer: "XTSY POS runs the restaurant inside a hotel. In-house guests order from a QR code in their room, the order reaches the kitchen as a KOT, and it goes on the room's running bill, settled at the restaurant counter before check-out. Walk-in diners, tables and the restaurant's purchases run on the same counter. It runs the restaurant only, alongside your own front-desk software.",
    sections: [
      { h2: "Room orders", body: [
        "A QR code in each room opens your menu; no app to install (Pro).",
        "The order goes on the room's running bill, settled at the counter before check-out.",
        "Rooms are set up next to the restaurant's tables, so staff see every open bill in one place.",
      ] },
      { h2: "The restaurant itself", body: [
        "Tables, KOTs to every station, GST bills, UPI, card and cash.",
        "Purchases with the owner's approval, recipe costing and accounts (Pro).",
        OFFLINE,
      ] },
    ],
    faq: [
      { q: "Does XTSY POS manage hotel rooms and check-ins?", a: "No. It runs the hotel's restaurant: room orders, room bills for food and the restaurant's own billing. Keep your front-desk software for rooms and check-ins." },
      { q: "How are room orders paid?", a: "They stay on the room's running bill in the restaurant and are settled at the counter before check-out, or whenever the front desk asks." },
      { q: "Which plan suits a hotel restaurant?", a: "Pro, which includes guest QR ordering for rooms and tables." },
    ],
  },
  {
    path: "/pos/hostel-cafe", plan: "pro",
    keywords: ["hostel cafe pos", "cafe billing software for hostel", "hostel restaurant billing"],
    eyebrow: "POS for hostels with a café",
    h1: "Café POS for hostels with an in-house café",
    title: "Café POS for hostels with an in-house café | XTSY POS",
    description: "Run a hostel's café on XTSY POS: guests order from the room QR or at the counter, room bills, KOTs and the café's own sales and stock. Pro plan. Works offline.",
    answer: "XTSY POS runs the café inside a hostel. Guests order from a QR code in their room or at the counter, the order reaches the kitchen as a KOT, and room orders go on the room's running bill, settled at the counter. The café keeps its own sales, purchases and stock. It runs the café only, alongside your own front-desk software.",
    sections: [
      { h2: "How guests order", body: [
        "From the room QR code, with no app to install, or at the café counter (Pro).",
        "Room orders go on the room's running bill and are settled at the counter.",
        "Walk-in guests order and pay at the counter as in any café.",
      ] },
      { h2: "The café's own numbers", body: [
        "Sales by day, item and payment mode, separate from the stay.",
        "Purchases with the owner's approval, Pay later and recipe costing (Pro).",
        OFFLINE,
      ] },
    ],
    faq: [
      { q: "Does XTSY POS manage beds and bookings?", a: "No. It runs the hostel's café or restaurant only. Keep your own software for beds, bookings and check-ins." },
      { q: "Which plan suits a hostel café?", a: "Pro, which includes guest QR ordering for rooms." },
    ],
  },
  {
    path: "/pos/multi-outlet", plan: "pro",
    keywords: ["multi outlet restaurant pos", "restaurant chain pos software", "franchise pos software"],
    eyebrow: "POS for brands with several outlets",
    h1: "Multi-outlet restaurant POS for growing brands",
    title: "Multi-outlet restaurant POS for brands and franchises",
    description: "Run several outlets on XTSY POS Pro: sales together, one menu pushed to every outlet, stock moved between outlets and sales less purchases per outlet.",
    answer: "XTSY POS Pro runs a restaurant brand across up to 50 outlets. Each outlet bills on its own counters, even offline, while the owner sees sales together, pushes one outlet's menu and prices to the others, moves stock between outlets and compares sales less purchases per outlet.",
    sections: [
      { h2: "Across the brand", body: [
        "Sales together over 7, 30 or 90 days, ranked by outlet with each outlet's share.",
        "Push one outlet's dishes and prices to the outlets you choose.",
        "Stock transfers that record both ends at once, valued at what the brand paid.",
        "Sales less approved purchases per outlet, as a trading margin.",
      ] },
      { h2: "At each outlet", body: [
        "Its own counters, waiters, KOTs, GST bills and staff logins.",
        "Owners and managers switch between outlets from the header.",
        OFFLINE,
      ] },
    ],
    faq: [
      { q: "How many outlets does Pro cover?", a: "Up to 50 outlets on one account, each priced per outlet per month, or yearly with 2 months free." },
      { q: "Can a new outlet copy an existing one?", a: "Yes. A new outlet can start with another outlet's menu, settings, purchase items and suppliers." },
    ],
  },
];
