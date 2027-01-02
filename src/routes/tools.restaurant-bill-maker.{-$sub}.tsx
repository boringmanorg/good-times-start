import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { GuidePage } from "@/components/site/GuidePage";
import { FormatDownloads } from "@/components/site/FormatDownloads";
import { SlipPreview } from "@/components/site/SlipPreview";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { billChecks, billHtml, nextNumber, type BillInput, type BillLine, type GstMode, type PaperWidth } from "@/lib/slip-maker";

/* Free tool (1 Jan 2027): a GST restaurant bill to print, plus the format as an Excel file. Nothing leaves the browser. */
const FILE = "/downloads/restaurant-bill-format-gst.xlsx";
const WORD = "/downloads/restaurant-bill-format-gst.docx";
const PDF = "/downloads/restaurant-bill-format-gst.pdf";
const FAQ = [
  { q: "What should a restaurant bill contain?", a: "The restaurant's name, address, GSTIN and 14-digit FSSAI number, a bill number in order, the date, each dish with quantity and rate, any discount, the taxable value, CGST and SGST shown separately, and the total to pay." },
  { q: "Is GST worked out before or after the discount?", a: "After. Take a discount given on the bill off the food total first, then work out GST on what is left." },
  { q: "How do I save the bill as a PDF?", a: "Press “Print or save as PDF” and choose “Save as PDF” in place of a printer. On a phone, use the share or save option in the print screen." },
  { q: "Can I use this bill if I am in the composition scheme?", a: "Yes. Choose “Composition scheme”. The page then makes a bill of supply, adds no GST and prints the line the rules ask for." },
  { q: "Are my bills saved on this page?", a: "No. Nothing is sent or stored, so save or print a copy of every bill for your records." },
];

export const Route = createFileRoute("/tools/restaurant-bill-maker/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/tools/restaurant-bill-maker", title: "Restaurant bill generator with GST: Word, Excel and PDF format", description: "Free restaurant bill generator: add dishes, discount and GST, then print or save a PDF. Or download the bill format in Word, Excel or PDF. No sign-up.", type: "WebApplication", modified: "2027-01-02", faq: FAQ }),
  component: BillMaker,
});

const START: BillInput = {
  name: "Your restaurant", address: "Street, city, PIN code", phone: "", gstin: "", fssai: "", billNo: "0001", date: "", table: "Table 6",
  lines: [{ name: "Paneer butter masala", qty: 2, rate: 240 }, { name: "Butter naan", qty: 4, rate: 40 }],
  discountPct: 10, gst: "5", inclusive: false, note: "Thank you. Please visit again.",
};
const MODES: [GstMode, string][] = [["5", "5% GST (most restaurants)"], ["18", "18% GST (hotel, specified premises)"], ["composition", "Composition scheme"], ["none", "Not registered for GST"]];
const field = "w-full rounded-lg border border-[#958a78] bg-white px-2.5 py-2 text-sm font-normal tabular-nums";
const label = "block text-sm font-semibold";

