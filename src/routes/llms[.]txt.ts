import { createFileRoute } from "@tanstack/react-router";

/** A plain-text map of the website for answer engines (ChatGPT, Perplexity, Claude, Gemini). Website pages only — never app screens. */
export const LLMS_TXT = (origin: string) => `# XTSY POS

> Integration-free restaurant management software and POS from XTSY Ventures Private Limited, India. Built and used daily at TAB Bistro by XTSY, New Shillong, Meghalaya. Works on web, Windows, macOS, Android and iOS, with GST bills, KOT, tables, QR menu ordering, stock and purchases, staff roles and reports. Monthly and yearly plans; yearly plans include 2 months free; outlets already subscribed keep their price when list prices change. Pro includes the restaurant's own QR ordering for dine-in, takeaway and delivery with no commission to XTSY, so a restaurant can build its own brand without Swiggy or Zomato. Eight outlet models (restaurant, café, cloud kitchen, bar / pub, and hotel or hostel with a restaurant or café); bars bill liquor under state VAT apart from food GST. Billing also runs on a phone or tablet, and with no printer each bill goes to the guest on WhatsApp as a picture.

## Product
- [Restaurant POS](${origin}/restaurant-pos): features, plans and prices (before GST), FAQ
- [About XTSY POS](${origin}/about): who makes it and where it is used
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
- [Before you renew your POS](${origin}/guides/before-you-renew-your-pos): questions for your vendor, hidden costs, keeping GST records, switching without losing service
- [Petpooja alternative](${origin}/compare/petpooja-alternative), [Vyapar alternative](${origin}/compare/vyapar-alternative), [Restroworks alternative](${origin}/compare/restroworks-alternative), [GoFrugal alternative](${origin}/compare/gofrugal-alternative), [Zoho POS alternative](${origin}/compare/zoho-pos-alternative): switching at renewal; an outlet whose current POS plan ends within 3 months gets 15 months of XTSY POS for the price of 10 on a yearly plan
- [XTSY POS vs Petpooja](${origin}/compare/xtsy-pos-vs-petpooja)
- [XTSY POS vs Zoho POS](${origin}/compare/xtsy-pos-vs-zoho-pos)

## Free tools and guides
- [Food cost calculator](${origin}/tools/food-cost-calculator): dish cost, food cost % and suggested menu price
- [QR menu card maker](${origin}/tools/qr-code-menu-card-maker): free print-ready QR card with the restaurant name and address
- [GST on restaurant bills](${origin}/guides/gst-on-restaurant-bills): 5% vs 18%, specified premises, Swiggy/Zomato section 9(5), composition scheme

## Policies
- [Privacy](${origin}/privacy)
- [Terms of service](${origin}/terms)
- [Refunds and cancellation](${origin}/refunds)

## Contact
- admin@xtsy.one
`;

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: () => new Response(LLMS_TXT("https://www.posbyxtsy.club"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }),
    },
  },
});
