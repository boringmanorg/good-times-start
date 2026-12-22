/**
 * Loss watch: reads the restaurant's own bills and kitchen tickets and points at the ones an
 * owner should look at, with the reason in plain words. It accuses nobody: every line is a bill
 * to check. Pure, so each rule can be tested by hand. Nothing here changes a record.
 */
import type { Range } from "./report-logic";
import type { Kot, Order } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const HOUR = 3_600_000;

/** A running bill on a table (not a room) open longer than this is worth a look. */
export const OLD_BILL_HOURS = 12;
/** Round-off beyond this was typed by someone, not made by rounding to the rupee. */
export const AUTO_ROUND_OFF = 1;
/** Discounts above this % are listed when the restaurant has set no limit of its own. */
export const DEFAULT_DISCOUNT_LIMIT = 10;
/** A person stands out when their share is this many times the restaurant's, on at least MIN_PATTERN bills. */
export const PATTERN_TIMES = 2;
export const MIN_PATTERN = 3;

export type Severity = "high" | "medium" | "low";
export type LossRule =
  | "paid_then_cancelled" | "printed_then_cancelled" | "cancelled_after_kitchen" | "missing_numbers"
  | "kitchen_more_than_billed" | "items_cancelled" | "payment_corrected" | "large_discount"
  | "complimentary" | "round_off" | "pay_later" | "old_running" | "staff_pattern";

export interface LossBill { key: string; billNo: string; at: number; who: string; where: string; amount: number; note: string }
export interface LossAlert { rule: LossRule; severity: Severity; title: string; why: string; /** The one thing to do about it. */ todo: string; amount: number; bills: LossBill[] }

/** What the owner should actually do for each kind of finding, in one sentence. */
export const RULE_TODO: Record<LossRule, string> = {
  paid_then_cancelled: "Ask who cancelled each one and see the refund (or the guest's receipt) before closing the day.",
  printed_then_cancelled: "Ask the waiter and cashier what happened at each table; a printed bill should end paid, not cancelled.",
  cancelled_after_kitchen: "Check the reason with the kitchen: was the food thrown away, eaten by staff, or served and paid in cash?",
  missing_numbers: "Press Sync now on every terminal and look again; a number still missing after that was used for a bill no one can see.",
  kitchen_more_than_billed: "Ask the counter why these dishes were left off; add them to the next bill if they were really served.",
  items_cancelled: "Ask the kitchen whether each dish was made; a cooked dish taken off a bill is food given away.",
  payment_corrected: "Read each reason; a correction that moves money out of cash needs the cash drawer counted.",
  large_discount: "Confirm each discount was agreed by you or a manager; lower the staff limit in Settings → Roles if needed.",
  complimentary: "Mark the ones you approved (owner's guests, staff meals) as checked; ask about the rest.",
  round_off: "Small hand round-offs are normal; ask only about ones of ₹10 or more.",
  pay_later: "Collect each one, or add the guest's name and number so it can be collected.",
  old_running: "Settle or cancel these bills; a table bill shouldn't stay open overnight.",
  staff_pattern: "Look at that login's bills beside everyone else's before drawing any conclusion.",
};

