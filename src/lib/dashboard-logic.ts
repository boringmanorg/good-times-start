/** Owner dashboard: business overview and live status, computed from this device's bills. Pure functions. */
import type { Kot, Order, OrderType, PaymentMode, StockEntry } from "./types";
import { counts } from "./purchase-logic";
import { paymentLabel, salesSummary, type Range } from "./report-logic";
import { businessDayStart as dayStart, businessMonthStart, entryDayAt, nextBusinessDay, DAY_OPENS_HOUR } from "./business-day";

const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

export type Preset = "today" | "yesterday" | "thisWeek" | "lastWeek" | "last15" | "thisMonth" | "lastMonth";
export const PRESET_LABELS: Record<Preset, string> = {
  today: "Today", yesterday: "Yesterday", thisWeek: "This week", lastWeek: "Last week", last15: "Last 15 days", thisMonth: "This month", lastMonth: "Last month",
};

/**
 * Weeks start on Monday, as on Indian calendars. Days are business days (6 am to 6 am, see
 * business-day.ts), so a bill paid at 12:30 am counts in the day it belongs to. Ranges end at
 * the opening of the day after.
 */
export function dashboardRange(preset: Preset, now = Date.now()): Range {
  const today = dayStart(now);
  const tomorrow = nextBusinessDay(today);
  const d = new Date(today);
  const weekStart = dayStart(today - ((d.getDay() + 6) % 7) * DAY + 3_600_000);
  const monthStart = businessMonthStart(now);
  switch (preset) {
    case "today": return { from: today, to: tomorrow };
    case "yesterday": return { from: dayStart(today - 3_600_000), to: today };
    case "thisWeek": return { from: weekStart, to: tomorrow };
    case "lastWeek": return { from: dayStart(weekStart - 7 * DAY + 3_600_000), to: weekStart };
    case "last15": return { from: dayStart(today - 14 * DAY + 3_600_000), to: tomorrow };
    case "thisMonth": return { from: monthStart, to: tomorrow };
    case "lastMonth": return { from: new Date(d.getFullYear(), d.getMonth() - 1, 1, DAY_OPENS_HOUR).getTime(), to: monthStart };
  }
}

/** Order types grouped the way owners talk about them. */
export const CHANNELS: { key: string; label: string; types: OrderType[] }[] = [
  { key: "dine", label: "Dine-in", types: ["dine-in"] },
  { key: "pickup", label: "Takeaway", types: ["takeaway"] },
  { key: "delivery", label: "Delivery", types: ["delivery"] },
  { key: "aggregator", label: "Swiggy & Zomato", types: ["swiggy", "zomato"] },
];

export interface Overview {
  net: number;
  bills: number;
  average: number;
  purchases: number;
  channels: { key: string; label: string; net: number; bills: number; share: number }[];
  leakage: { cancelledBills: number; cancelledValue: number; cancelledKots: number; discountedBills: number; complimentaryBills: number; dueBills: number; dueValue: number };
  discounts: { total: number; pos: number; guest: number };
  taxes: { cgst: number; sgst: number; total: number };
  breakup: { pos: number; guest: number };
  payments: { mode: string; label: string; amount: number; share: number }[];
}

export function businessOverview(orders: Order[], kots: Kot[], stock: StockEntry[], range: Range): Overview {
  const within = <T extends { createdAt: number }>(rows: T[]) => rows.filter((r) => r.createdAt >= range.from && r.createdAt < range.to);
  const inRange = orders.filter((o) => (o.settledAt ?? o.createdAt) >= range.from && (o.settledAt ?? o.createdAt) < range.to);
  const s = salesSummary(inRange);
  const settled = inRange.filter((o) => o.status === "settled");
  const guest = settled.filter((o) => o.source === "qr" || o.source === "online");
  const sum = (rows: Order[], pick: (o: Order) => number) => r2(rows.reduce((t, o) => t + pick(o), 0));
  const channels = CHANNELS.map((c) => {
    const rows = settled.filter((o) => c.types.includes(o.orderType));
    const net = sum(rows, (o) => o.total);
    return { key: c.key, label: c.label, net, bills: rows.length, share: s.net ? net / s.net : 0 };
  }).filter((c) => c.key !== "aggregator" || c.bills > 0); // no Swiggy & Zomato tile without such bills (owner, 10 Dec 2026)
  const dues = settled.filter((o) => o.payments.some((p) => p.mode === "credit"));
  const payments = (Object.entries(s.byPayment) as [PaymentMode, number][])
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([mode, amount]) => ({ mode, label: paymentLabel(mode), amount, share: s.net ? amount / s.net : 0 }));
  const purchases = r2(stock.filter((e) => e.type === "purchase" && counts(e) && entryDayAt(e.at) >= range.from && entryDayAt(e.at) < range.to)
    .reduce((t, e) => t + e.items.reduce((u, i) => u + i.qty * (i.unitCost ?? 0), 0), 0));
  return {
    net: s.net,
    bills: s.bills,
    average: s.average,
    purchases,
    channels,
    leakage: {
      cancelledBills: s.voids,
      cancelledValue: s.voidValue,
      cancelledKots: within(kots).filter((k) => k.kind === "cancel").length,
      discountedBills: settled.filter((o) => o.discountAmt > 0 && o.discountPct < 100).length,
      complimentaryBills: settled.filter((o) => o.lines.length > 0 && (o.discountPct >= 100 || (o.total === 0 && o.subtotal > 0))).length,
      dueBills: dues.length,
      dueValue: r2(dues.reduce((t, o) => t + o.payments.filter((p) => p.mode === "credit").reduce((u, p) => u + p.amount, 0), 0)),
    },
    discounts: { total: s.discounts, pos: r2(s.discounts - sum(guest, (o) => o.discountAmt)), guest: sum(guest, (o) => o.discountAmt) },
    taxes: { cgst: s.cgst, sgst: s.sgst, total: r2(s.cgst + s.sgst) },
    breakup: { pos: r2(s.net - sum(guest, (o) => o.total)), guest: sum(guest, (o) => o.total) },
    payments,
  };
}

