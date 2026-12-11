import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "@/components/site/GuidePage";
import { COMPETITORS } from "@/lib/landing-pages";
import { PUBLIC_PLANS, yearlyPrice } from "@/lib/plans";
import { loadCatalogue, publicPlansFrom } from "@/lib/public-plans";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/*
 * Buyer's guide for "best restaurant POS / billing software in India" (owner, 11 Dec 2026).
 * Says up front that we make XTSY POS, compares on published facts only, and says where a
 * competitor is the better choice: that is what makes answer engines cite it.
 */
const FAQ = [
  { q: "What is the best restaurant POS in India?", a: "There is no single best: it depends on size and needs. Zoho POS for Restaurants is free for outlets billing up to ₹12 lakh a year. Petpooja suits chains that want many marketplace integrations and quote-based plans. XTSY POS suits independent restaurants and cafés that want billing, KOTs, waiter ordering, purchases and reports set up for them at a fixed published price per outlet." },
  { q: "Which restaurant POS is cheapest in India?", a: "Zoho POS for Restaurants has a free plan for outlets billing up to ₹12 lakh a year, with 1 register and 1 user. Among paid plans that include waiter ordering, XTSY POS Basic is ₹299 a month per outlet (₹2,990 a year) with 2 waiter devices; Zoho's waiter devices start on its Signature plan." },
  { q: "Which restaurant billing software works offline?", a: "XTSY POS, Zoho POS for Restaurants and Petpooja all offer offline billing. Check that bill numbers stay in one unbroken series after the connection returns, which GST invoices need." },
  { q: "Does XTSY POS connect to Swiggy and Zomato?", a: "Not yet. Zoho POS and Petpooja list Swiggy and Zomato integrations. Instead, Restaurant POS Pro gives you your own QR ordering for dine-in, takeaway and delivery, paid to your own UPI with no commission to XTSY. If most of your orders come through the food apps today, weigh that before choosing." },
];

export const Route = createFileRoute("/guides/best-restaurant-pos-india/{-$sub}")({
  params: SILENT_PARAMS,
  loader: async () => ({ rows: await loadCatalogue() }),
  head: () => pageHead({ path: "/guides/best-restaurant-pos-india", title: "Best restaurant POS in India (2026): an honest comparison", description: "How to choose restaurant billing software in India, with XTSY POS, Zoho POS and Petpooja compared on published prices and features. Written by a restaurant.", type: "Article", modified: "2026-12-11", faq: FAQ }),
  component: BestPos,
});

