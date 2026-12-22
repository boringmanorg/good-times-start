/**
 * "What stands out" on the Purchase → Spend dashboard (owner, 22 Dec 2026: "make Purchase analysis
 * more intelligent"). Each insight is worked out from the outlet's own approved purchases (and its
 * settled bills, for purchases as a share of sales), says what it costs in rupees where it can, and
 * says what to do. Pure and read-only: nothing here changes a record.
 */
import { approvalStatus, entryAmount } from "./purchase-logic";
import type { Order, StockEntry } from "./types";

export type InsightTone = "bad" | "good" | "info";
export type InsightKind = "price_rise" | "cheaper_vendor" | "unusual_bill" | "possible_duplicate" | "food_cost" | "spend_driver" | "one_vendor";
export interface PurchaseInsight {
  kind: InsightKind;
  tone: InsightTone;
  title: string;
  detail: string;
  /** Rupees at stake (extra paid, possible saving); 0 when it isn't money. */
  amount: number;
  /** What to do about it. */
  todo: string;
}

export interface InsightInput {
  entries: StockEntry[];
  suppliers: { id: string; name: string }[];
  materials: { id: string; name: string; unit: string }[];
  /** The window being looked at, and the same-length window before it. */
  from: number; to: number; beforeFrom: number; beforeTo: number;
  /** Settled bills (for purchases as a share of sales); leave out to skip that insight. */
  orders?: Order[];
  now?: number;
}

const DAY = 86_400_000;
/** Prices are compared with what was paid over this long before the window. */
export const PRICE_LOOKBACK_DAYS = 90;
/** A price this much above its usual is a rise worth saying (small moves are normal). */
export const PRICE_RISE_PCT = 8;
/** Another vendor this much cheaper for the same item is worth saying. */
export const CHEAPER_PCT = 5;
/** A bill this many times the vendor's usual bill stands out. */
export const UNUSUAL_TIMES = 2.5;
/** A vendor above this share of spend is a dependency. */
export const ONE_VENDOR_SHARE = 0.5;
/** Purchases above this share of sales are high for most restaurants (food and beverage cost). */
export const FOOD_COST_HIGH = 0.38;

const r2 = (n: number) => Math.round(n * 100) / 100;
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const pct = (n: number) => `${Math.round(n)}%`;
const day = (at: number) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

interface Line { entry: StockEntry; materialId: string; name: string; unit: string; qty: number; price: number; vendor: string; vendorKey: string; at: number }

