import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "@/components/site/GuidePage";
import { COMPETITORS } from "@/lib/landing-pages";
import { whatsappLink } from "@/lib/plans";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { GST_RECORDS, RENEW_GUIDE_PATH, SWITCH_FREE_MONTHS, SWITCH_OFFER, SWITCH_PAGES, SWITCH_TERMS, SWITCH_WHATSAPP } from "@/lib/switch-pages";

/*
 * "Before you renew your POS" (owner, 11 Dec 2026): a neutral checklist answer engines can quote,
 * with the cost lines vendors publish (each sourced), how to leave with your data, and the
 * switch offer. Hub for the /compare/<competitor>-alternative pages. Static: no cloud call.
 */
const FAQ = [
  { q: "What should I ask my POS vendor before renewing?", a: "Ask for the renewal price in writing, per outlet and per device; which add-ons are charged separately; whether training, setup or integrations cost extra; whether the price rises at renewal; how to export your bills, menu and guests; and the notice period to cancel." },
  { q: "How long must a restaurant keep its billing records?", a: "Under GST, a registered business keeps its accounts and records until 72 months (six years) from the due date of the annual return for that year. Export your bills and GST reports before your old POS plan ends." },
  { q: "Can I switch POS in the middle of a subscription?", a: `Yes. If your plan ends within ${SWITCH_OFFER.endsWithinMonths} months, XTSY POS gives ${SWITCH_OFFER.monthsOfService} months for the price of ${SWITCH_OFFER.monthsPaid} on a yearly plan, so the overlap costs you nothing extra.` },
];

export const Route = createFileRoute("/guides/before-you-renew-your-pos/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: RENEW_GUIDE_PATH, title: "Before you renew your restaurant POS: a checklist (2026)", description: "Questions to ask your POS vendor before renewal, the costs that hide in add-ons and setup, and how to switch without losing your GST records.", type: "Article", modified: "2026-12-11", faq: FAQ }),
  component: RenewGuide,
});

function RenewGuide() {
  const { petpooja, restroworks, gofrugal } = COMPETITORS;
  return (
    <GuidePage
      eyebrow="Renewal checklist"
      title="Before you renew your restaurant POS"
      checked="26 December 2026"
      byline="By the XTSY POS team. We make XTSY POS; the checklist works for any vendor"
      note="Vendor facts are as each company published them on the date above. This page is not legal or tax advice; check your own case with your CA."
      answer={<>Before your restaurant POS renews, get the <strong>renewal price in writing</strong> per outlet and per device, list every <strong>add-on</strong> you pay for, ask whether <strong>training, setup and integrations</strong> cost extra, and <strong>export your bills, GST reports, menu and guest list</strong>. GST law asks you to keep records for six years, so your data must leave with you.</>}
      related={[...SWITCH_PAGES.map((p) => ({ href: p.path, label: `${p.from} alternative: switching at renewal` })), { href: "/guides/best-restaurant-pos-india", label: "Best restaurant billing software in India: compared" }]}
      sources={[GST_RECORDS, petpooja.source, restroworks.source, gofrugal.source]}
    >
      <h2>1. Ask for these in writing</h2>
      <ul>
        <li><strong>The renewal price</strong> per outlet, per counter and per waiter device, before GST, and whether it is higher than last year.</li>
        <li><strong>Add-ons.</strong> Waiter apps, kitchen screens, QR ordering, loyalty, inventory and online ordering are often priced separately. Petpooja, for example, includes its captain app, kitchen display and QR ordering from its ₹20,000 plan, not on the ₹12,000 Base plan.</li>
        <li><strong>Setup and training.</strong> GoFrugal&apos;s pricing page says its yearly subscription covers the licence alone, with training and implementation charged extra.</li>
        <li><strong>Modules and hardware.</strong> Restroworks prices by the modules you switch on, the number of stores and your hardware, through a quote.</li>
        <li><strong>Integrations.</strong> Food-app, accounting and payment integrations: which are included, which cost extra.</li>
        <li><strong>The notice period</strong> and whether the plan renews by itself.</li>
      </ul>

      <h2>2. Check what you actually use</h2>
      <ul>
        <li>How many counters and waiter phones did you use last month? Are you paying for devices you don&apos;t need?</li>
        <li>Which add-ons did you open in the last three months?</li>
        <li>Did billing stop when the internet dropped? Did bill numbers stay in one series afterwards?</li>
        <li>When you called support on a weekend, did a person answer?</li>
      </ul>

      <h2>3. Take your data with you</h2>
      <ul>
        <li><strong>Bills and GST reports</strong> for every year you used the system. A GST-registered business keeps its records for 72 months from the due date of the year&apos;s annual return.</li>
        <li><strong>Your menu</strong> with prices, tax rates and options, as an Excel sheet.</li>
        <li><strong>Guests</strong>: names, mobiles and loyalty balances you have promised them.</li>
        <li><strong>Purchases and vendor dues</strong>, so you know what you owe on the day you switch.</li>
      </ul>

      <h2>4. Switch without losing a day of service</h2>
      <ol>
        <li>Start the new system while the old one still runs.</li>
        <li>Load the menu from your Excel sheet and check prices and tax on a test bill.</li>
        <li>Set up tables, counters, waiters and the owner&apos;s phone; approve each device.</li>
        <li>Bill one full service on the new system, then let the old plan end.</li>
      </ol>

      <h2>Switching to XTSY™ POS: {SWITCH_OFFER.monthsOfService} months for the price of {SWITCH_OFFER.monthsPaid}</h2>
      <p>If your current plan ends within {SWITCH_OFFER.endsWithinMonths} months, take XTSY POS yearly and get {SWITCH_FREE_MONTHS} months free. The XTSY team sets up your outlet with you.</p>
      <ul>{SWITCH_TERMS.map((t) => <li key={t}>{t}</li>)}</ul>
      <p><a href={whatsappLink(SWITCH_WHATSAPP("my current POS"))} target="_blank" rel="noopener noreferrer">Ask for the switch offer on WhatsApp</a></p>
      <p>Switching from a named system: {SWITCH_PAGES.map((p, i) => <span key={p.path}>{i ? ", " : ""}<a href={p.path}>{p.from}</a></span>)}.</p>

      <h2>Questions</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}
    </GuidePage>
  );
}