/** The top line in plain words: how much there is to check and where most of it is. */
export function lossHeadline(w: Pick<LossWatch, "alerts" | "toCheck">): string {
  const serious = w.alerts.filter((a) => a.severity !== "low");
  if (!serious.length) return w.alerts.length ? "Nothing serious. A few small things are listed below for your eye." : "Nothing unusual in this period.";
  const bills = new Set(serious.flatMap((a) => a.bills.map((b) => b.key))).size;
  const biggest = [...serious].sort((a, b) => b.amount - a.amount || b.bills.length - a.bills.length)[0]!;
  const money = w.toCheck > 0 ? ` worth ${inr(w.toCheck)}` : "";
  return `${bills} ${bills === 1 ? "item" : "items"}${money} to check. Biggest: ${biggest.title}, ${biggest.amount > 0 ? inr(biggest.amount) : `${biggest.bills.length} to look at`}.`;
}
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Leave out bills the owner has already looked at; an alert with nothing left goes. */
export function withoutChecked(w: LossWatch, checked: Set<string>): LossWatch & { hidden: number } {
  let hidden = 0;
  const alerts = w.alerts.map((a) => {
    const bills = a.bills.filter((b) => !checked.has(checkKey(a.rule, b.key)));
    hidden += a.bills.length - bills.length;
    return { ...a, bills, amount: r2(bills.reduce((t, b) => t + b.amount, 0)) };
  }).filter((a) => a.bills.length);
  const high = alerts.filter((a) => a.severity === "high").length;
  const medium = alerts.filter((a) => a.severity === "medium").length;
  return { ...w, alerts, hidden, high, medium, toCheck: r2(alerts.filter((a) => a.severity !== "low").reduce((t, a) => t + a.amount, 0)), level: high ? "act" : medium ? "watch" : "clear" };
}
/** One bill can show under two findings; checking it under one leaves the other. */
export const checkKey = (rule: LossRule, billKey: string) => `${rule}|${billKey}`;
export interface StaffWatch {
  name: string; bills: number; net: number; voids: number; voidValue: number;
  discounted: number; discountValue: number; complimentary: number; corrections: number;
  /** Share of this person's sales taken in cash, 0–1; null with no sales. */
  cashShare: number | null;
  flags: string[];
}
export interface LossWatch {
  alerts: LossAlert[];
  staff: StaffWatch[];
  /** Rupees behind the high and medium alerts. */
  toCheck: number;
  high: number;
  medium: number;
  level: "clear" | "watch" | "act";
}

export interface LossInput {
  /** Bills opened, settled or cancelled in the period, whatever their status. */
  orders: Order[];
  /** Kitchen tickets of those bills, and cancel tickets made in the period. */
  kots: Kot[];
  /** Other parts of split bills that fall outside the period (so a split is judged whole). */
  parts?: Order[];
  /** Bills running right now. */
  running?: Order[];
  /** Bill numbers that exist anywhere on this device, to tell a real gap from a bill outside the period. */
  knownNumbers?: Iterable<string>;
  /** Guests' standing discounts by 10-digit mobile: a bill at exactly that % is the admin's own doing. */
  guestDiscounts?: Map<string, number>;
  discountLimit?: number;
  range: Range;
  now?: number;
}

const isRoom = (o: Pick<Order, "tableSection">) => /^rooms?$/i.test((o.tableSection ?? "").trim());
const whereOf = (o: Order) => o.tableLabel ?? o.tableId ?? (o.orderType === "dine-in" ? "Dine-in" : o.orderType === "takeaway" ? "Takeaway" : o.orderType === "delivery" ? "Delivery" : o.orderType);
const whoOf = (o: Order) => o.closedBy || "Not recorded";
const keyOf = (o: Order) => o.uid ?? `#${o.id ?? o.billNo}`;
const isVoid = (o: Order) => o.status === "void" && o.lines.length > 0;
const isComplimentary = (o: Order) => o.status === "settled" && o.lines.length > 0 && (o.discountPct >= 100 || (o.total === 0 && o.subtotal > 0) || (o.payments.length === 0 && o.total > 0));
const closedAt = (o: Order) => (o.status === "void" ? o.cancelledAt ?? o.settledAt ?? o.createdAt : o.settledAt ?? o.createdAt);
const sentQty = (o: Order) => Object.values(o.kotSubmittedQty ?? {}).reduce((t, n) => t + (n > 0 ? n : 0), 0) + Object.values(o.kotSettledQty ?? {}).reduce((t, n) => t + (n > 0 ? n : 0), 0);
const billLabel = (o: Order) => o.billNo || o.qrNo || "No number";
const row = (o: Order, amount: number, note: string): LossBill => ({ key: keyOf(o), billNo: billLabel(o), at: closedAt(o), who: whoOf(o), where: whereOf(o), amount: r2(amount), note });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "POS/0136" → { series: "POS/", n: 136, width: 4 }; null when the number has no digits at the end. */
export function splitBillNo(billNo: string): { series: string; n: number; width: number } | null {
  const m = /^(.*?)(\d+)$/.exec(billNo.trim());
  return m?.[2] ? { series: m[1] ?? "", n: Number(m[2]), width: m[2].length } : null;
}

