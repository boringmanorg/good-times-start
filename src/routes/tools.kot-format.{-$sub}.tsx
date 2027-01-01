import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import { GuidePage } from "@/components/site/GuidePage";
import { SlipPreview } from "@/components/site/SlipPreview";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { kotHtml, nextNumber, type KotInput, type KotLine, type PaperWidth } from "@/lib/slip-maker";

/* Free tool (1 Jan 2027): a kitchen order ticket to print, plus blank tickets as an Excel file. "What is a KOT" stays with the guide. */
const FILE = "/downloads/kot-format.xlsx";
const FAQ = [
  { q: "What size is a KOT?", a: "Most kitchen printers use a roll 80 mm wide (also called 3 inch). Small ones use 58 mm (2 inch). Handwritten KOT pads can be any size that clips to the pass." },
  { q: "Should prices be on a KOT?", a: "No. The kitchen needs the dish, the quantity, the table and any note. Prices and GST belong on the bill." },
  { q: "How should KOTs be numbered?", a: "In order, with no number used twice in a day. A missing number then shows at once that a ticket was lost." },
  { q: "How many copies of a handwritten KOT do I need?", a: "Two is enough for most places: one for the kitchen and one for the counter, so the bill is made from the same list." },
];

export const Route = createFileRoute("/tools/kot-format/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/tools/kot-format", title: "KOT format: free KOT maker, print or download in Excel", description: "Make a kitchen order ticket and print it on 58 mm or 80 mm paper, or download a blank KOT format in Excel, six tickets to an A4 page. Free.", type: "WebApplication", modified: "2027-01-01", faq: FAQ }),
  component: KotMaker,
});

const START: KotInput = {
  outlet: "", station: "Tandoor", kotNo: "41", date: "", table: "Table 6", waiter: "",
  lines: [{ name: "Paneer tikka", qty: 2, note: "less spicy" }, { name: "Butter naan", qty: 4, note: "" }],
};
const field = "w-full rounded-lg border border-[#958a78] bg-white px-2.5 py-2 text-sm font-normal tabular-nums";
const now = () => new Date().toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

