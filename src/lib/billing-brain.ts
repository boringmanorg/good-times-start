/**
 * The billing brain: three small helpers that read the restaurant's own bills.
 *  - settleChecks: things worth a glance before a bill is settled (never blocks the sale);
 *  - suggestDishes: what guests usually order with the dishes already on the bill;
 *  - ownerAdvice: dishes to push or drop, quiet hours, prices worth trying.
 * Pure functions; nothing here changes a bill, a price or the menu.
 */
import { hourlySales, itemSales, salesSummary } from "./report-logic";
import { DAY_OPENS_HOUR } from "./business-day";
import type { CartLine, MenuItem, Order } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const dishId = (l: Pick<CartLine, "itemId" | "menuItemId">) => l.menuItemId ?? l.itemId;
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/* ---------- 1. Checks before settling ---------- */

/** A single line with this many of one dish is usually a slip of the finger. */
export const BIG_QTY = 15;

export interface SettleCheck { id: "discount" | "nc" | "removed" | "free_item" | "quantity"; tone: "warn" | "note"; text: string }

export function settleChecks(input: {
  lines: Pick<CartLine, "name" | "qty" | "price">[];
  discountPct: number;
  /** The guest's own standing discount (0 when none): a bill at exactly this % is expected. */
  guestDiscount?: number;
  /** What staff may give by themselves. */
  discountLimit: number;
  /** Portions already with the kitchen that are being taken off this bill. */
  removedQty?: number;
}): SettleCheck[] {
  const out: SettleCheck[] = [];
  if (!input.lines.length) return out;
  const { discountPct } = input;
  if (discountPct >= 100) out.push({ id: "nc", tone: "warn", text: "This bill closes with no payment (NC). The owner sees it on Loss watch." });
  else if (discountPct > input.discountLimit && discountPct !== (input.guestDiscount ?? 0)) {
    out.push({ id: "discount", tone: "warn", text: `${discountPct}% discount is above the usual ${input.discountLimit}%. The owner sees it on Loss watch.` });
  }
  if ((input.removedQty ?? 0) > 0) {
    out.push({ id: "removed", tone: "warn", text: `${input.removedQty} ${input.removedQty === 1 ? "item" : "items"} the kitchen already has ${input.removedQty === 1 ? "is" : "are"} being taken off this bill.` });
  }
  const free = input.lines.filter((l) => l.price <= 0 && l.qty > 0);
  if (free.length && discountPct < 100) out.push({ id: "free_item", tone: "warn", text: `${free.map((l) => l.name).slice(0, 3).join(", ")}${free.length > 3 ? ` and ${free.length - 3} more` : ""} ${free.length === 1 ? "is" : "are"} priced ₹0.` });
  const big = input.lines.filter((l) => l.qty >= BIG_QTY);
  if (big.length) out.push({ id: "quantity", tone: "note", text: `Check the quantity: ${big.map((l) => `${l.qty} × ${l.name}`).slice(0, 3).join(", ")}.` });
  return out;
}

/* ---------- 2. Dish suggestions while billing ---------- */

export interface PairIndex { bills: number; dishes: Map<string, { bills: number; name: string; with: Map<string, number> }> }

/** Bills with more different dishes than this are left out of pairings. */
export const MAX_PAIR_DISHES = 10;

/** How often each pair of dishes shared a settled bill. */
export function pairIndex(orders: Order[]): PairIndex {
  const dishes: PairIndex["dishes"] = new Map();
  let bills = 0;
  for (const o of orders) {
    if (o.status !== "settled") continue;
    const ids = new Map<string, string>();
    for (const l of o.lines) if (l.qty > 0) ids.set(dishId(l), l.name);
    // A long room bill holds days of meals: its dishes were not ordered together.
    if (!ids.size || ids.size > MAX_PAIR_DISHES) continue;
    bills += 1;
    for (const [a, name] of ids) {
      const d = dishes.get(a) ?? { bills: 0, name, with: new Map<string, number>() };
      d.bills += 1;
      for (const b of ids.keys()) if (b !== a) d.with.set(b, (d.with.get(b) ?? 0) + 1);
      dishes.set(a, d);
    }
  }
  return { bills, dishes };
}

/** A pair must have shared this many bills, and this share of the first dish's bills, to count. */
export const MIN_PAIR_BILLS = 3;
export const MIN_PAIR_SHARE = 0.15;
/** ...and go with it this much more often than it appears on bills in general. */
export const MIN_PAIR_LIFT = 1.3;

export interface Suggestion { item: MenuItem; because: string; share: number }