function BillMaker() {
  const [b, setB] = useState<BillInput>(START);
  const [paper, setPaper] = useState<PaperWidth>("80");
  const set = (patch: Partial<BillInput>) => setB((x) => ({ ...x, ...patch }));
  const line = (i: number, patch: Partial<BillLine>) => set({ lines: b.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  // Today's date belongs to the visitor's clock, so it is filled in after the page opens.
  useEffect(() => { setB((x) => (x.date ? x : { ...x, date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) })); }, []);
  const checks = billChecks(b);
  const text = (key: "name" | "phone" | "gstin" | "fssai" | "billNo" | "date" | "table", name: string) => (
    <label className={label}>{name}<input className={`${field} mt-1`} value={b[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>
  );

  return (
    <GuidePage
      eyebrow="Free tool"
      title="Restaurant bill generator with GST"
      checked="2 January 2027"
      answer={<><strong>Fill in your restaurant and the dishes, and print the bill.</strong> The discount comes off first, then GST is split into CGST and SGST, and the total is rounded to the rupee. Prefer a file? Download the restaurant bill format in <a href={FILE} download className="font-semibold text-primary underline underline-offset-4">Excel</a>, <a href={WORD} download className="font-semibold text-primary underline underline-offset-4">Word</a> or <a href={PDF} download className="font-semibold text-primary underline underline-offset-4">PDF</a>.</>}
      related={[{ href: "/tools/hotel-bill-format", label: "Hotel bill format: room, food and laundry on one bill" }, { href: "/tools/kot-format", label: "KOT format: make or print kitchen tickets" }, { href: "/guides/gst-on-restaurant-bills", label: "GST on restaurant bills: 5% or 18%?" }, { href: "/restaurant-billing-software", label: "Restaurant billing software" }]}
      sources={[
        { href: "https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html", label: "CGST Rules, rule 46: what a tax invoice must show" },
        { href: "https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule49_v1.00.html", label: "CGST Rules, rule 49: bill of supply" },
        { href: "https://taxguru.in/corporate-law/fsssai-license-requirement-deferred-1st-january-2022.html", label: "FSSAI order: licence number on food bills from 1 January 2022" },
      ]}
    >
      <section aria-label="Bill maker" className="not-prose space-y-6 rounded-2xl border border-[#14151F]/10 bg-white p-4 text-[#14151F] sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          {text("name", "Restaurant name")}
          {text("phone", "Phone (optional)")}
          <label className={`${label} sm:col-span-2`}>Address<textarea rows={2} className={`${field} mt-1`} value={b.address} onChange={(e) => set({ address: e.target.value })} /></label>
          {text("gstin", "GSTIN")}
          {text("fssai", "FSSAI number")}
          {text("billNo", "Bill number")}
          {text("date", "Date")}
          {text("table", "Table or order type")}
          <label className={label}>GST<select className={`${field} mt-1`} value={b.gst} onChange={(e) => set({ gst: e.target.value as GstMode })}>{MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        </div>

        <div className="border-t border-[#14151F]/10 pt-4">
          <p className="text-sm font-semibold">Dishes: name, quantity and price of one (₹)</p>
          <ul className="mt-2 space-y-2">
            {b.lines.map((l, i) => (
              <li key={i} className="!ml-0 !list-none grid grid-cols-[minmax(0,1fr)_3.5rem_5rem_2.25rem] items-center gap-2">
                <input aria-label={`Dish ${i + 1}`} placeholder="Dish" className={field} value={l.name} onChange={(e) => line(i, { name: e.target.value })} />
                <input aria-label={`Quantity of ${l.name || `dish ${i + 1}`}`} type="number" min={0} step="any" inputMode="decimal" className={field} value={l.qty || ""} onChange={(e) => line(i, { qty: Number(e.target.value) })} />
                <input aria-label={`Price of ${l.name || `dish ${i + 1}`}`} type="number" min={0} step="any" inputMode="decimal" className={field} value={l.rate || ""} onChange={(e) => line(i, { rate: Number(e.target.value) })} />
                <button type="button" aria-label={`Remove ${l.name || `dish ${i + 1}`}`} onClick={() => set({ lines: b.lines.filter((_, j) => j !== i) })} className="inline-control grid size-9 place-items-center rounded-full text-[#14151F]/70 hover:bg-[#14151F]/5 hover:text-[#A12444]"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => set({ lines: [...b.lines, { name: "", qty: 1, rate: 0 }] })} className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#14151F]/15 px-3 py-1.5 text-sm font-semibold"><Plus className="size-4" />Add dish</button>
        </div>

        <div className="grid gap-3 border-t border-[#14151F]/10 pt-4 sm:grid-cols-2">
          <label className={label}>Discount (%)<input type="number" min={0} max={100} step="any" inputMode="decimal" className={`${field} mt-1`} value={b.discountPct || ""} onChange={(e) => set({ discountPct: Number(e.target.value) })} /></label>
          <label className={label}>Message at the end<input className={`${field} mt-1`} value={b.note} onChange={(e) => set({ note: e.target.value })} /></label>
          {b.gst === "5" || b.gst === "18" ? <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={b.inclusive} onChange={(e) => set({ inclusive: e.target.checked })} className="size-4 accent-[#A12444]" />My menu prices already include GST</label> : null}
        </div>

        {checks.length ? <div role="status" className="rounded-xl border border-[#a65a00]/50 bg-[#a65a00]/10 p-3 text-sm"><p className="font-bold">Before you give this to a guest</p><ul className="mt-1 space-y-1">{checks.map((c) => <li key={c}>{c}</li>)}</ul></div> : null}

        <div className="border-t border-[#14151F]/10 pt-4">
          <SlipPreview html={billHtml(b, paper)} paper={paper} onPaper={setPaper} title="Your bill" />
          <button type="button" onClick={() => set({ billNo: nextNumber(b.billNo), table: "", lines: [{ name: "", qty: 1, rate: 0 }] })} className="mt-3 w-full rounded-full border border-[#14151F]/20 px-5 py-2.5 text-sm font-bold">Start the next bill ({nextNumber(b.billNo)})</button>
        </div>
      </section>

      <h2>Restaurant bill format in Word, Excel and PDF</h2>
      <p>Pick Excel if you want the sums done for you: fill in the yellow cells and the discount, CGST, SGST, round-off and total follow. Pick Word to change the design or add your logo. Pick the PDF to print blank bills and write by hand.</p>
      <FormatDownloads files={[[FILE, "Excel (.xlsx)"], [WORD, "Word (.docx)"], [PDF, "Blank PDF"]]} />

      <h2>A worked example</h2>
      <table>
        <thead><tr><th scope="col">Line on the bill</th><th scope="col">Amount</th></tr></thead>
        <tbody>
          <tr><td>2 paneer butter masala at ₹240, 4 butter naan at ₹40</td><td>₹640.00</td></tr>
          <tr><td>Discount 10%</td><td>−₹64.00</td></tr>
          <tr><td>Taxable value</td><td>₹576.00</td></tr>
          <tr><td>CGST 2.5%</td><td>₹14.40</td></tr>
          <tr><td>SGST 2.5%</td><td>₹14.40</td></tr>
          <tr><td>Round-off</td><td>+₹0.20</td></tr>
          <tr><td><strong>Guest pays</strong></td><td><strong>₹605.00</strong></td></tr>
        </tbody>
      </table>

      <h2>What a restaurant bill must show</h2>
      <ul>
        <li><strong>Your name, address and GSTIN.</strong> The GSTIN goes on if you are registered.</li>
        <li><strong>A bill number that runs in order.</strong> Under GST it can have up to 16 letters, numbers, dashes or slashes, and must not repeat in a financial year.</li>
        <li><strong>Date, dishes, quantity and value.</strong></li>
        <li><strong>Taxable value after discount, then CGST and SGST on their own lines,</strong> each with its rate.</li>
        <li><strong>Your 14-digit FSSAI licence or registration number.</strong> It has been required on food bills since 1 January 2022.</li>
      </ul>
      <p>GST law does not fix one design, so you can move things around as long as these details are there. A customer who wants the bill in a company&apos;s name needs that company&apos;s name, address and GSTIN on it too.</p>

      <h2>Frequently asked</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}

      <h2>When a format stops being enough</h2>
      <p>This page suits a few bills a day, or a day when your system is down. It keeps no record, so it can&apos;t show the day&apos;s sales or prepare GST data. <a href="/restaurant-billing-software">XTSY™ POS</a> numbers and keeps every bill, and makes it from the kitchen tickets already sent for that table.</p>
    </GuidePage>
  );
}
