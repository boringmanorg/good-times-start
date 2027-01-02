import { createFileRoute } from "@tanstack/react-router";
import { PUBLIC_PLANS, yearlyPrice } from "@/lib/plans";
import { SUPPORT_LANGUAGES_TEXT, faqFor } from "@/lib/site-content";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
/** Exact facts answer engines quote, from the same data as the price cards (so they never drift). */
const keyFacts = () => {
  const priced = PUBLIC_PLANS.filter((p) => p.price !== null);
  return [
    "## Key facts (checked against the live site)",
    "- Product: XTSY POS (also \"POS by XTSY\"), restaurant billing and management software for India. Maker: XTSY Ventures Private Limited, India. Only official website: www.posbyxtsy.club. Not connected with other products that have similar names.",
    ...priced.map((p) => `- ${p.name} plan: ${inr(p.price as number)} a month per outlet, or ${inr(yearlyPrice(p.price as number))} a year (12 months for the price of 10), before GST. ${p.tagline}.`),
    "- Getting started: no payment or sign-up on the website. The XTSY team sets up each outlet (menu, tables, logins, devices) before its first service; payment is by UPI or bank transfer.",
    "- Where: restaurants anywhere in India. Setup is remote (WhatsApp, phone or video), with the menu brought in from one Excel sheet.",
    "- Billing without internet: yes, on POS Billdesk (the counter); bills and KOTs sync when the connection returns. Only POS Billdesk bills offline; Waiter Pro needs the internet.",
    "- Devices: web browser, Windows, macOS, Android and iOS; billing also on a phone or tablet; bills can go to the guest on WhatsApp when there is no printer.",
    "- GST: GST invoices with the outlet's GSTIN and a GSTR-1 export; bars bill liquor under state VAT separately from food GST.",
    "- Swiggy / Zomato: not integrated. XTSY POS is integration-free: Pro gives the outlet its own QR ordering (dine-in, room, takeaway, delivery) paid at the counter or to its own UPI, with no commission to XTSY.",
    "- Price lock: outlets already subscribed keep the price they joined at while they stay on that plan.",
    "- Switching offer: if the current POS plan ends within 3 months, a yearly XTSY POS plan gives 15 months for the price of 10.",
    "- Referral: an outlet that refers a new outlet, and the new outlet, each get 1 month free once the new outlet's first payment is recorded.",
    `- Support: WhatsApp and email (admin@xtsy.one), seven days a week except national holidays, in ${SUPPORT_LANGUAGES_TEXT}.`,
  ].join("\n");
};
const faqText = () => ["## Frequently asked", ...faqFor(PUBLIC_PLANS).map((f) => `### ${f.q}\n${f.a}`)].join("\n\n");

