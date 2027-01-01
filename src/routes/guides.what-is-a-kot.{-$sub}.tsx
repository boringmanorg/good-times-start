import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "@/components/site/GuidePage";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* A definition page: what answer engines lift for "KOT full form / meaning" (26 Dec 2026). */
const FAQ = [
  { q: "What is the full form of KOT?", a: "KOT stands for Kitchen Order Ticket. Some restaurants also say Kitchen Order Token." },
  { q: "Is a KOT a bill?", a: "No. A KOT tells the kitchen what to cook and has no prices or tax. The bill is given to the guest, with prices, GST and the amount to pay." },
  { q: "What is a BOT?", a: "A Bar Order Ticket. It works like a KOT, but goes to the bar for drinks." },
  { q: "Can a restaurant send KOTs without a printer?", a: "Yes, if the billing software can show orders on a screen in the kitchen. A printer is still common, because paper can be clipped to the pass." },
];

export const Route = createFileRoute("/guides/what-is-a-kot/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/guides/what-is-a-kot", title: "What is a KOT? Meaning, format and example", description: "KOT means Kitchen Order Ticket: the slip that tells a restaurant kitchen what to cook. What is on it, KOT vs bill, and a worked example.", type: "Article", modified: "2026-12-26", faq: FAQ }),
  component: Kot,
});

function Kot() {
  return (
    <GuidePage
      eyebrow="Guide"
      title="What is a KOT?"
      checked="26 December 2026"
      answer={<><strong>KOT means Kitchen Order Ticket.</strong> It is the slip, printed or on a screen, that tells the kitchen what to cook, how many and for which table. It carries no prices. The guest&apos;s bill is made later from all the KOTs sent for that table.</>}
      related={[{ href: "/tools/kot-format", label: "Free KOT format: make, print or download" }, { href: "/guides/gst-on-restaurant-bills", label: "GST on restaurant bills" }, { href: "/restaurant-billing-software", label: "Restaurant billing software" }, { href: "/pos/small-restaurant", label: "POS for small restaurants" }, { href: "/guides/restaurant-billing-software-price-india", label: "Restaurant billing software prices in India" }]}
    >
      <h2>What is written on a KOT</h2>
      <ul>
        <li><strong>KOT number</strong>, so none goes missing</li>
        <li><strong>Table or room</strong>, or takeaway</li>
        <li><strong>Date and time</strong> the order was sent</li>
        <li><strong>Dishes and quantities</strong></li>
        <li><strong>Notes</strong>, such as &ldquo;less spicy&rdquo; or &ldquo;no onion&rdquo;</li>
        <li><strong>Who took the order</strong></li>
      </ul>

      <h2>An example</h2>
      <p>A table orders two paneer tikka, four butter naan and two lassi. The restaurant has a tandoor, and a counter for drinks. One order becomes two tickets:</p>
      <table>
        <thead><tr><th scope="col">KOT 41: tandoor</th><th scope="col">KOT 42: drinks</th></tr></thead>
        <tbody>
          <tr><td>Table 6, 8:12 pm</td><td>Table 6, 8:12 pm</td></tr>
          <tr><td>Paneer tikka × 2 (less spicy)</td><td>Sweet lassi × 2</td></tr>
          <tr><td>Butter naan × 4</td><td></td></tr>
        </tbody>
      </table>
      <p>Ten minutes later the table asks for two more naan. Only those two go on a new ticket, KOT 43, so nothing is cooked twice.</p>

      <h2>KOT and bill: the difference</h2>
      <table>
        <thead><tr><th scope="col"></th><th scope="col">KOT</th><th scope="col">Bill</th></tr></thead>
        <tbody>
          <tr><th scope="row">For</th><td>The kitchen</td><td>The guest</td></tr>
          <tr><th scope="row">When</th><td>Each time dishes are ordered</td><td>Once, at the end</td></tr>
          <tr><th scope="row">Prices and GST</th><td>No</td><td>Yes</td></tr>
          <tr><th scope="row">How many</th><td>One or more per table</td><td>One per table, unless it is split</td></tr>
        </tbody>
      </table>

      <h2>Why it matters for your money</h2>
      <p>Every dish that leaves the kitchen should have a KOT, and every KOT should end up on a bill. A KOT that was never billed is food given away. A dish cancelled after its KOT was sent needs a reason and a name against it.</p>

      <h2>Questions</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}

      <h2>KOTs on XTSY™ POS</h2>
      <p>The waiter sends the order from a phone, or the counter types it in. Each kitchen station gets its own numbered ticket, and items added later go on a new one. See <a href="/restaurant-billing-software">restaurant billing software</a>.</p>
    </GuidePage>
  );
}
