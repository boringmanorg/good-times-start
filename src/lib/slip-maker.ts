/**
 * The website's free bill maker and KOT maker (1 Jan 2027): the sums and the printable slip.
 * Pure and tested. Everything happens in the visitor's browser; nothing is sent or stored.
 */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const num = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export type PaperWidth = "58" | "80" | "a5" | "a4";
/** 5% and 18% are tax invoices; a composition outlet issues a bill of supply; "none" is an outlet not registered for GST. */
export type GstMode = "5" | "18" | "composition" | "none";

export interface BillLine { name: string; qty: number; rate: number }
export interface BillInput {
  name: string; address: string; phone: string; gstin: string; fssai: string;
  billNo: string; date: string; table: string; lines: BillLine[];
  discountPct: number; gst: GstMode; inclusive: boolean; note: string;
}

export function billTotals(b: Pick<BillInput, "lines" | "discountPct" | "gst" | "inclusive">) {
  const subtotal = r2(b.lines.reduce((s, l) => s + r2(num(l.qty) * num(l.rate)), 0));
  const discount = r2((subtotal * Math.min(100, num(b.discountPct))) / 100);
  const after = r2(subtotal - discount);
  const pct = b.gst === "5" ? 5 : b.gst === "18" ? 18 : 0;
  const taxable = pct && b.inclusive ? r2(after / (1 + pct / 100)) : after;
  const half = pct ? (b.inclusive ? r2((after - taxable) / 2) : r2((taxable * pct) / 200)) : 0;
  const exact = r2(taxable + half * 2);
  const total = Math.round(exact);
  return { subtotal, discount, taxable, pct, cgst: half, sgst: half, roundOff: r2(total - exact), total };
}

/** What is worth checking before the bill is printed. */
export function billChecks(b: BillInput): string[] {
  const out: string[] = [];
  const gstin = b.gstin.trim().toUpperCase();
  if (b.gst !== "none" && !gstin) out.push("Add your GSTIN: a GST bill or a bill of supply needs it.");
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) out.push("The GSTIN doesn't look right: it has 15 characters, like 22AAAAA0000A1Z5.");
  if (b.gst === "none" && gstin) out.push("You entered a GSTIN but chose “not registered”. Pick the rate you charge.");
  if (!b.fssai.trim()) out.push("Add your 14-digit FSSAI number: food bills must carry it.");
  else if (!/^\d{14}$/.test(b.fssai.trim())) out.push("The FSSAI number has 14 digits.");
  if (!b.billNo.trim()) out.push("Add a bill number. Numbers must run in order.");
  else if (b.gst !== "none" && !/^[A-Za-z0-9/-]{1,16}$/.test(b.billNo.trim())) out.push("A GST bill number can have up to 16 letters, numbers, - or /.");
  return out;
}

/** "TAB/0009" → "TAB/0010"; a number without digits stays as it is. */
export const nextNumber = (n: string) => n.replace(/(\d+)(?!.*\d)/, (d) => String(Number(d) + 1).padStart(d.length, "0"));

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WIDTH: Record<PaperWidth, string> = { "58": "48mm", "80": "72mm", a5: "128mm", a4: "180mm" };
const PAGE: Record<PaperWidth, string> = { "58": "58mm", "80": "80mm", a5: "148mm", a4: "210mm" };
export const pageWidth = (p: PaperWidth) => PAGE[p];