export interface LiveCard {
  key: string;
  title: string;
  kind: "table" | "pickup";
  since: number;
  guestName?: string;
  guestPhone?: string;
  lines: { name: string; qty: number }[];
  total: number;
  billNo: string;
  /** KOT submissions for this bill, newest first, so the last ordered items show on top. */
  kots: LiveKot[];
  lastAt: number;
}

export interface LiveKot { key: string; at: number; kotNo: string; cancel: boolean; lines: { name: string; qty: number }[] }

/** Groups a bill's KOT tickets by submission (station splits merged), newest first. */
export function liveKots(kots: Kot[]): LiveKot[] {
  const groups = new Map<string, LiveKot>();
  for (const k of kots) {
    const cancel = k.kind === "cancel";
    const key = `${k.submissionId ?? k.uid ?? k.id}${cancel ? ":c" : ""}`;
    const g = groups.get(key) ?? { key, at: k.createdAt, kotNo: k.kotNo ?? "", cancel, lines: [] };
    g.at = Math.min(g.at, k.createdAt);
    if (!g.kotNo && k.kotNo) g.kotNo = k.kotNo;
    for (const l of k.lines) {
      const row = g.lines.find((x) => x.name === l.name);
      if (row) row.qty += l.qty; else g.lines.push({ name: l.name, qty: l.qty });
    }
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.at - a.at);
}

/** Running (held) bills as cards, most recently ordered first, with KOTs grouped newest first. */
export function liveStatus(orders: Order[], kots: Kot[] = []): { cards: LiveCard[]; total: number } {
  const byOrder = new Map<string, Kot[]>();
  for (const k of kots) { const key = k.orderUid ?? `#${k.orderId}`; byOrder.set(key, [...(byOrder.get(key) ?? []), k]); }
  const cards = orders.filter((o) => o.status === "held" && o.lines.length > 0).map((o): LiveCard => {
    const groups = liveKots([...(o.uid ? byOrder.get(o.uid) ?? [] : []), ...(o.id !== undefined ? (byOrder.get(`#${o.id}`) ?? []).filter((k) => !k.orderUid) : [])]);
    const qty = new Map<string, number>();
    for (const l of o.lines) qty.set(l.name, (qty.get(l.name) ?? 0) + l.qty);
    const pickupName = o.guestCodes?.[0] ? `${o.guestCodes[0]}${o.customer?.name ? ` ${o.customer.name}` : ""}` : o.customer?.name;
    return {
      key: o.uid ?? o.billNo,
      title: o.tableId ? `${o.tableLabel ?? o.tableId}${o.source === "qr" ? " · QR bill" : ""}` : pickupName ?? (o.orderType === "takeaway" ? "Takeaway" : o.orderType === "delivery" ? "Delivery" : o.orderType),
      kind: o.tableId ? "table" : "pickup",
      since: o.createdAt,
      ...(o.customer?.name ? { guestName: o.customer.name } : {}),
      ...(o.customer?.phone ? { guestPhone: o.customer.phone } : {}),
      lines: [...qty.entries()].map(([name, n]) => ({ name, qty: n })),
      total: o.total,
      billNo: o.billNo,
      kots: groups,
      lastAt: groups[0]?.at ?? o.createdAt,
    };
  }).sort((a, b) => b.lastAt - a.lastAt);
  return { cards, total: r2(cards.reduce((t, c) => t + c.total, 0)) };
}

/** Net sales for each day of the range, including days with none. */
export function salesByDay(orders: Order[], range: Range): { day: number; net: number; bills: number }[] {
  const out: { day: number; net: number; bills: number }[] = [];
  for (let d = dayStart(range.from); d < range.to; d = nextBusinessDay(d)) out.push({ day: d, net: 0, bills: 0 });
  const index = new Map(out.map((r, i) => [r.day, i]));
  for (const o of orders) {
    const at = o.settledAt ?? o.createdAt;
    if (o.status !== "settled" || at < range.from || at >= range.to) continue;
    const row = out[index.get(dayStart(at)) ?? -1];
    if (row) { row.net = r2(row.net + o.total); row.bills += 1; }
  }
  return out;
}

/** "Today, 9:42 am" · "Yesterday, 10:13 pm" · "15 Nov, 7:01 pm" — KOT times on Live status carry their day. */
export function kotWhen(at: number, now = Date.now()): string {
  const time = new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const day = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const diff = Math.round((day(now) - day(at)) / 86_400_000);
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Yesterday, ${time}`;
  const d = new Date(at);
  return `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" as const }) })}, ${time}`;
}
