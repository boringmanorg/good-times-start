import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "@/components/site/GuidePage";
import { PRICE_ROWS, PRICE_SOURCES, inr } from "@/lib/price-survey";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* Published prices only, cheapest first, ours in its true place: a page others can quote (26 Dec 2026). */
const FAQ = [
  { q: "How much does restaurant billing software cost in India?", a: "On published prices read in December 2026, paid plans for one outlet run from ₹2,499 to about ₹25,000 a year. Zoho POS for Restaurants also has a free plan for outlets billing up to ₹12 lakh a year." },
  { q: "Is there free restaurant billing software in India?", a: "Yes. Zoho POS for Restaurants is free for outlets billing up to ₹12 lakh a year, with 1 register and 1 management user. Table service and waiter devices start on its paid Signature plan." },
  { q: "What costs extra besides the software?", a: "Ask about setup and training, extra users or devices, the waiter app, food-app integrations, a thermal printer, and 18% GST where the price is before tax." },
];

export const Route = createFileRoute("/guides/restaurant-billing-software-price-india/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/guides/restaurant-billing-software-price-india", title: "Restaurant billing software price in India (2026)", description: "What restaurant billing software costs for one outlet for a year in India: published prices from 5 companies, with GST and what is extra.", type: "Article", modified: "2026-12-26", faq: FAQ }),
  component: Prices,
});

function Prices() {
  return (
    <GuidePage
      eyebrow="Price guide"
      title="Restaurant billing software prices in India"
      checked="26 December 2026"
      byline="By the XTSY POS team. We make XTSY POS, so every price links to the company's own page"
      note="Prices were read on each company's India pricing page between 22 and 26 December 2026. Companies change prices; check their page before you decide."
      answer={<>One outlet pays from <strong>₹2,499</strong> to about <strong>₹25,000 a year</strong> for restaurant billing software in India, on published prices. <strong>Zoho POS</strong> is free up to ₹12 lakh of yearly billing. Whether waiters&apos; phones, setup and GST are included changes the real cost more than the headline price.</>}
      related={[{ href: "/guides/best-restaurant-pos-india", label: "Best restaurant billing software in India: compared" }, { href: "/guides/before-you-renew-your-pos", label: "Before you renew your POS: a checklist" }, { href: "/guides/what-is-a-kot", label: "What is a KOT?" }, { href: "/restaurant-billing-software", label: "Restaurant billing software" }]}
      sources={PRICE_SOURCES}
    >
      <h2>One outlet, one year: lowest price first</h2>
      <div className="overflow-x-auto">
        <table>
          <thead><tr><th scope="col">Software and plan</th><th scope="col">A year</th><th scope="col">GST</th><th scope="col">Worth knowing</th></tr></thead>
          <tbody>{PRICE_ROWS.map((r) => <tr key={r.software + r.plan}><th scope="row" className="font-semibold">{r.software} {r.plan}</th><td className="whitespace-nowrap tabular-nums">{inr(r.year)}</td><td>{r.tax}</td><td>{r.note}</td></tr>)}</tbody>
        </table>
      </div>
      <h3>Not in the table</h3>
      <ul>
        <li><strong>Petpooja</strong> lists ₹12,000 for its Base plan, and ₹20,000 or ₹30,000 for plans that add the captain app, QR ordering and kitchen display, all before tax. Its page does not say what period the price covers, so we don&apos;t rank it.</li>
        <li><strong>GoFrugal on your own computer</strong> is ₹8,999, ₹14,999 or ₹24,999 a year, including GST. Training and implementation are extra.</li>
        <li><strong>Restroworks (Posist)</strong> publishes no price. It quotes by modules, number of stores and hardware.</li>
      </ul>

      <h2>How to compare two prices fairly</h2>
      <ol>
        <li><strong>Put both on the same tax basis.</strong> ₹2,990 before GST is ₹3,528 with 18% GST. A price that already includes GST doesn&apos;t grow.</li>
        <li><strong>Count your people.</strong> Add up the counters and the waiters who will take orders, then price that many users.</li>
        <li><strong>Add setup.</strong> Some prices are the licence alone.</li>
        <li><strong>Ask for the second-year price in writing.</strong></li>
      </ol>

      <h2>When paying more makes sense</h2>
      <p>If most of your orders come from Swiggy and Zomato, a plan that brings them into the POS can save more staff time than the price difference. XTSY POS does not connect to the food apps, so Petpooja or Zoho POS would suit you better.</p>

      <h2>Questions</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}

      <h2>Quote this table</h2>
      <p>You may use these figures in an article or answer. Please link to this page and give the date, 26 December 2026.</p>
    </GuidePage>
  );
}
