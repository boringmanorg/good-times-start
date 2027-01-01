import { tm } from "@/lib/tm";
import { COMPETITORS } from "@/lib/landing-pages";
import { whatsappLink, type PublicPlan } from "@/lib/plans";
import { GST_RECORDS, RENEW_GUIDE_PATH, SWITCH_OFFER, SWITCH_PAGES, SWITCH_WHATSAPP, switchPrice, switchSaving, type SwitchPage as Page } from "@/lib/switch-pages";
import { GuidePage } from "./GuidePage";

/*
 * "<Competitor> alternative" pages (owner, 11 Dec 2026): for outlets near their renewal. The
 * renewal offer, what moves over and how, both products side by side on published facts, and
 * plainly when to stay with the other product. Static: no cloud call.
 */
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function SwitchPage({ page, plans }: { page: Page; plans: PublicPlan[] }) {
  const c = COMPETITORS[page.competitor];
  const basic = plans.find((p) => p.id === "basic");
  const pro = plans.find((p) => p.id === "pro");
  const offerLine = basic?.price != null && pro?.price != null
    ? <>Basic {inr(switchPrice(basic.price))} or Pro {inr(switchPrice(pro.price))} per outlet for {SWITCH_OFFER.monthsOfService} months, before GST: you save {inr(switchSaving(basic.price))} or {inr(switchSaving(pro.price))} against paying month by month.</>
    : <>The yearly price of Basic or Pro buys {SWITCH_OFFER.monthsOfService} months.</>;
  const rows: [string, string, string][] = [
    ["Price (before GST)", basic?.price != null && pro?.price != null ? `Published: Basic ${inr(basic.price)}, Pro ${inr(pro.price)} an outlet a month; yearly 2 months free` : "Published per outlet, monthly or yearly", c.price],
    ["Trial or free plan", "No free plan; the outlet is set up with you before you pay", c.trial],
    ["Setup", "Done for you by the XTSY team, included in the plan", c.setup],
    ["Tables and dine-in", "Both plans", c.tables],
    ["Waiter ordering on phones", "Basic 2 devices, Pro unlimited", c.waiters],
    ["Offline billing", "Yes, one unbroken bill series", c.offline],
    ["Swiggy and Zomato", "Not integrated; your own QR ordering instead (Pro)", c.aggregators],
  ];
  const others = SWITCH_PAGES.filter((p) => p.path !== page.path);
  return (
    <GuidePage
      eyebrow={`Switching from ${page.from}`}
      title={page.h1}
      checked={c.checked}
      byline={`By the XTSY POS team. We make XTSY POS; ${page.from}'s facts are as its company published them`}
      note={`Facts about ${page.from} are as published on its page on the date above; check it before you decide. Prices are before GST.`}
      answer={<>{page.answer}</>}
      related={[{ href: RENEW_GUIDE_PATH, label: "Before you renew your POS: a checklist" }, ...others.map((o) => ({ href: o.path, label: `${o.from} alternative` })), { href: "/guides/best-restaurant-pos-india", label: "Best restaurant billing software in India: compared" }]}
      sources={[c.source, GST_RECORDS, { href: "https://www.posbyxtsy.club/restaurant-pos", label: "XTSY POS Restaurant POS plans" }]}
    >
      <h2>How {page.from} and XTSY™ POS differ</h2>
      <ul>{page.differences.map((d) => <li key={d}>{d}</li>)}</ul>

      <h2>Side by side</h2>
      <div className="overflow-x-auto">
        <table>
          <thead><tr><th scope="col">What to check</th><th scope="col">XTSY™ POS</th><th scope="col">{c.name}</th></tr></thead>
          <tbody>{rows.map(([k, a, b]) => <tr key={k}><th scope="row" className="font-semibold">{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
        </table>
      </div>

      <h2>Stay with {page.from} if</h2>
      <ul>{page.stayIf.map((s) => <li key={s}>{s}</li>)}</ul>

      <h2>Switching at renewal</h2>
      <p>If your {page.from} plan ends within {SWITCH_OFFER.endsWithinMonths} months, a yearly XTSY POS plan gives <strong>{SWITCH_OFFER.monthsOfService} months for the price of {SWITCH_OFFER.monthsPaid}</strong>. {offerLine} The terms, what to export and how to switch without losing a day of service are in <a href={RENEW_GUIDE_PATH}>the renewal checklist</a>.</p>
      <p><a href={whatsappLink(SWITCH_WHATSAPP(page.from))} target="_blank" rel="noopener noreferrer">Ask for the switch offer on WhatsApp</a></p>

      <h2>Questions</h2>
      {page.faq.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}
    </GuidePage>
  );
}
