/**
 * The day's closing report as a WhatsApp message (owner, 31 Dec 2026): sales, discounts,
 * complimentary, cancelled and edited bills. One overall sales amount; no cash/UPI split.
 * Guests' names and numbers are never in it. Pure; tested.
 */
import type { Amendment } from "./bill-amend-logic";
import { itemChangeText } from "./bill-amend-logic";
import type { Range } from "./report-logic";
import type { Order } from "./types";

const rs = (n: number) => `₹${(Math.round(n * 100) / 100).toLocaleString("en-IN")}`;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** Free text typed by staff: one line, and no * _ ~ ` that WhatsApp would read as formatting. */
const plain = (s: string | undefined, max = 80) => { const t = (s ?? "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const sum = (list: Order[], f: (o: Order) => number) => list.reduce((t, o) => t + f(o), 0);
const LIST = 8;

const settledTime = (o: Order) => o.settledAt ?? o.createdAt;
const cancelledTime = (o: Order) => o.cancelledAt ?? o.settledAt ?? o.createdAt;
const isFree = (o: Order) => o.discountPct >= 100 || (o.total === 0 && o.subtotal > 0);

export interface ClosingReport {
  sales: number; bills: number; discount: number; discounted: number;
  free: Order[]; cancelled: Order[]; edited: { order: Order; change: Amendment }[]; running: Order[]; due: number;
}

export function closingReport(orders: Order[], range: Range): ClosingReport {
  const all = [...new Map(orders.map((o) => [o.uid ?? o.id ?? o.billNo, o])).values()];
  const within = (at: number) => at >= range.from && at <= range.to;
  const settled = all.filter((o) => o.status === "settled" && o.lines.length > 0 && within(settledTime(o)));
  const free = settled.filter(isFree);
  const discounted = settled.filter((o) => o.discountAmt > 0 && !isFree(o));
  return {
    sales: sum(settled, (o) => o.total), bills: settled.length,
    discount: sum(discounted, (o) => o.discountAmt), discounted: discounted.length, free,
    cancelled: all.filter((o) => o.status === "void" && o.lines.length > 0 && within(cancelledTime(o))).sort((a, b) => cancelledTime(a) - cancelledTime(b)),
    edited: all.flatMap((order) => (order.amendments ?? []).filter((a) => within(a.at)).map((change) => ({ order, change }))).sort((a, b) => a.change.at - b.change.at),
    running: all.filter((o) => o.status === "held" && o.lines.length > 0),
    due: sum(settled, (o) => o.payments.filter((p) => p.mode === "credit").reduce((t, p) => t + p.amount, 0)),
  };
}

function editText({ order, change }: ClosingReport["edited"][number]): string {
  const { from, to } = change;
  const items = from.lines && to.lines ? itemChangeText(from.lines, to.lines) : "";
  const amount = from.total !== to.total ? `${rs(from.total)} → ${rs(to.total)}` : `${rs(to.total)}, amount unchanged`;
  return `• ${order.billNo}: ${amount}${items ? ` (${plain(items, 120)})` : ""}. ${plain(change.reason)} – ${plain(change.by, 30)}`;
}

const listed = <T,>(rows: T[], line: (r: T) => string): string[] => [...rows.slice(0, LIST).map(line), ...(rows.length > LIST ? [`• and ${rows.length - LIST} more in the app`] : [])];

/** `live`: the day isn't over, so running bills are shown and the time is stated. */
export function closingText(r: ClosingReport, info: { restaurant: string; day: string; now?: number; live?: boolean }): string {
  const at = info.live && info.now ? new Date(info.now).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";
  const nothing = !r.free.length && !r.cancelled.length && !r.edited.length;
  return [
    `*${plain(info.restaurant) || "Restaurant"}: closing report*`,
    `${info.day}${at ? `, as of ${at}` : ""}`, "",
    `*Sales: ${rs(r.sales)}* (${plural(r.bills, "bill")})`,
    `Discounts: ${rs(r.discount)}${r.discounted ? ` on ${plural(r.discounted, "bill")}` : ""}`,
    ...(r.due > 0 ? [`Still to collect (due): ${rs(r.due)}`] : []),
    ...(info.live ? [`Running now: ${r.running.length ? `${plural(r.running.length, "bill")}, ${rs(sum(r.running, (o) => o.total))}` : "none"}`] : []),
    ...(r.free.length ? ["", `*Complimentary (NC): ${r.free.length}*, worth ${rs(sum(r.free, (o) => o.subtotal))}`, ...listed(r.free, (o) => `• ${o.billNo || "No number"}: ${rs(o.subtotal)} – ${plain(o.closedBy, 30) || "not recorded"}`)] : []),
    ...(r.cancelled.length ? ["", `*Cancelled bills: ${r.cancelled.length}*, worth ${rs(sum(r.cancelled, (o) => o.total))}`,
      ...listed(r.cancelled, (o) => `• ${o.billNo || "No number"}: ${rs(o.total)}. ${plain(o.voidReason) || "No reason written"} – ${plain(o.closedBy, 30) || "not recorded"}`)] : []),
    ...(r.edited.length ? ["", `*Edited after settling: ${r.edited.length}*`, ...listed(r.edited, editText)] : []),
    ...(nothing ? ["", "No complimentary, cancelled or edited bills."] : []),
  ].join("\n");
}