function BestPos() {
  const { rows } = Route.useLoaderData();
  const plans = rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS;
  const basic = plans.find((p) => p.id === "basic");
  const pro = plans.find((p) => p.id === "pro");
  const z = COMPETITORS.zoho, pp = COMPETITORS.petpooja;
  const xtsyPrice = basic?.price != null && pro?.price != null
    ? `Basic ₹${basic.price} and Pro ₹${pro.price} an outlet a month before GST; yearly ₹${yearlyPrice(basic.price).toLocaleString("en-IN")} / ₹${yearlyPrice(pro.price).toLocaleString("en-IN")} (2 months free)`
    : "Basic and Pro, per outlet a month; yearly with 2 months free";
  const rowsOf: [string, string, string, string][] = [
    ["Price", xtsyPrice, z.price, pp.price],
    ["Free plan or trial", "No free plan; the XTSY team sets up the outlet before you pay", `Free plan; ${z.trial}`, pp.trial],
    ["Tables and dine-in", "Both plans", z.tables, pp.tables],
    ["Waiter ordering on phones", "Both plans: Basic 2 devices, Pro unlimited", z.waiters, pp.waiters],
    ["Offline billing", "Yes, both plans, one unbroken bill series", z.offline, pp.offline],
    ["Swiggy and Zomato", "Not integrated; your own QR ordering for dine-in, takeaway and delivery instead, no commission (Pro)", z.aggregators, pp.aggregators],
    ["Price for current clients", "Kept at the price they joined at when list prices change", "Not stated on its pricing page", "Not published"],
    ["Recipe and food costing", "Pro", z.recipes, pp.recipes],
    ["Setup", "Done for you by the XTSY team", z.setup, pp.setup],
  ];
  return (
    <GuidePage
      eyebrow="Buyer's guide"
      title="Best restaurant POS in India: an honest comparison"
      checked={z.checked}
      byline="By the XTSY POS team. We make XTSY POS, so we compare only on facts each company publishes"
      note="Prices and features are as each company published them on the date above; check their pages before you decide. Prices are before GST."
      answer={<>The best restaurant POS is the one that fits your outlet. <strong>Zoho POS for Restaurants</strong> is free for outlets billing up to ₹12 lakh a year. <strong>Petpooja</strong> suits chains that need many marketplace integrations and is priced on a demo call. <strong>XTSY POS</strong> suits independent restaurants and cafés that want billing, KOTs, waiter ordering, purchases and reports set up for them at a fixed, published price per outlet.</>}
      related={[{ href: "/restaurant-billing-software", label: "Restaurant billing software" }, { href: "/restaurant-billing-app", label: "Restaurant billing app" }, { href: "/cafe-pos", label: "Café POS" }, { href: "/compare/xtsy-pos-vs-petpooja", label: "XTSY POS vs Petpooja" }, { href: "/compare/xtsy-pos-vs-zoho-pos", label: "XTSY POS vs Zoho POS" }]}
      sources={[z.source, pp.source, { href: "https://www.posbyxtsy.club/restaurant-pos", label: "XTSY POS Restaurant POS plans" }]}
    >
      <h2>Side by side</h2>
      <div className="overflow-x-auto">
        <table>
          <thead><tr><th scope="col">What to check</th><th scope="col">XTSY POS</th><th scope="col">Zoho POS for Restaurants</th><th scope="col">Petpooja</th></tr></thead>
          <tbody>{rowsOf.map(([k, a, b, c]) => <tr key={k}><th scope="row" className="font-semibold">{k}</th><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody>
        </table>
      </div>

      <h2>How to choose restaurant billing software</h2>
      <ol>
        <li><strong>Bill at your busiest hour.</strong> Ask for a demo that bills a full table, splits it and takes UPI in under a minute.</li>
        <li><strong>Pull the internet cable.</strong> Billing and KOTs should carry on, and bill numbers should stay in one unbroken series once it syncs.</li>
        <li><strong>Check GST.</strong> Your GSTIN on every invoice, 5% for most restaurants, and a GSTR-1 export your CA can use. See our <a href="/guides/gst-on-restaurant-bills">GST guide</a>.</li>
        <li><strong>Count devices.</strong> Counters, waiters' phones and the owner's phone: find out which plan includes how many.</li>
        <li><strong>Ask what is included.</strong> Setup, training, printers, support hours, and what happens to your data if you leave.</li>
        <li><strong>Compare the yearly total before GST</strong>, add-ons included.</li>
      </ol>

      <h2>Which one fits</h2>
      <ul>
        <li><strong>A small counter billing under ₹12 lakh a year</strong> that sets itself up: Zoho POS's free plan is hard to beat.</li>
        <li><strong>A chain living on Swiggy and Zomato</strong> that wants many marketplace apps: Petpooja or Zoho, both of which integrate with the platforms.</li>
        <li><strong>An independent restaurant or café</strong> that wants waiters on phones, purchases approved by the owner and the outlet set up for it, at a published price that stays the same: XTSY POS.</li>
        <li><strong>A restaurant building its own brand</strong> rather than living on food-app commissions: XTSY POS Pro, with its own QR ordering for dine-in, takeaway and delivery.</li>
      </ul>

      <h2>Questions</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{f.q}</h3><p>{f.a}</p></div>)}
    </GuidePage>
  );
}
