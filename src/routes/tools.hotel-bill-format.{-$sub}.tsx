import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { FormatDownloads } from "@/components/site/FormatDownloads";
import { GuidePage } from "@/components/site/GuidePage";
import { SlipPreview } from "@/components/site/SlipPreview";
import { stayChecks, stayHtml, type ChargeKind, type StayInput, type StayLine } from "@/lib/hotel-bill";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { nextNumber, type PaperWidth } from "@/lib/slip-maker";

/* Free tool (2 Jan 2027): a room-stay bill, because "hotel bill format" is searched far more than "restaurant bill format". Nothing leaves the browser. */
const FILES: [string, string][] = [["/downloads/hotel-bill-format.docx", "Word (.docx)"], ["/downloads/hotel-bill-format.xlsx", "Excel (.xlsx)"], ["/downloads/hotel-bill-format.pdf", "Blank PDF"]];
const FAQ = [
  { q: "What is the GST on a hotel room?", a: "5% when the price for the night is ₹7,500 or less, and 18% when it is above ₹7,500. This has applied since 22 September 2025. The price actually charged counts, so a discount can change the rate." },
  { q: "Can the room and the food go on one hotel bill?", a: "Yes. Write each on its own line with its own GST rate, and show the taxable value, CGST and SGST for each rate. This page does that for you." },
  { q: "Does a hotel charge CGST and SGST, or IGST?", a: "CGST and SGST, even when the guest comes from another state. For a hotel stay, the place of supply is where the hotel stands." },
  { q: "How do I put a company's name on the hotel bill?", a: "Ask for the company's name, address and GSTIN before you make the bill, and write them under the guest's name. Do not change the guest, dates or amounts after the stay." },
  { q: "Can I use this format if I am not registered for GST?", a: "Yes. Choose “Not registered for GST”. The page then makes a plain bill with no tax and no GSTIN." },
  { q: "Are my guests' details saved on this page?", a: "No. Nothing you type is sent or stored, so save or print a copy of every bill." },
];

export const Route = createFileRoute("/tools/hotel-bill-format/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/tools/hotel-bill-format", title: "Hotel bill format in Word, Excel and PDF with GST (free)", description: "Download a free hotel bill format in Word, Excel or PDF, or make the bill online: room, food and laundry, each with its own GST rate. No sign-up.", type: "WebApplication", modified: "2027-01-02", faq: FAQ }),
  component: HotelBill,
});

const START: StayInput = {
  name: "Your hotel", address: "Street, city, PIN code", phone: "", gstin: "", fssai: "", registered: true,
  billNo: "0001", date: "", guest: "", guestGstin: "", room: "101", checkIn: "", checkOut: "",
  lines: [{ kind: "room", name: "Double room, per night", qty: 2, rate: 2500 }, { kind: "food", name: "Dinner", qty: 1, rate: 640 }, { kind: "other", name: "Laundry", qty: 1, rate: 200 }],
  discountPct: 0, foodGst: 5, otherGst: 18, advance: 2000, note: "Thank you for staying with us.",
};
const KINDS: [ChargeKind, string][] = [["room", "Room"], ["food", "Food"], ["other", "Other"]];
const field = "w-full rounded-lg border border-[#958a78] bg-white px-2.5 py-2 text-sm font-normal tabular-nums";
const label = "block text-sm font-semibold";

