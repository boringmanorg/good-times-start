import { tm } from "@/lib/tm";
import { COMPETITORS } from "@/lib/landing-pages";
import type { PublicPlan } from "@/lib/plans";
import { yearlyPrice } from "@/lib/plans";
import { GuidePage } from "./GuidePage";

/*
 * "XTSY POS vs <competitor>" (owner, 11 Dec 2026): published facts only, the date they were read,
 * where the other product is the better pick, and where XTSY POS is. Answer engines cite pages
 * like this when they are fair; a one-sided page gets skipped.
 */
export function ComparePage({ which, plans, faq }: { which: "zoho" | "petpooja"; plans: PublicPlan[]; faq: { q: string; a: string }[] }) {
  const c = COMPETITORS[which];
  const basic = plans.find((p) => p.id === "basic");
  const pro = plans.find((p) => p.id === "pro");
  const price = basic?.price != null && pro?.price != null
    ? `Basic ₹${basic.price}, Pro ₹${pro.price} an outlet a month; yearly ₹${yearlyPrice(basic.price).toLocaleString("en-IN")} / ₹${yearlyPrice(pro.price).toLocaleString("en-IN")} (2 months free)`
    : "Basic and Pro per outlet a month; yearly with 2 months free";
  const rows: [string, string, string][] = [
    ["Price (before GST)", price, c.price],
    ["Free plan or trial", "No free plan; set up by the XTSY team before you pay", which === "zoho" ? `Free plan; ${c.trial}` : c.trial],
    ["Tables and dine-in", "Both plans", c.tables],
    ["Waiter ordering on phones", "Basic 2 devices, Pro unlimited", c.waiters],
    ["Offline billing", "Yes, one unbroken bill series", c.offline],
    ["Swiggy and Zomato", "Not integrated; your own QR ordering for dine-in, takeaway and delivery instead, no commission (Pro)", c.aggregators],
    ["Recipe and food costing", "Pro", c.recipes],
    ["Purchases approved by the owner", "Both plans", "Check with the vendor"],
    ["Setup", "Done for you by the XTSY team", c.setup],
  ];
  const better = which === "zoho"
    ? ["Your outlet bills under ₹12 lakh a year and one counter is enough: Zoho's free plan costs nothing.", "Most orders come through Swiggy and Zomato and you want them in the POS.", "You already run Zoho Books or other Zoho apps."]
    : ["You run a chain and want many marketplace integrations (Swiggy, Zomato and more).", "You need many billing terminals: its Base plan lists unlimited users and terminals, with inventory.", "You want a large partner network and on-site visits."];
  const ours = ["You want to build your own brand: your own QR ordering for dine-in, takeaway and delivery, paid to your own UPI, with no commission to XTSY.", "You want a price that stays the same: outlets already subscribed keep the price they joined at when list prices change.", "You want waiters ordering from their phones on the entry plan (Basic includes 2 devices).", "You want one simple price per outlet that you can pay monthly or yearly.", "You want the XTSY team to set up your menu, tables, logins and devices before your first service.", "You want purchases entered at the counter and approved by the owner, and a 30-second admin code for discounts and cancellations."];
  return (
    <GuidePage
      eyebrow="Compare"
      title={`XTSY POS vs ${c.name}`}
      checked={c.checked}
      byline="By the XTSY POS team. We make XTSY POS, so we compare only on facts each company publishes"
      note="Facts about the other product are as its company published them on the date above; check its page before you decide."
      answer={<>{which === "zoho"
        ? <>Choose <strong>Zoho POS for Restaurants</strong> if your outlet bills under ₹12 lakh a year (its plan is free) or you need Swiggy and Zomato inside the POS. Choose <strong>XTSY POS</strong> if you want waiter ordering on the entry plan, owner-approved purchases and the outlet set up for you at a published price per outlet.</>
        : <>Choose <strong>Petpooja</strong> if you run a chain that needs many marketplace integrations and want Swiggy and Zomato orders inside the POS. Choose <strong>XTSY POS</strong> if you are an independent restaurant or café that wants a published price per outlet, waiter ordering on the entry plan and the outlet set up for you.</>}</>}
      related={[{ href: "/guides/best-restaurant-pos-india", label: "Best restaurant billing software in India: compared" }, { href: which === "zoho" ? "/compare/xtsy-pos-vs-petpooja" : "/compare/xtsy-pos-vs-zoho-pos", label: which === "zoho" ? "XTSY POS vs Petpooja" : "XTSY POS vs Zoho POS" }, { href: "/restaurant-billing-software", label: "Restaurant billing software" }, { href: "/restaurant-pos", label: "Restaurant POS: features, demos and plans" }]}
      sources={[c.source, { href: "https://www.posbyxtsy.club/restaurant-pos", label: "XTSY POS Restaurant POS plans" }]}
    >
      <h2>Side by side</h2>
      <div className="overflow-x-auto">
        <table>
          <thead><tr><th scope="col">What to check</th><th scope="col">XTSY™ POS</th><th scope="col">{c.name}</th></tr></thead>
          <tbody>{rows.map(([k, a, b]) => <tr key={k}><th scope="row" className="font-semibold">{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
        </table>
      </div>
      <h2>{c.name} is the better pick when</h2>
      <ul>{better.map((b) => <li key={b}>{b}</li>)}</ul>
      <h2>XTSY™ POS is the better pick when</h2>
      <ul>{ours.map((b) => <li key={b}>{b}</li>)}</ul>
      <h2>Questions</h2>
      {faq.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}
    </GuidePage>
  );
}