/**
 * Numbers missing between the first and last bill of each series in the period. A number that
 * exists on a bill outside the period (`known`) is not missing. At most `cap` are listed.
 */
export function missingNumbers(billNos: string[], known: Iterable<string> = [], cap = 40): string[] {
  const have = new Set([...billNos, ...known]);
  const series = new Map<string, { ns: number[]; width: number }>();
  for (const b of billNos) {
    const s = splitBillNo(b);
    if (!s) continue;
    const g = series.get(s.series) ?? { ns: [], width: s.width };
    g.ns.push(s.n);
    series.set(s.series, g);
  }
  const out: string[] = [];
  for (const [name, g] of series) {
    if (g.ns.length < 2) continue;
    const lo = Math.min(...g.ns), hi = Math.max(...g.ns);
    // A series that jumps by thousands is a reset or a different counter, not thousands of lost bills.
    if (hi - lo > g.ns.length + 200) continue;
    for (let n = lo + 1; n < hi && out.length < cap; n++) {
      const label = `${name}${String(n).padStart(g.width, "0")}`;
      if (!have.has(label)) out.push(label);
    }
  }
  return out;
}

/** What the kitchen was asked to make for a bill, less what it was told to stop, by dish name. */
export function kitchenQty(kots: Kot[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const k of kots) for (const l of k.lines) out.set(l.name, (out.get(l.name) ?? 0) + (k.kind === "cancel" ? -l.qty : l.qty));
  return out;
}