function KotMaker() {
  const [k, setK] = useState<KotInput>(START);
  const [paper, setPaper] = useState<PaperWidth>("80");
  const set = (patch: Partial<KotInput>) => setK((x) => ({ ...x, ...patch }));
  const line = (i: number, patch: Partial<KotLine>) => set({ lines: k.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  // The time belongs to the visitor's clock, so it is filled in after the page opens.
  useEffect(() => { setK((x) => (x.date ? x : { ...x, date: now() })); }, []);
  const text = (key: "outlet" | "station" | "kotNo" | "date" | "table" | "waiter", name: string) => (
    <label className="block text-sm font-semibold">{name}<input className={`${field} mt-1`} value={k[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>
  );

  return (
    <GuidePage
      eyebrow="Free tool"
      title="KOT format and KOT maker"
      checked="1 January 2027"
      answer={<><strong>A KOT carries six things: ticket number, table, time, kitchen station, dishes with quantities, and notes.</strong> Fill them in below and print the ticket on 58 mm or 80 mm paper. For writing by hand, <a href={FILE} download className="font-semibold text-primary underline underline-offset-4">download the blank KOT format in Excel</a>, six tickets to an A4 page.</>}
      related={[{ href: "/guides/what-is-a-kot", label: "What is a KOT? Meaning, and KOT vs bill" }, { href: "/tools/restaurant-bill-maker", label: "Restaurant bill maker with GST" }, { href: "/restaurant-billing-app", label: "Restaurant billing app: orders from waiters' phones" }]}
    >
      <section aria-label="KOT maker" className="not-prose space-y-6 rounded-2xl border border-[#14151F]/10 bg-white p-4 text-[#14151F] sm:p-5">
        <div className="grid grid-cols-2 gap-3">
          {text("kotNo", "KOT number")}
          {text("table", "Table")}
          {text("station", "Kitchen station")}
          {text("date", "Date and time")}
          {text("waiter", "Order by (optional)")}
          {text("outlet", "Restaurant (optional)")}
        </div>
        <div className="border-t border-[#14151F]/10 pt-4">
          <p className="text-sm font-semibold">Dishes: quantity, name and note for the kitchen</p>
          <ul className="mt-2 space-y-3 sm:space-y-2">
            {k.lines.map((l, i) => (
              <li key={i} className="!ml-0 !list-none grid grid-cols-[3.5rem_minmax(0,1fr)_2.25rem] items-center gap-2 sm:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,0.8fr)_2.25rem]">
                <input aria-label={`Quantity of ${l.name || `dish ${i + 1}`}`} type="number" min={1} inputMode="numeric" className={field} value={l.qty || ""} onChange={(e) => line(i, { qty: Number(e.target.value) })} />
                <input aria-label={`Dish ${i + 1}`} placeholder="Dish" className={field} value={l.name} onChange={(e) => line(i, { name: e.target.value })} />
                <input aria-label={`Note for ${l.name || `dish ${i + 1}`}`} placeholder="Note, such as no onion" className={`${field} order-last col-span-3 sm:order-none sm:col-span-1`} value={l.note} onChange={(e) => line(i, { note: e.target.value })} />
                <button type="button" aria-label={`Remove ${l.name || `dish ${i + 1}`}`} onClick={() => set({ lines: k.lines.filter((_, j) => j !== i) })} className="inline-control grid size-9 place-items-center rounded-full text-[#14151F]/70 hover:bg-[#14151F]/5 hover:text-[#A12444]"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => set({ lines: [...k.lines, { name: "", qty: 1, note: "" }] })} className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#14151F]/15 px-3 py-1.5 text-sm font-semibold"><Plus className="size-4" />Add dish</button>
        </div>
        <div className="border-t border-[#14151F]/10 pt-4">
          <SlipPreview html={kotHtml(k, paper)} paper={paper} onPaper={setPaper} title="Your KOT" />
          <button type="button" onClick={() => set({ kotNo: nextNumber(k.kotNo), date: now(), table: "", lines: [{ name: "", qty: 1, note: "" }] })} className="mt-3 w-full rounded-full border border-[#14151F]/20 px-5 py-2.5 text-sm font-bold">Start the next KOT ({nextNumber(k.kotNo)})</button>
        </div>
      </section>

      <h2>Blank KOT format to print</h2>
      <p>The file holds six blank tickets on one A4 page, each with space for the number, table, time, station and 12 dishes. Print it, cut it and keep it at the counter. It is also a good back-up for a day when the power or the printer fails.</p>
      <p><a href={FILE} download className="inline-flex items-center gap-2 font-semibold"><Download className="size-4" />Download the KOT format (.xlsx)</a></p>

      <h2>58 mm or 80 mm paper?</h2>
      <table>
        <thead><tr><th scope="col"></th><th scope="col">58 mm (2 inch)</th><th scope="col">80 mm (3 inch)</th></tr></thead>
        <tbody>
          <tr><th scope="row">Printed width</th><td>About 48 mm</td><td>About 72 mm</td></tr>
          <tr><th scope="row">Suits</th><td>Stalls, cafés, short menus</td><td>Full kitchens, long dish names and notes</td></tr>
          <tr><th scope="row">Reading from a distance</th><td>Harder</td><td>Easier</td></tr>
        </tbody>
      </table>

      <h2>Four habits that stop mistakes</h2>
      <ol>
        <li><strong>One ticket for each station.</strong> The tandoor shouldn&apos;t have to look for its dishes among the drinks.</li>
        <li><strong>A new ticket for every extra order.</strong> Writing on the old one gets a dish cooked twice, or not at all.</li>
        <li><strong>Cancel in writing.</strong> Send a ticket that says what was cancelled and who allowed it.</li>
        <li><strong>Match KOTs with bills at closing.</strong> A KOT with no bill is food nobody paid for.</li>
      </ol>

      <h2>Frequently asked</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}

      <h2>When paper slows you down</h2>
      <p>With <a href="/restaurant-billing-app">XTSY™ POS</a> the waiter sends the order from a phone, each station gets its own numbered ticket, and the bill is made from those tickets, so the two always match.</p>
    </GuidePage>
  );
}