/** Up to `max` available dishes not yet on the bill that most often go with what is on it. */
export function suggestDishes(index: PairIndex, lines: Pick<CartLine, "itemId" | "menuItemId" | "name">[], menu: MenuItem[], max = 3): Suggestion[] {
  const onBill = new Set(lines.map(dishId));
  const byId = new Map(menu.map((m) => [m.id, m]));
  const best = new Map<string, { score: number; share: number; because: string }>();
  for (const l of lines) {
    const d = index.dishes.get(dishId(l));
    if (!d) continue;
    for (const [other, together] of d.with) {
      if (onBill.has(other) || together < MIN_PAIR_BILLS) continue;
      const share = together / d.bills;
      if (share < MIN_PAIR_SHARE) continue;
      // Leave out dishes that are simply on most bills anyway: they must go with this dish more than usual.
      const usual = (index.dishes.get(other)?.bills ?? 0) / Math.max(1, index.bills);
      if (usual > 0 && share / usual < MIN_PAIR_LIFT) continue;
      const b = best.get(other);
      const score = (b?.score ?? 0) + share;
      best.set(other, { score, share: Math.max(b?.share ?? 0, share), because: b && b.share >= share ? b.because : l.name });
    }
  }
  return [...best.entries()]
    .map(([id, v]) => ({ item: byId.get(id), ...v }))
    .filter((s): s is typeof s & { item: MenuItem } => !!s.item && s.item.available)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ item, because, share }) => ({ item, because, share: r2(share) }));
}

/* ---------- 3. Advice for the owner ---------- */

export type AdviceKind = "push" | "drop" | "price" | "hours" | "combo" | "discount" | "average";
export interface Advice { kind: AdviceKind; title: string; detail: string }