function HotelBill() {
  const [b, setB] = useState<StayInput>(START);
  const [paper, setPaper] = useState<PaperWidth>("a5");
  const set = (patch: Partial<StayInput>) => setB((x) => ({ ...x, ...patch }));
  const line = (i: number, patch: Partial<StayLine>) => set({ lines: b.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  // Today's date belongs to the visitor's clock, so it is filled in after the page opens.
  useEffect(() => { setB((x) => (x.date ? x : { ...x, date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) })); }, []);
  const checks = stayChecks(b);
  const text = (key: "name" | "phone" | "gstin" | "fssai" | "billNo" | "date" | "guest" | "guestGstin" | "room" | "checkIn" | "checkOut", name: string, placeholder = "") => (
    <label className={label}>{name}<input className={`${field} mt-1`} placeholder={placeholder} value={b[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>
  );

  return (
    <GuidePage
      eyebrow="Free format"
      title="Hotel bill format with GST"
      checked="2 January 2027"
      answer={<><strong>Download the hotel bill format in {FILES.map(([href, name], i) => <span key={href}>{i ? (i === FILES.length - 1 ? " or " : ", ") : ""}<a href={href} download className="text-primary underline underline-offset-4">{["Word", "Excel", "PDF"][i] ?? name}</a></span>)}, or make the bill on this page.</strong> It covers the room, food and other charges, each with its own GST rate, and takes off the advance the guest has paid.</>}
      related={[{ href: "/tools/restaurant-bill-maker", label: "Restaurant bill generator with GST" }, { href: "/guides/gst-on-restaurant-bills", label: "GST on food in a hotel: 5% or 18%?" }, { href: "/pos/hotel-restaurant", label: "POS for hotels with a restaurant" }]}
      sources={[
        { href: "https://taxguru.in/goods-and-service-tax/gst-hospitality-sector-57-faqs-gst-2-0-57th-gst-council.html", label: "FAQs on GST for hotels: 5% up to ₹7,500 a night, 18% above (Notification 15/2025-Central Tax (Rate))" },
        { href: "https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html", label: "CGST Rules, rule 46: what a tax invoice must show" },
      ]}
    >
      <h2>Download the hotel bill format</h2>
      <p>Word is the easiest to change and can take your logo. Excel works out the GST, total and balance. The PDF is a blank bill to print and write by hand.</p>
      <FormatDownloads files={FILES} />

      <h2>Make a hotel bill online</h2>
      <section aria-label="Hotel bill maker" className="not-prose space-y-6 rounded-2xl border border-[#14151F]/10 bg-white p-4 text-[#14151F] sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          {text("name", "Hotel name")}
          {text("phone", "Phone (optional)")}
          <label className={`${label} sm:col-span-2`}>Address<textarea rows={2} className={`${field} mt-1`} value={b.address} onChange={(e) => set({ address: e.target.value })} /></label>
          <label className={label}>GST registration<select className={`${field} mt-1`} value={b.registered ? "yes" : "no"} onChange={(e) => set({ registered: e.target.value === "yes" })}><option value="yes">Registered for GST</option><option value="no">Not registered for GST</option></select></label>
          {b.registered ? text("gstin", "Your GSTIN") : null}
          {text("fssai", "FSSAI number (if you serve food)")}
          {text("billNo", "Bill number")}
          {text("date", "Bill date")}
        </div>
        <div className="grid gap-3 border-t border-[#14151F]/10 pt-4 sm:grid-cols-2">
          {text("guest", "Guest name")}
          {text("guestGstin", "Guest company's GSTIN (optional)")}
          {text("room", "Room number")}
          <span className="hidden sm:block" />
          {text("checkIn", "Check-in", "2 Jan, 1 pm")}
          {text("checkOut", "Check-out", "4 Jan, 11 am")}
        </div>

        <div className="border-t border-[#14151F]/10 pt-4">
          <p className="text-sm font-semibold">Charges: type, details, quantity or nights, and price of one (₹)</p>
          <ul className="mt-2 space-y-3">
            {b.lines.map((l, i) => {
              const what = l.name || `charge ${i + 1}`;
              return (
                <li key={i} className="!ml-0 !list-none grid grid-cols-[5rem_3.5rem_minmax(0,1fr)_2.25rem] items-center gap-2 sm:grid-cols-[5rem_minmax(0,1fr)_3.5rem_5.5rem_2.25rem]">
                  <input aria-label={`Details of charge ${i + 1}`} placeholder="Details" className={`${field} col-span-4 sm:order-2 sm:col-span-1`} value={l.name} onChange={(e) => line(i, { name: e.target.value })} />
                  <select aria-label={`Type of ${what}`} className={`${field} !px-1.5 sm:order-1`} value={l.kind} onChange={(e) => line(i, { kind: e.target.value as ChargeKind })}>{KINDS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                  <input aria-label={`Quantity or nights of ${what}`} type="number" min={0} step="any" inputMode="decimal" className={`${field} sm:order-3`} value={l.qty || ""} onChange={(e) => line(i, { qty: Number(e.target.value) })} />
                  <input aria-label={`Price of one ${what}`} type="number" min={0} step="any" inputMode="decimal" className={`${field} sm:order-4`} value={l.rate || ""} onChange={(e) => line(i, { rate: Number(e.target.value) })} />
                  <button type="button" aria-label={`Remove ${what}`} onClick={() => set({ lines: b.lines.filter((_, j) => j !== i) })} className="inline-control grid size-9 place-items-center rounded-full text-[#14151F]/70 hover:bg-[#14151F]/5 hover:text-[#A12444] sm:order-5"><Trash2 className="size-4" /></button>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => set({ lines: [...b.lines, { kind: "other", name: "", qty: 1, rate: 0 }] })} className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#14151F]/15 px-3 py-1.5 text-sm font-semibold"><Plus className="size-4" />Add charge</button>
        </div>

        <div className="grid gap-3 border-t border-[#14151F]/10 pt-4 sm:grid-cols-2">
          {b.registered ? <>
            <label className={label}>GST on food<select className={`${field} mt-1`} value={b.foodGst} onChange={(e) => set({ foodGst: Number(e.target.value) as 5 | 18 })}><option value={5}>5% (most hotels)</option><option value={18}>18% (specified premises)</option></select></label>
            <label className={label}>GST on other charges<select className={`${field} mt-1`} value={b.otherGst} onChange={(e) => set({ otherGst: Number(e.target.value) as 0 | 5 | 18 })}><option value={18}>18%</option><option value={5}>5%</option><option value={0}>No GST</option></select></label>
          </> : null}
          <label className={label}>Discount on everything (%)<input type="number" min={0} max={100} step="any" inputMode="decimal" className={`${field} mt-1`} value={b.discountPct || ""} onChange={(e) => set({ discountPct: Number(e.target.value) })} /></label>
          <label className={label}>Advance already paid (₹)<input type="number" min={0} step="any" inputMode="decimal" className={`${field} mt-1`} value={b.advance || ""} onChange={(e) => set({ advance: Number(e.target.value) })} /></label>
          <label className={`${label} sm:col-span-2`}>Message at the end<input className={`${field} mt-1`} value={b.note} onChange={(e) => set({ note: e.target.value })} /></label>
          {b.registered ? <p className="text-sm text-[#14151F]/80 sm:col-span-2">The room&apos;s GST is picked for you: 5% up to ₹7,500 a night after discount, 18% above that.</p> : null}
        </div>

        {checks.length ? <div role="status" className="rounded-xl border border-[#a65a00]/50 bg-[#a65a00]/10 p-3 text-sm"><p className="font-bold">Before you give this to a guest</p><ul className="mt-1 space-y-1">{checks.map((c) => <li key={c}>{c}</li>)}</ul></div> : null}

        <div className="border-t border-[#14151F]/10 pt-4">
          <SlipPreview html={stayHtml(b, paper)} paper={paper} onPaper={setPaper} title="Your hotel bill" papers={["a4", "a5", "80"]} />
          <button type="button" onClick={() => set({ billNo: nextNumber(b.billNo), guest: "", guestGstin: "", room: "", checkIn: "", checkOut: "", advance: 0, discountPct: 0, lines: [{ kind: "room", name: "", qty: 1, rate: 0 }] })} className="mt-3 w-full rounded-full border border-[#14151F]/20 px-5 py-2.5 text-sm font-bold">Start the next bill ({nextNumber(b.billNo)})</button>
        </div>
      </section>

      <h2>What to write on a hotel bill</h2>
      <ul>
        <li><strong>Your hotel:</strong> name, address, GSTIN, and your FSSAI number if the bill has food.</li>
        <li><strong>The bill:</strong> a number that runs in order, and the date.</li>
        <li><strong>The guest:</strong> name, room number, check-in and check-out. Add the company&apos;s name, address and GSTIN if the company is paying.</li>
        <li><strong>The charges:</strong> nights and price per night, then food, laundry or taxi on their own lines.</li>
        <li><strong>The tax:</strong> the taxable value, CGST and SGST for each rate.</li>
        <li><strong>The money:</strong> the total, the advance paid and the balance.</li>
      </ul>

      <h2>GST on a hotel bill</h2>
      <table>
        <thead><tr><th scope="col">Charge</th><th scope="col">GST</th></tr></thead>
        <tbody>
          <tr><td>Room at ₹7,500 a night or less</td><td>5%</td></tr>
          <tr><td>Room above ₹7,500 a night</td><td>18%</td></tr>
          <tr><td>Food in most hotels</td><td>5%</td></tr>
          <tr><td>Food in a hotel that is “specified premises”</td><td>18%</td></tr>
        </tbody>
      </table>
      <p>For laundry, taxi and other services, ask your CA which rate fits. An extra bed is part of the room&apos;s price for the night. Our <a href="/guides/gst-on-restaurant-bills">guide to GST on food</a> explains what makes a hotel “specified premises”.</p>

      <h2>A worked example</h2>
      <table>
        <thead><tr><th scope="col">Line on the bill</th><th scope="col">Amount</th></tr></thead>
        <tbody>
          <tr><td>Double room, 2 nights at ₹2,500</td><td>₹5,000.00</td></tr>
          <tr><td>Dinner</td><td>₹640.00</td></tr>
          <tr><td>Laundry</td><td>₹200.00</td></tr>
          <tr><td>CGST 2.5% + SGST 2.5% on ₹5,640</td><td>₹282.00</td></tr>
          <tr><td>CGST 9% + SGST 9% on ₹200</td><td>₹36.00</td></tr>
          <tr><td><strong>Total</strong></td><td><strong>₹6,158.00</strong></td></tr>
          <tr><td>Advance paid</td><td>−₹2,000.00</td></tr>
          <tr><td><strong>Balance to pay</strong></td><td><strong>₹4,158.00</strong></td></tr>
        </tbody>
      </table>

      <h2>Is your hotel a restaurant?</h2>
      <p>Many people call a place that serves meals a hotel. If you bill only food, use the <a href="/tools/restaurant-bill-maker">restaurant bill generator</a>. It has dishes, tables and the smaller 58 mm and 80 mm paper.</p>

      <h2>Frequently asked</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}
    </GuidePage>
  );
}
