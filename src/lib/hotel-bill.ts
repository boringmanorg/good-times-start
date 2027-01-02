/**
 * The website's free hotel bill maker (2 Jan 2027): a room stay with food and other charges on one
 * bill, each at its own GST rate. Pure and tested; nothing typed is sent or stored.
 *
 * Rates: rooms up to ₹7,500 a night 5%, above that 18% (Notification 15/2025-Central Tax (Rate),
 * from 22 September 2025). The price actually charged for the night decides, so a discount counts.
 * A hotel's place of supply is where the hotel stands, so the tax is always CGST + SGST.
 */
import { esc, lineBreaks, money, num, r2, slip, type PaperWidth } from "./slip-maker";

export const ROOM_LIMIT = 7500;
export type ChargeKind = "room" | "food" | "other";
export interface StayLine { kind: ChargeKind; name: string; qty: number; rate: number }
export interface StayInput {
  name: string; address: string; phone: string; gstin: string; fssai: string; registered: boolean;
  billNo: string; date: string; guest: string; guestGstin: string; room: string; checkIn: string; checkOut: string;
  lines: StayLine[]; discountPct: number; foodGst: 5 | 18; otherGst: 0 | 5 | 18; advance: number; note: string;
}

export const roomGst = (perNight: number): 5 | 18 => (perNight > ROOM_LIMIT ? 18 : 5);
const offer = (pct: number) => 1 - Math.min(100, num(pct)) / 100;

export function lineGst(l: StayLine, b: Pick<StayInput, "registered" | "discountPct" | "foodGst" | "otherGst">): number {
  if (!b.registered) return 0;
  return l.kind === "room" ? roomGst(r2(num(l.rate) * offer(b.discountPct))) : l.kind === "food" ? b.foodGst : b.otherGst;
}

export function stayTotals(b: Pick<StayInput, "lines" | "registered" | "discountPct" | "foodGst" | "otherGst" | "advance">) {
  const subtotal = r2(b.lines.reduce((s, l) => s + r2(num(l.qty) * num(l.rate)), 0));
  const byRate = new Map<number, number>();
  for (const l of b.lines) {
    const value = num(l.qty) * num(l.rate) * offer(b.discountPct);
    if (value) byRate.set(lineGst(l, b), (byRate.get(lineGst(l, b)) ?? 0) + value);
  }
  const taxes = [...byRate].sort((x, y) => x[0] - y[0]).map(([pct, v]) => ({ pct, taxable: r2(v), half: r2((r2(v) * pct) / 200) }));
  const taxable = r2(taxes.reduce((s, t) => s + t.taxable, 0));
  const exact = r2(taxable + taxes.reduce((s, t) => s + t.half * 2, 0));
  const total = Math.round(exact);
  const advance = r2(num(b.advance));
  return { subtotal, discount: r2(subtotal - taxable), taxable, taxes, roundOff: r2(total - exact), total, advance, balance: r2(total - advance) };
}

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function stayChecks(b: StayInput): string[] {
  const out: string[] = [];
  const own = b.gstin.trim().toUpperCase(), theirs = b.guestGstin.trim().toUpperCase();
  if (b.registered && !own) out.push("Add your GSTIN: a GST bill needs it.");
  if (own && !GSTIN.test(own)) out.push("Your GSTIN doesn't look right: it has 15 characters, like 22AAAAA0000A1Z5.");
  if (theirs && !GSTIN.test(theirs)) out.push("The guest company's GSTIN doesn't look right: it has 15 characters.");
  if (!b.guest.trim()) out.push("Add the guest's name.");
  if (!b.billNo.trim()) out.push("Add a bill number. Numbers must run in order.");
  else if (b.registered && !/^[A-Za-z0-9/-]{1,16}$/.test(b.billNo.trim())) out.push("A GST bill number can have up to 16 letters, numbers, - or /.");
  if (b.lines.some((l) => l.kind === "food" && num(l.qty) * num(l.rate)) && !/^\d{14}$/.test(b.fssai.trim())) out.push("There is food on this bill: add your 14-digit FSSAI number.");
  return out;
}

export function stayHtml(b: StayInput, paper: PaperWidth): string {
  const t = stayTotals(b);
  const heading = b.registered ? "TAX INVOICE" : "BILL";
  const row = (k: string, v: string, cls = "") => `<div class="r ${cls}"><span>${k}</span><span>${v}</span></div>`;
  const said = (k: string, v: string) => (v.trim() ? `<p>${k}: ${esc(v.trim())}</p>` : "");
  const lines = b.lines.filter((l) => l.name.trim() || num(l.qty) * num(l.rate));
  return slip(paper, `${heading} ${b.billNo}`, [
    `<h1>${esc(b.name.trim() || "Your hotel")}</h1>`,
    b.address.trim() ? `<p class="c">${lineBreaks(b.address)}</p>` : "",
    b.phone.trim() ? `<p class="c">Phone: ${esc(b.phone.trim())}</p>` : "",
    b.registered && b.gstin.trim() ? `<p class="c">GSTIN: ${esc(b.gstin.trim().toUpperCase())}</p>` : "",
    b.fssai.trim() ? `<p class="c">FSSAI: ${esc(b.fssai.trim())}</p>` : "",
    `<hr><p class="c b">${heading}</p>`,
    row(`Bill no: ${esc(b.billNo.trim() || "-")}`, esc(b.date.trim())),
    said("Guest", b.guest), said("Guest GSTIN", b.guestGstin.toUpperCase()), said("Room", b.room), said("Check-in", b.checkIn), said("Check-out", b.checkOut),
    `<hr><table><thead><tr><th>Details</th><th class="n">Qty</th><th class="n">Rate</th>${b.registered ? `<th class="n">GST</th>` : ""}<th class="n">Amount</th></tr></thead><tbody>`,
    ...lines.map((l) => `<tr><td>${esc(l.name.trim() || "Charge")}</td><td class="n">${num(l.qty)}</td><td class="n">${money(num(l.rate))}</td>${b.registered ? `<td class="n">${lineGst(l, b)}%</td>` : ""}<td class="n">${money(r2(num(l.qty) * num(l.rate)))}</td></tr>`),
    `</tbody></table><hr>`,
    row("Subtotal", money(t.subtotal)),
    t.discount ? row(`Discount ${num(b.discountPct)}%`, `-${money(t.discount)}`) : "",
    ...(b.registered ? t.taxes.filter((x) => x.pct).map((x) => row(`Taxable value at ${x.pct}%`, money(x.taxable)) + row(`CGST ${x.pct / 2}%`, money(x.half)) + row(`SGST ${x.pct / 2}%`, money(x.half))) : []),
    t.roundOff ? row("Round-off", `${t.roundOff > 0 ? "+" : "-"}${money(Math.abs(t.roundOff))}`) : "",
    `<hr>${row("Total", `Rs. ${money(t.total)}`, "t")}`,
    t.advance ? row("Advance paid", `-${money(t.advance)}`) + row(t.balance < 0 ? "To return to guest" : "Balance to pay", `Rs. ${money(Math.abs(t.balance))}`, "b") : "",
    b.note.trim() ? `<hr><p class="c">${lineBreaks(b.note)}</p>` : "",
    `<p class="m">Made with the free hotel bill maker at posbyxtsy.club</p>`,
  ].join(""));
}