const hourLabel = (h: number) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? "am" : "pm"}`;
const median = (ns: number[]) => { const s = [...ns].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : 0; };

/**
 * Plain suggestions from one period's bills (and the period before, when given). Each line says
 * what the numbers show and one thing to try; the owner decides. `days` is the period's length.
 */
export function ownerAdvice(input: { orders: Order[]; before?: Order[]; menu: MenuItem[]; days: number }): Advice[] {
  const { orders, menu, days } = input;
  const out: Advice[] = [];
  const s = salesSummary(orders);
  if (s.bills < 5) return out;
  const items = itemSales(orders, menu);
  const byName = new Map(menu.map((m) => [m.name, m]));

  // Push: the biggest earner that isn't on the Popular list, and the fastest riser.
  const earners = [...items].sort((a, b) => b.amount - a.amount);
  const star = earners.slice(0, 5).find((i) => { const m = byName.get(i.name); return m && !m.popular; });
  if (star) out.push({ kind: "push", title: `Put ${star.name} on the Popular list`, detail: `It earned ${rupees(star.amount)} from ${star.qty} sold, among your top five, but staff don't see it under Popular.` });
  if (input.before) {
    const was = new Map(itemSales(input.before, menu).map((i) => [i.name, i.qty]));
    const riser = items.map((i) => ({ ...i, gain: i.qty - (was.get(i.name) ?? 0) })).filter((i) => i.gain >= 5 && (was.get(i.name) ?? 0) > 0).sort((a, b) => b.gain - a.gain)[0];
    if (riser && riser.name !== star?.name) out.push({ kind: "push", title: `${riser.name} is picking up`, detail: `${riser.qty} sold against ${was.get(riser.name)} in the period before. Ask staff to recommend it while it's in demand.` });
    const faller = items.map((i) => ({ ...i, was: was.get(i.name) ?? 0 })).filter((i) => i.was >= 10 && i.qty <= i.was * 0.5).sort((a, b) => (b.was - b.qty) - (a.was - a.qty))[0];
    if (faller) out.push({ kind: "drop", title: `${faller.name} has fallen by half`, detail: `${faller.qty} sold against ${faller.was} before. Taste it, check the portion and price, and ask the staff what guests say.` });
    const prev = salesSummary(input.before);
    if (prev.bills >= 5 && prev.average > 0 && s.average < prev.average * 0.9) {
      out.push({ kind: "average", title: "The average bill is smaller", detail: `${rupees(s.average)} now against ${rupees(prev.average)} before. Suggest a starter, a drink or a dessert at every table.` });
    }
  }

  // Drop: dishes on the menu that did not sell at all (only meaningful over two weeks or more).
  if (days >= 14) {
    const sold = new Set(orders.filter((o) => o.status === "settled").flatMap((o) => o.lines.map((l) => l.menuItemId ?? l.itemId)));
    const soldNames = new Set(items.map((i) => i.name));
    const dead = menu.filter((m) => m.available && !sold.has(m.id) && !soldNames.has(m.name));
    if (dead.length) out.push({ kind: "drop", title: `${dead.length} ${dead.length === 1 ? "dish" : "dishes"} did not sell once`, detail: `${dead.slice(0, 6).map((m) => m.name).join(", ")}${dead.length > 6 ? ` and ${dead.length - 6} more` : ""}. A shorter menu is faster for the kitchen: consider removing or re-pricing them.` });
  }

  // Price: a dish that sells a lot yet is priced under its section (far below is a different kind of dish, like bread among mains).
  const sectionPrices = new Map<string, number[]>();
  for (const m of menu) if (m.available && m.price > 0) sectionPrices.set(m.category, [...(sectionPrices.get(m.category) ?? []), m.price]);
  const busy = [...items].sort((a, b) => b.qty - a.qty).slice(0, Math.max(3, Math.ceil(items.length / 4)));
  const cheap = busy.map((i) => {
    const m = byName.get(i.name);
    const usual = m ? median(sectionPrices.get(m.category) ?? []) : 0;
    return m && i.qty >= 10 && usual > 0 && m.price <= usual * 0.85 && m.price >= usual * 0.6 ? { i, m, usual } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.i.qty - a.i.qty)[0];
  if (cheap) {
    const step = cheap.m.price >= 200 ? 20 : 10;
    out.push({ kind: "price", title: `Try ${rupees(cheap.m.price + step)} for ${cheap.m.name}`, detail: `It sold ${cheap.i.qty} at ${rupees(cheap.m.price)}; most of ${cheap.m.category} is around ${rupees(cheap.usual)}. ${rupees(step)} more would have added about ${rupees(step * cheap.i.qty)} in a period like this.` });
  }

  // Hours: the quietest two hours in a row while the restaurant is open.
  const hours = hourlySales(orders);
  const dayOrder = Array.from({ length: 24 }, (_, i) => (i + DAY_OPENS_HOUR) % 24).map((h) => hours[h]!);
  const first = dayOrder.findIndex((h) => h.net > 0);
  const last = dayOrder.length - 1 - [...dayOrder].reverse().findIndex((h) => h.net > 0);
  if (first >= 0 && last - first >= 5 && s.net > 0) {
    let quiet = { at: -1, net: Infinity };
    for (let i = first + 1; i + 1 < last; i++) { const net = dayOrder[i]!.net + dayOrder[i + 1]!.net; if (net < quiet.net) quiet = { at: i, net }; }
    const share = quiet.net / s.net;
    // No sales at all in the window usually means the kitchen is closed then, not quiet.
    if (quiet.at >= 0 && quiet.net > 0 && share < 0.08) {
      const from = dayOrder[quiet.at]!.hour;
      out.push({ kind: "hours", title: `${hourLabel(from)} to ${hourLabel(from + 2)} is your quiet time`, detail: `Those two hours bring ${Math.round(share * 100)}% of sales. Try a tea-time combo or a happy-hour price then, or use the time for prep and breaks.` });
    }
  }

  // Combo: the pair most often ordered together.
  const index = pairIndex(orders);
  let pair: { a: string; b: string; n: number } | null = null;
  // Water, a single roti and the like are on many bills: a combo needs two real dishes.
  const typical = median(items.map((i) => (i.qty ? i.amount / i.qty : 0)).filter((p) => p > 0));
  const real = new Set(items.filter((i) => i.qty > 0 && i.amount / i.qty >= typical * 0.5).map((i) => i.name));
  for (const [id, d] of index.dishes) for (const [other, n] of d.with) {
    const o = index.dishes.get(other);
    if (id >= other || n < 5 || !o || !real.has(d.name) || !real.has(o.name)) continue;
    if (n / d.bills / (o.bills / index.bills) < MIN_PAIR_LIFT) continue;
    if (!pair || n > pair.n) pair = { a: d.name, b: o.name, n };
  }
  if (pair) out.push({ kind: "combo", title: `Sell ${pair.a} and ${pair.b} as a combo`, detail: `Guests ordered them together on ${pair.n} bills. A combo at a small saving makes the choice quicker and lifts the bill for those who order only one.` });

  // Discounts eating into sales.
  if (s.gross > 0 && s.discounts / s.gross >= 0.05) {
    out.push({ kind: "discount", title: `Discounts took ${Math.round((s.discounts / s.gross) * 100)}% of sales`, detail: `${rupees(s.discounts)} given away in this period. Open Loss watch to see which bills and who gave them.` });
  }
  return out;
}