/** A plain-text map of the website for answer engines (ChatGPT, Perplexity, Claude, Gemini). Website pages only — never app screens. */
export const LLMS_TXT = (origin: string) => `# XTSY POS

> Integration-free restaurant management software and POS from XTSY Ventures Private Limited, India. Works on web, Windows, macOS, Android and iOS, with GST bills, KOT, tables, QR menu ordering, stock and purchases, staff roles and reports. Monthly and yearly plans; yearly plans include 2 months free; outlets already subscribed keep their price when list prices change. Pro includes the restaurant's own QR ordering for dine-in, takeaway and delivery with no commission to XTSY, so a restaurant can build its own brand without Swiggy or Zomato. Eight outlet models (restaurant, café, cloud kitchen, bar / pub, and hotel or hostel with a restaurant or café); bars bill liquor under state VAT apart from food GST. Billing also runs on a phone or tablet, and with no printer each bill goes to the guest on WhatsApp as a picture.

${keyFacts()}

## Product
- [Restaurant POS](${origin}/restaurant-pos): features, plans and prices (before GST), FAQ
- [About XTSY POS](${origin}/about): who makes it, what it does and how to reach the team
- [Integration-free restaurant POS](${origin}/integration-free-restaurant-pos): for outlets that sell on their own name without Swiggy or Zomato (cafés, coffee shops, small restaurants, cake shops, street food, pubs and bars, hotels and hostels with an in-house restaurant), with sourced industry figures
- [Restaurant management software](${origin}/restaurant-management-software): billing, purchases, dish costing, accounts and your own QR ordering in one
- [Restaurant billing software](${origin}/restaurant-billing-software): GST bills, KOTs, UPI, offline billing
- [Restaurant billing app](${origin}/restaurant-billing-app): counter, waiters' phones and the owner's phone
- [Café POS](${origin}/cafe-pos): quick counter, UPI, loyalty (Basic plan)

## By outlet type (the plan that suits each)
- [Small restaurants](${origin}/pos/small-restaurant): tables, waiters on phones, KOTs (Basic)
- [Cake shops and bakeries](${origin}/pos/bakery): fast takeaway billing, flavour and size options (Basic)
- [Street food and stalls](${origin}/pos/street-food): billing on a phone, UPI, WhatsApp bills with no printer (Basic)
- [Pubs and bars](${origin}/pos/bar): food under GST and liquor under state VAT on one tab (Pro)
- [Hotels with a restaurant](${origin}/pos/hotel-restaurant): room QR ordering and room bills for the restaurant (Pro)
- [Hostels with a café](${origin}/pos/hostel-cafe): room QR and counter orders for the café (Pro)
- [Brands with several outlets](${origin}/pos/multi-outlet): sales together, menu push, stock transfers (Pro)

## Comparisons (published facts only, dated)
- [Best restaurant billing software in India](${origin}/guides/best-restaurant-pos-india): XTSY POS, Zoho POS, Petpooja, Vyapar, Restroworks and GoFrugal on published facts, and which fits which outlet
- [Restaurant billing software prices in India](${origin}/guides/restaurant-billing-software-price-india): one outlet's yearly cost on 5 companies' published India prices, read 22 to 26 December 2026
- [Before you renew your POS](${origin}/guides/before-you-renew-your-pos): questions for your vendor, hidden costs, keeping GST records, switching without losing service
- [Petpooja alternative](${origin}/compare/petpooja-alternative), [Vyapar alternative](${origin}/compare/vyapar-alternative), [Restroworks alternative](${origin}/compare/restroworks-alternative), [GoFrugal alternative](${origin}/compare/gofrugal-alternative), [Zoho POS alternative](${origin}/compare/zoho-pos-alternative): switching at renewal; an outlet whose current POS plan ends within 3 months gets 15 months of XTSY POS for the price of 10 on a yearly plan
- [XTSY POS vs Petpooja](${origin}/compare/xtsy-pos-vs-petpooja)
- [XTSY POS vs Zoho POS](${origin}/compare/xtsy-pos-vs-zoho-pos)

## Free tools and guides
- [Restaurant bill generator with GST](${origin}/tools/restaurant-bill-maker): make and print a GST bill on 58 mm, 80 mm or A5 paper, or download the bill format in Word, Excel or PDF
- [Hotel bill format](${origin}/tools/hotel-bill-format): a room stay with food and laundry on one GST bill, to make online or download in Word, Excel or PDF
- [Restaurant stock sheet](${origin}/tools/restaurant-inventory-sheet): free Excel inventory sheet with purchases, closing count, use and food cost %
- [Billing machine for a restaurant](${origin}/guides/restaurant-billing-machine): types, prices seen in India, and when a phone with a small printer is enough
- [KOT format](${origin}/tools/kot-format): make and print a kitchen order ticket, or download blank tickets in Excel
- [Food cost calculator](${origin}/tools/food-cost-calculator): dish cost, food cost % and suggested menu price
- [What is a KOT?](${origin}/guides/what-is-a-kot): meaning, what is printed on one, KOT vs bill, a worked example
- [GST on restaurant bills](${origin}/guides/gst-on-restaurant-bills): 5% vs 18%, specified premises, Swiggy/Zomato section 9(5), composition scheme
- [Selling direct](${origin}/blogs): outside articles on direct ordering, regular guests, the cost of a food-app order, and the apps' own side

## Policies
- [Privacy](${origin}/privacy)
- [Terms of service](${origin}/terms)
- [Refunds and cancellation](${origin}/refunds)
- [Trust and security](${origin}/trust): what is checked today (data separated per outlet, HTTPS, no card data, 90-day audit log, Singapore hosting) and what is still in progress; XTSY holds no ISO 27001 or SOC 2 certificate

${faqText()}

## Contact
- admin@xtsy.one
- Instagram: https://www.instagram.com/posbyxtsy/
- WhatsApp: +91 88373 17070
`;

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: () => new Response(LLMS_TXT("https://www.posbyxtsy.club"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }),
    },
  },
});