export function lossWatch(input: LossInput): LossWatch {
  const now = input.now ?? Date.now();
  const limit = input.discountLimit ?? DEFAULT_DISCOUNT_LIMIT;
  const { orders, kots, range } = input;
  const alerts: LossAlert[] = [];
  const add = (rule: LossRule, severity: Severity, title: string, why: string, bills: LossBill[]) => {
    if (!bills.length) return;
    alerts.push({ rule, severity, title, why, todo: RULE_TODO[rule], amount: r2(bills.reduce((t, b) => t + b.amount, 0)), bills: bills.sort((a, b) => b.amount - a.amount || b.at - a.at) });
  };

  const settled = orders.filter((o) => o.status === "settled");
  const voids = orders.filter(isVoid);
  const kotsOf = new Map<string, Kot[]>();
  for (const k of kots) { const key = k.orderUid ?? `#${k.orderId}`; kotsOf.set(key, [...(kotsOf.get(key) ?? []), k]); }
  const ticketsOf = (o: Order) => [...(o.uid ? kotsOf.get(o.uid) ?? [] : []), ...(o.id !== undefined ? (kotsOf.get(`#${o.id}`) ?? []).filter((k) => !k.orderUid) : [])];
  const kitchenHad = (o: Order) => sentQty(o) > 0 || ticketsOf(o).some((k) => k.kind !== "cancel");
  const reason = (o: Order) => (o.voidReason ? `Reason given: ${o.voidReason}` : "No reason recorded");

  // 1. Money was taken, then the bill was cancelled.
  const paidThenCancelled = voids.filter((o) => o.settledAt !== undefined || o.payments.some((p) => p.amount > 0));
  add("paid_then_cancelled", "high", "Paid bills cancelled afterwards",
    "The guest had already paid and the bill was cancelled later. Make sure the money was really given back.",
    paidThenCancelled.map((o) => row(o, o.total, reason(o))));

  // 2. A bill was printed for the guest, then cancelled without a payment.
  const seen = new Set(paidThenCancelled.map(keyOf));
  const printedThenCancelled = voids.filter((o) => !seen.has(keyOf(o)) && !!o.billNo);
  add("printed_then_cancelled", "high", "Bills printed, then cancelled",
    "A printed bill can be shown to the guest and paid in cash before it is cancelled. Ask what happened at each of these tables.",
    printedThenCancelled.map((o) => row(o, o.total, reason(o))));
  for (const o of printedThenCancelled) seen.add(keyOf(o));

  // 3. The kitchen cooked it, the bill was cancelled before printing.
  add("cancelled_after_kitchen", "medium", "Orders cancelled after the kitchen had them",
    "Food was sent to the kitchen and the whole order was cancelled before any bill was printed.",
    voids.filter((o) => !seen.has(keyOf(o)) && kitchenHad(o)).map((o) => row(o, o.total, reason(o))));

  // 4. Bill numbers that were given out but have no bill.
  const numbered = [...orders, ...(input.running ?? [])].map((o) => o.billNo).filter(Boolean);
  const gaps = missingNumbers(numbered, [...(input.knownNumbers ?? []), ...(input.parts ?? []).map((o) => o.billNo)]);
  add("missing_numbers", "high", "Bill numbers with no bill",
    "Every number should belong to a settled, running or cancelled bill. A number with nothing behind it may be a bill that never reached this device: sync every terminal, then check again.",
    gaps.map((billNo) => ({ key: `gap:${billNo}`, billNo, at: range.to, who: "Not recorded", where: "", amount: 0, note: "No bill found for this number" })));

  // 5. The kitchen made more than the guest was billed for (a split bill is judged with all its parts).
  const families = new Map<string, Order[]>();
  for (const o of [...orders, ...(input.parts ?? [])]) {
    const key = o.splitOf ?? o.uid;
    if (!key) continue;
    const list = families.get(key) ?? [];
    if (!list.some((x) => keyOf(x) === keyOf(o))) list.push(o);
    families.set(key, list);
  }
  const short: LossBill[] = [];
  for (const [uid, members] of families) {
    if (members.some((m) => m.status !== "settled")) continue;
    const tickets = [...new Map(members.flatMap(ticketsOf).concat(kotsOf.get(uid) ?? []).map((k) => [k.uid ?? `#${k.id}`, k])).values()];
    if (!tickets.some((k) => k.kind !== "cancel")) continue;
    const billed = new Map<string, { qty: number; price: number }>();
    for (const m of members) for (const l of m.lines) {
      const b = billed.get(l.name) ?? { qty: 0, price: l.price };
      b.qty += l.qty;
      billed.set(l.name, b);
    }
    const missing: string[] = [];
    let value = 0;
    for (const [name, made] of kitchenQty(tickets)) {
      const b = billed.get(name);
      const gap = made - (b?.qty ?? 0);
      if (gap <= 0) continue;
      missing.push(`${gap} × ${name}`);
      value += gap * (b?.price ?? 0);
    }
    if (!missing.length) continue;
    const last = [...members].sort((a, b) => closedAt(b) - closedAt(a))[0];
    if (last) short.push(row(last, value, `Kitchen made, not on the bill: ${missing.join(", ")}`));
  }
  add("kitchen_more_than_billed", "medium", "Kitchen made more than was billed",
    "These dishes went to the kitchen and were never told to stop, yet they are not on the settled bill.", short);

  // 6. Items taken off a bill after the kitchen already had them.
  const cancelled = new Map<string, { o: Order | undefined; k: Kot; lines: string[] }>();
  const byUid = new Map(orders.filter((o) => o.uid).map((o) => [o.uid!, o]));
  for (const k of kots) {
    if (k.kind !== "cancel" || k.createdAt < range.from || k.createdAt > range.to) continue;
    const o = k.orderUid ? byUid.get(k.orderUid) : orders.find((x) => x.id === k.orderId);
    if (o && isVoid(o)) continue;
    const key = k.orderUid ?? `#${k.orderId}`;
    const g = cancelled.get(key) ?? { o, k, lines: [] };
    g.lines.push(...k.lines.map((l) => `${l.qty} × ${l.name}`));
    cancelled.set(key, g);
  }
  add("items_cancelled", "medium", "Items removed after the kitchen had them",
    "A dish that was already cooking was taken off the bill. Each one should have a real reason (wrong order, guest changed their mind).",
    [...cancelled.entries()].map(([key, g]) => ({
      key: `cancel:${key}`, billNo: g.o ? billLabel(g.o) : g.k.billNo || g.k.kotNo || "No number", at: g.k.createdAt,
      who: g.o ? whoOf(g.o) : "Not recorded", where: g.o ? whereOf(g.o) : g.k.tableLabel ?? g.k.tableId ?? "", amount: 0, note: `Removed: ${g.lines.join(", ")}`,
    })));

  // 7. A settled bill's payment was changed later.
  const corrected: LossBill[] = [];
  for (const o of orders) for (const a of o.amendments ?? []) {
    if (a.at < range.from || a.at > range.to) continue;
    const cash = (s: typeof a.from) => s.payments.filter((p) => p.mode === "cash").reduce((t, p) => t + p.amount, 0);
    const drop = Math.max(0, a.from.total - a.to.total);
    const cashOut = Math.max(0, cash(a.from) - cash(a.to));
    corrected.push({ ...row(o, Math.max(drop, 0), `${a.by || "Admin"}: ${a.reason}${drop > 0 ? ` · total went down by ₹${r2(drop)}` : cashOut > 0 ? ` · ₹${r2(cashOut)} moved out of cash` : ""}`), at: a.at, who: a.by || "Admin" });
  }
  add("payment_corrected", corrected.some((c) => c.amount > 0) ? "high" : "low", "Payments changed after settling",
    "An owner or manager corrected these bills after they were paid. A lower total means money left the day's sales.", corrected);

  // 8. Discounts above the limit staff are allowed.
  add("large_discount", "medium", `Discounts above ${limit}%`,
    `Staff may give up to ${limit}% by themselves. These bills carry more; a guest's own standing discount is left out.`,
    settled.filter((o) => o.discountPct > limit && o.discountPct < 100 && !isComplimentary(o)
      && input.guestDiscounts?.get((o.customerId ?? o.customer?.phone ?? "").replace(/\D/g, "").slice(-10)) !== o.discountPct)
      .map((o) => row(o, o.discountAmt, `${o.discountPct}% off ₹${r2(o.subtotal)}${o.discountApproval ? " · admin code used" : ""}`)));

  // 9. Bills closed with no money at all.
  add("complimentary", "medium", "Bills closed without payment (NC)",
    "Food was served and nothing was collected. Check each one was really on the house.",
    settled.filter(isComplimentary).map((o) => row(o, o.subtotal, o.payments.length === 0 ? "Closed with no payment" : `${o.discountPct}% discount`)));

  // 10. Round-off typed by hand.
  add("round_off", "low", "Round-off beyond ₹1",
    "Rounding to the rupee never moves a bill by more than ₹1. These were rounded by hand at the counter.",
    settled.filter((o) => Math.abs(o.roundOff) > AUTO_ROUND_OFF + 0.005).map((o) => row(o, Math.max(0, -o.roundOff), `Rounded ${o.roundOff < 0 ? "down" : "up"} by ₹${r2(Math.abs(o.roundOff))}`)));

  // 11. Bills marked "pay later".
  add("pay_later", "low", "Bills left to pay later",
    "No money came in for these yet. Each should have a guest's name and number so it can be collected.",
    settled.filter((o) => o.payments.some((p) => p.mode === "credit" && p.amount > 0)).map((o) => {
      const due = o.payments.filter((p) => p.mode === "credit").reduce((t, p) => t + p.amount, 0);
      return row(o, due, o.customer?.phone || o.customer?.name ? `Owed by ${o.customer?.name ?? o.customer?.phone}` : "No guest name or number on the bill");
    }));

  // 12. Table bills left open far too long.
  add("old_running", "low", `Table bills open over ${OLD_BILL_HOURS} hours`,
    "A table bill that is never closed can hide food that was served and paid for in cash. Room bills are left out: they stay open until check-out.",
    (input.running ?? []).filter((o) => o.status === "held" && o.lines.length > 0 && !isRoom(o) && now - o.createdAt > OLD_BILL_HOURS * HOUR)
      .map((o) => ({ ...row(o, o.total, `Open for ${Math.floor((now - o.createdAt) / HOUR)} hours`), at: o.createdAt })));

  // Per person, and who stands out from the rest.
  const people = new Map<string, StaffWatch & { cash: number }>();
  const person = (name: string) => {
    const p = people.get(name) ?? { name, bills: 0, net: 0, voids: 0, voidValue: 0, discounted: 0, discountValue: 0, complimentary: 0, corrections: 0, cashShare: null, flags: [], cash: 0 };
    people.set(name, p);
    return p;
  };
  for (const o of settled) {
    const p = person(whoOf(o));
    p.bills += 1;
    p.net = r2(p.net + o.total);
    p.cash = r2(p.cash + o.payments.filter((x) => x.mode === "cash").reduce((t, x) => t + x.amount, 0));
    if (isComplimentary(o)) p.complimentary += 1;
    else if (o.discountAmt > 0) { p.discounted += 1; p.discountValue = r2(p.discountValue + o.discountAmt); }
  }
  for (const o of voids) { const p = person(whoOf(o)); p.voids += 1; p.voidValue = r2(p.voidValue + o.total); }
  for (const c of corrected) person(c.who).corrections += 1;
  const all = [...people.values()];
  const total = all.reduce((t, p) => ({ closed: t.closed + p.bills + p.voids, voids: t.voids + p.voids, bills: t.bills + p.bills, discounted: t.discounted + p.discounted }), { closed: 0, voids: 0, bills: 0, discounted: 0 });
  const pattern: LossBill[] = [];
  for (const p of all) {
    p.cashShare = p.net > 0 ? r2(p.cash / p.net) : null;
    const others = { closed: total.closed - p.bills - p.voids, voids: total.voids - p.voids, bills: total.bills - p.bills, discounted: total.discounted - p.discounted };
    const voidRate = p.bills + p.voids ? p.voids / (p.bills + p.voids) : 0;
    const otherVoidRate = others.closed ? others.voids / others.closed : 0;
    if (p.voids >= MIN_PATTERN && others.closed >= MIN_PATTERN && voidRate >= PATTERN_TIMES * otherVoidRate) {
      p.flags.push(`Cancelled ${plural(p.voids, "bill")} (${Math.round(voidRate * 100)}% of theirs; others ${Math.round(otherVoidRate * 100)}%)`);
    }
    const discRate = p.bills ? p.discounted / p.bills : 0;
    const otherDiscRate = others.bills ? others.discounted / others.bills : 0;
    if (p.discounted >= MIN_PATTERN && others.bills >= MIN_PATTERN && discRate >= PATTERN_TIMES * otherDiscRate) {
      p.flags.push(`Discount on ${Math.round(discRate * 100)}% of their bills (others ${Math.round(otherDiscRate * 100)}%)`);
    }
    for (const f of p.flags) pattern.push({ key: `staff:${p.name}:${f}`, billNo: p.name, at: range.to, who: p.name, where: "", amount: 0, note: f });
  }
  add("staff_pattern", "medium", "One login stands out from the rest",
    "Compared with everyone else in the same period. A pattern is a reason to look closer, not proof of anything.", pattern);

  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  alerts.sort((a, b) => order[a.severity] - order[b.severity] || b.amount - a.amount);
  const high = alerts.filter((a) => a.severity === "high").length;
  const medium = alerts.filter((a) => a.severity === "medium").length;
  return {
    alerts,
    staff: all.map(({ cash: _cash, ...p }) => p).sort((a, b) => b.flags.length - a.flags.length || b.voidValue + b.discountValue - (a.voidValue + a.discountValue) || b.net - a.net),
    toCheck: r2(alerts.filter((a) => a.severity !== "low").reduce((t, a) => t + a.amount, 0)),
    high, medium,
    level: high ? "act" : medium ? "watch" : "clear",
  };
}