export function slip(paper: PaperWidth, title: string, body: string) {
  const size = paper === "58" ? 10.5 : paper === "80" ? 12 : 13.5;
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:${paper === "a4" ? "210mm 297mm" : paper === "a5" ? "148mm 210mm" : `${PAGE[paper]} 200mm`};margin:0}
*{box-sizing:border-box}body{margin:0;background:#ffffff;color:#000000;font:${size}px/1.4 Arial,Helvetica,sans-serif}
.s{width:${WIDTH[paper]};margin:0 auto;padding:${paper === "a5" || paper === "a4" ? "10mm 0" : "3mm 0"}}
.c{text-align:center}.b{font-weight:700}h1{margin:0;font-size:1.45em;line-height:1.2;text-align:center;overflow-wrap:anywhere}
p{margin:0;overflow-wrap:anywhere}hr{border:0;border-top:1px dashed #000000;margin:.55em 0}
.r{display:flex;justify-content:space-between;gap:.8em}.r>*:first-child{min-width:0;overflow-wrap:anywhere}.r>*:last-child{text-align:right;white-space:nowrap}
table{width:100%;border-collapse:collapse}td,th{padding:.16em 0;vertical-align:top;text-align:left;font-weight:400;overflow-wrap:anywhere}th{font-weight:700;border-bottom:1px solid #000000}
.n{text-align:right;white-space:nowrap;padding-left:.6em}.t{font-size:1.35em;font-weight:700}.m{font-size:.8em;text-align:center;margin-top:.8em}.q{font-size:1.25em;font-weight:700}
</style></head><body><div class="s">${body}</div></body></html>`;
}
export const lineBreaks = (s: string) => esc(s.trim()).replace(/\n/g, "<br>");

export function billHtml(b: BillInput, paper: PaperWidth): string {
  const t = billTotals(b);
  const heading = t.pct ? "TAX INVOICE" : b.gst === "composition" ? "BILL OF SUPPLY" : "BILL";
  const row = (k: string, v: string, cls = "") => `<div class="r ${cls}"><span>${k}</span><span>${v}</span></div>`;
  const items = b.lines.filter((l) => l.name.trim() || num(l.qty) * num(l.rate));
  return slip(paper, `${heading} ${b.billNo}`, [
    `<h1>${esc(b.name.trim() || "Your restaurant")}</h1>`,
    b.address.trim() ? `<p class="c">${lineBreaks(b.address)}</p>` : "",
    b.phone.trim() ? `<p class="c">Phone: ${esc(b.phone.trim())}</p>` : "",
    b.gstin.trim() && b.gst !== "none" ? `<p class="c">GSTIN: ${esc(b.gstin.trim().toUpperCase())}</p>` : "",
    b.fssai.trim() ? `<p class="c">FSSAI: ${esc(b.fssai.trim())}</p>` : "",
    `<hr><p class="c b">${heading}</p>`,
    b.gst === "composition" ? `<p class="c">Composition taxable person, not eligible to collect tax on supplies</p>` : "",
    row(`Bill no: ${esc(b.billNo.trim() || "-")}`, esc(b.date.trim())),
    b.table.trim() ? `<p>${esc(b.table.trim())}</p>` : "",
    `<hr><table><thead><tr><th>Item</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th></tr></thead><tbody>`,
    ...items.map((l) => `<tr><td>${esc(l.name.trim() || "Item")}</td><td class="n">${num(l.qty)}</td><td class="n">${money(num(l.rate))}</td><td class="n">${money(r2(num(l.qty) * num(l.rate)))}</td></tr>`),
    `</tbody></table><hr>`,
    row("Subtotal", money(t.subtotal)),
    t.discount ? row(`Discount ${num(b.discountPct)}%`, `-${money(t.discount)}`) : "",
    t.pct ? row("Taxable value (SAC 9963)", money(t.taxable)) + row(`CGST ${t.pct / 2}%`, money(t.cgst)) + row(`SGST ${t.pct / 2}%`, money(t.sgst)) : "",
    t.roundOff ? row("Round-off", `${t.roundOff > 0 ? "+" : "-"}${money(Math.abs(t.roundOff))}`) : "",
    `<hr>${row("Total", `Rs. ${money(t.total)}`, "t")}`,
    b.inclusive && t.pct ? `<p>Menu prices include GST.</p>` : "",
    b.note.trim() ? `<hr><p class="c">${lineBreaks(b.note)}</p>` : "",
    `<p class="m">Made with the free bill maker at posbyxtsy.club</p>`,
  ].join(""));
}

export interface KotLine { name: string; qty: number; note: string }
export interface KotInput { outlet: string; station: string; kotNo: string; date: string; table: string; waiter: string; lines: KotLine[] }

export function kotHtml(k: KotInput, paper: PaperWidth): string {
  const items = k.lines.filter((l) => l.name.trim());
  return slip(paper, `KOT ${k.kotNo}`, [
    k.outlet.trim() ? `<p class="c">${esc(k.outlet.trim())}</p>` : "",
    `<h1>KOT ${esc(k.kotNo.trim() || "-")}</h1>`,
    k.station.trim() ? `<p class="c b">${esc(k.station.trim())}</p>` : "",
    `<hr><p class="q">${esc(k.table.trim() || "Takeaway")}</p>`,
    k.date.trim() ? `<p>${esc(k.date.trim())}</p>` : "",
    k.waiter.trim() ? `<p>Order by: ${esc(k.waiter.trim())}</p>` : "",
    `<hr><table><thead><tr><th>Qty</th><th style="width:82%">Item</th></tr></thead><tbody>`,
    ...items.map((l) => `<tr><td class="q">${num(l.qty) || 1}</td><td><span class="q">${esc(l.name.trim())}</span>${l.note.trim() ? `<br>Note: ${esc(l.note.trim())}` : ""}</td></tr>`),
    `</tbody></table><hr><p>Dishes: ${items.reduce((s, l) => s + (num(l.qty) || 1), 0)}</p>`,
    `<p class="m">Made with the free KOT maker at posbyxtsy.club</p>`,
  ].join(""));
}