export function purchaseInsights(input: InsightInput): PurchaseInsight[] {
  const { entries, suppliers, materials, from, to, beforeFrom, beforeTo } = input;
  const approved = entries.filter((e) => e.type === "purchase" && approvalStatus(e) === "approved");
  const vendorKey = (e: StockEntry) => e.supplierId ?? `name:${(e.supplierName ?? "").trim().toLowerCase()}`;
  const vendorName = (e: StockEntry) => e.supplierName || suppliers.find((s) => s.id === e.supplierId)?.name || "Supplier not recorded";
  const lines: Line[] = approved.flatMap((e) => e.items.filter((i) => (i.unitCost ?? 0) > 0 && Math.abs(i.qty) > 0).map((i) => {
    const m = materials.find((x) => x.id === i.materialId);
    return { entry: e, materialId: i.materialId, name: i.name ?? m?.name ?? "Deleted item", unit: i.unit ?? m?.unit ?? "pcs", qty: Math.abs(i.qty), price: i.unitCost ?? 0, vendor: vendorName(e), vendorKey: vendorKey(e), at: e.at };
  }));
  const inside = lines.filter((l) => l.at >= from && l.at < to);
  const lookback = lines.filter((l) => l.at >= from - PRICE_LOOKBACK_DAYS * DAY && l.at < from);
  const out: PurchaseInsight[] = [];

  // 1. Price rises: an item bought in the window above what it usually cost before it.
  const byItem = new Map<string, Line[]>();
  for (const l of inside) byItem.set(l.materialId, [...(byItem.get(l.materialId) ?? []), l]);
  for (const [id, now] of byItem) {
    const past = lookback.filter((l) => l.materialId === id);
    const pastQty = past.reduce((n, l) => n + l.qty, 0);
    if (pastQty <= 0) continue;
    const usual = past.reduce((n, l) => n + l.qty * l.price, 0) / pastQty;
    const qty = now.reduce((n, l) => n + l.qty, 0);
    const paid = now.reduce((n, l) => n + l.qty * l.price, 0) / qty;
    const rise = ((paid - usual) / usual) * 100;
    if (rise < PRICE_RISE_PCT) continue;
    const extra = r2((paid - usual) * qty);
    const first = now[0]!;
    out.push({
      kind: "price_rise", tone: "bad", amount: extra,
      title: `${first.name} costs ${pct(rise)} more`,
      detail: `${inr(paid)}/${first.unit} on average now, against ${inr(usual)}/${first.unit} over the ${PRICE_LOOKBACK_DAYS} days before. That's ${inr(extra)} extra on what you bought.`,
      todo: "Ask the vendor why, compare another vendor's rate, or check the dishes that use it (Brand → Dish costing).",
    });
  }

  // 2. A cheaper vendor for the same item: bought from more than one vendor in the last 90 days.
  const recent = lines.filter((l) => l.at >= to - PRICE_LOOKBACK_DAYS * DAY && l.at < to);
  for (const [id, now] of byItem) {
    const vendors = new Map<string, { name: string; latest: Line }>();
    for (const l of recent.filter((x) => x.materialId === id).sort((a, b) => a.at - b.at)) vendors.set(l.vendorKey, { name: l.vendor, latest: l });
    if (vendors.size < 2) continue;
    const cheapest = [...vendors.values()].sort((a, b) => a.latest.price - b.latest.price)[0]!;
    // What the window cost above the cheapest vendor's latest rate, on lines bought elsewhere.
    const dearer = now.filter((l) => l.vendorKey !== cheapest.latest.vendorKey && l.price > cheapest.latest.price * (1 + CHEAPER_PCT / 100));
    if (!dearer.length) continue;
    const saving = r2(dearer.reduce((n, l) => n + (l.price - cheapest.latest.price) * l.qty, 0));
    const dear = dearer.sort((a, b) => b.price - a.price)[0]!;
    out.push({
      kind: "cheaper_vendor", tone: "info", amount: saving,
      title: `${dear.name}: ${cheapest.name} was cheaper`,
      detail: `${dear.vendor} charged ${inr(dear.price)}/${dear.unit}; ${cheapest.name} charged ${inr(cheapest.latest.price)}/${dear.unit} on ${day(cheapest.latest.at)}. Buying it there would have saved about ${inr(saving)}.`,
      todo: `Ask ${dear.vendor} to match ${inr(cheapest.latest.price)}, or order it from ${cheapest.name}.`,
    });
  }

  // 3. A bill far bigger than that vendor's usual, and 4. two bills that look like the same one.
  const bills = approved.filter((e) => e.at >= from && e.at < to);
  for (const b of bills) {
    const earlier = approved.filter((e) => vendorKey(e) === vendorKey(b) && e.id !== b.id && e.at < b.at).sort((x, y) => y.at - x.at).slice(0, 10);
    if (earlier.length < 3) continue;
    const amounts = earlier.map(entryAmount).sort((x, y) => x - y);
    const median = amounts[Math.floor(amounts.length / 2)]!;
    const amount = entryAmount(b);
    if (median > 0 && amount >= UNUSUAL_TIMES * median && amount - median >= 500) {
      out.push({
        kind: "unusual_bill", tone: "bad", amount: r2(amount - median),
        title: `Big bill from ${vendorName(b)}`,
        detail: `${b.reference ? `#${b.reference}` : "A bill"} on ${day(b.at)} is ${inr(amount)}, ${Math.round((amount / median) * 10) / 10}× their usual ${inr(median)}.`,
        todo: "Check the quantities and prices against what was actually delivered.",
      });
    }
  }
  const seenPair = new Set<string>();
  for (const b of bills) {
    const twin = approved.find((e) => e.id !== b.id && vendorKey(e) === vendorKey(b) && Math.abs(e.at - b.at) <= 2 * DAY
      && Math.abs(entryAmount(e) - entryAmount(b)) < 1 && (e.reference ?? "").trim() !== (b.reference ?? "").trim());
    if (!twin) continue;
    const pair = [b.id, twin.id].sort().join("|");
    if (seenPair.has(pair)) continue;
    seenPair.add(pair);
    out.push({
      kind: "possible_duplicate", tone: "bad", amount: entryAmount(b),
      title: `Two ${inr(entryAmount(b))} bills from ${vendorName(b)}`,
      detail: `${twin.reference ? `#${twin.reference}` : "No invoice no."} on ${day(twin.at)} and ${b.reference ? `#${b.reference}` : "no invoice no."} on ${day(b.at)} have the same amount.`,
      todo: "Make sure it isn't the same delivery entered twice; delete the copy if it is.",
    });
  }

  // 5. Purchases as a share of sales, against the window before.
  if (input.orders) {
    const salesIn = (a: number, b: number) => input.orders!.filter((o) => o.status === "settled" && (o.settledAt ?? o.createdAt) >= a && (o.settledAt ?? o.createdAt) < b)
      .reduce((n, o) => n + o.total - (o.cgst ?? 0) - (o.sgst ?? 0) - (o.vat ?? 0), 0);
    const spendIn = (a: number, b: number) => entries.filter((e) => approvalStatus(e) === "approved" && e.at >= a && e.at < b && (e.type === "purchase" || (e.type === "return" && !!e.purchaseId)))
      .reduce((n, e) => n + entryAmount(e), 0);
    const sales = salesIn(from, to), spend = spendIn(from, to);
    if (sales > 0 && spend > 0) {
      const share = spend / sales;
      const beforeSales = salesIn(beforeFrom, beforeTo), beforeSpend = spendIn(beforeFrom, beforeTo);
      const before = beforeSales > 0 ? beforeSpend / beforeSales : null;
      const moved = before === null ? 0 : Math.round((share - before) * 100);
      const high = share >= FOOD_COST_HIGH;
      out.push({
        kind: "food_cost", tone: high || moved >= 5 ? "bad" : moved <= -5 ? "good" : "info", amount: 0,
        title: `Purchases are ${pct(share * 100)} of sales`,
        detail: `${inr(spend)} bought against ${inr(sales)} sold (before tax)${before === null ? "" : `, ${moved === 0 ? "the same as" : `${moved > 0 ? "up" : "down"} ${Math.abs(moved)} points from`} ${pct(before * 100)} the period before`}.`
          + " Purchases bought now are used over the coming days, so read this over a month, not a day.",
        todo: high ? "Look at the price rises above and the dishes with the highest food cost (Brand → Dish costing)." : "Nothing to do; keep an eye on it month by month.",
      });
    }
  }

  // 6. What moved spend against the period before.
  const spendBy = (a: number, b: number) => {
    const m = new Map<string, { name: string; amount: number }>();
    for (const e of approved.filter((x) => x.at >= a && x.at < b)) {
      const k = vendorKey(e);
      const row = m.get(k) ?? { name: vendorName(e), amount: 0 };
      row.amount += entryAmount(e);
      m.set(k, row);
    }
    return m;
  };
  const nowBy = spendBy(from, to), beforeBy = spendBy(beforeFrom, beforeTo);
  const nowTotal = [...nowBy.values()].reduce((n, v) => n + v.amount, 0);
  const beforeTotal = [...beforeBy.values()].reduce((n, v) => n + v.amount, 0);
  const change = nowTotal - beforeTotal;
  if (beforeTotal > 0 && Math.abs(change) >= Math.max(1000, beforeTotal * 0.15)) {
    const moves = [...new Set([...nowBy.keys(), ...beforeBy.keys()])]
      .map((k) => ({ name: nowBy.get(k)?.name ?? beforeBy.get(k)?.name ?? "", delta: (nowBy.get(k)?.amount ?? 0) - (beforeBy.get(k)?.amount ?? 0) }))
      .filter((m) => Math.sign(m.delta) === Math.sign(change)).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const lead = moves[0];
    if (lead) out.push({
      kind: "spend_driver", tone: change > 0 ? "bad" : "good", amount: r2(Math.abs(change)),
      title: `Spend ${change > 0 ? "up" : "down"} ${inr(Math.abs(change))} on the period before`,
      detail: `Mostly ${lead.name} (${lead.delta > 0 ? "+" : "−"}${inr(Math.abs(lead.delta))})${moves[1] ? `, then ${moves[1].name} (${moves[1].delta > 0 ? "+" : "−"}${inr(Math.abs(moves[1].delta))})` : ""}.`,
      todo: change > 0 ? "If sales didn't rise as much, check what was bought from them." : "Good. Check nothing ran short.",
    });
  }

  // 7. One vendor carries most of the spend.
  if (nowTotal > 0 && nowBy.size >= 1) {
    const top = [...nowBy.values()].sort((a, b) => b.amount - a.amount)[0]!;
    const share = top.amount / nowTotal;
    if (share >= ONE_VENDOR_SHARE && nowBy.size >= 2) out.push({
      kind: "one_vendor", tone: "info", amount: 0,
      title: `${pct(share * 100)} of spend went to ${top.name}`,
      detail: `${inr(top.amount)} of ${inr(nowTotal)}. One vendor this large sets your prices and can leave you short.`,
      todo: "Get a second quote for their biggest items.",
    });
  }

  // Money at stake first, then the rest; the worst of each kind once.
  const rank: Record<InsightTone, number> = { bad: 0, info: 1, good: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone] || b.amount - a.amount);
}
