import type { Customer, Order } from "./types";

/** Indian mobile numbers keyed by their last 10 digits, so +91 98765 43210 and 09876543210 match. */
export function normalisePhone(raw: string | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/** A staff member may remove points from their own guest record, but never mint new ones. */
export function pointsAdjustmentProblem(customerId: string, staffPhone: string | undefined, delta: number): string | null {
  const own = normalisePhone(staffPhone);
  return delta > 0 && own !== null && own === normalisePhone(customerId)
    ? "You can't add points to your own mobile number."
    : null;
}

const REAL_MONEY = new Set<string>(["cash", "upi", "card", "pluxee", "wallet"]);

export function earnedPoints(order: Pick<Order, "total" | "taxable" | "subtotal" | "discountAmt" | "payments">, loyaltyPct: number, qualifying = true): number {
  if (loyaltyPct <= 0 || !qualifying) return 0;
  // Points only come from money really received on the bill (cash, UPI, card, platform wallet):
  // never from points, gift cards or pay-later dues, and never more than the bill's value.
  const received = order.payments.filter((p) => REAL_MONEY.has(p.mode)).reduce((s, p) => s + p.amount, 0);
  const discountedValue = Math.min(order.taxable ?? Math.max(0, order.subtotal - order.discountAmt), order.total);
  return Math.floor(Math.max(0, Math.min(discountedValue, received)) * loyaltyPct / 100);
}

/** A bill earns points only when its subtotal adds up from its own items (as the cloud checks for cashiers). */
export function linesMatchSubtotal(order: Pick<Order, "lines" | "subtotal">): boolean {
  if (!Array.isArray(order.lines) || order.lines.length === 0) return false;
  let sum = 0;
  for (const l of order.lines) {
    if (!(l.qty > 0 && l.qty <= 999) || !(l.price >= 0)) return false;
    sum += l.qty * l.price;
  }
  return Math.abs(sum - order.subtotal) <= 1;
}

export interface CustomerStats {
  visits: number;
  spent: number;
  lastVisit: number | null;
  pointsEarned: number;
  pointsRedeemed: number;
  points: number;
  dueOwed: number;
  duePaid: number;
  due: number;
  averageRating: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Everything about a guest, worked out from their settled bills. Nothing here can drift between devices. */
export function customerStats(customer: Pick<Customer, "id" | "pointsAdjustment" | "pointsApproved" | "duesPaid">, orders: Order[], loyaltyPct: number): CustomerStats {
  const mine = orders.filter((o) => o.status === "settled" && normalisePhone(o.customer?.phone) === customer.id);
  // Points are earned only on real settled bills carrying an official bill number. A bill settled
  // offline without its number yet earns its points once it syncs and receives one.
  const numbered = (o: Order) => customer.pointsApproved !== false && Boolean(o.billNo?.trim()) && linesMatchSubtotal(o) && o.loyaltyEligible !== false;
  const chronological = [...mine].sort((a, b) => a.createdAt - b.createdAt);
  const pointsEarned = chronological.reduce((s, o, index) => s + (numbered(o) ? earnedPoints(o, loyaltyPct, index >= 5) : 0), 0);
  const pointsRedeemed = mine.reduce((s, o) => s + o.payments.filter((p) => p.mode === "points").reduce((t, p) => t + p.amount, 0), 0);
  const dueOwed = r2(mine.reduce((s, o) => s + o.payments.filter((p) => p.mode === "credit").reduce((t, p) => t + p.amount, 0), 0));
  const duePaid = r2((customer.duesPaid ?? []).reduce((s, p) => s + p.amount, 0));
  const rated = mine.filter((o) => o.feedback);
  return {
    visits: mine.length,
    spent: r2(mine.reduce((s, o) => s + o.total, 0)),
    lastVisit: mine.length ? Math.max(...mine.map((o) => o.createdAt)) : null,
    pointsEarned,
    pointsRedeemed,
    points: Math.max(0, Math.floor(pointsEarned - pointsRedeemed + (customer.pointsAdjustment ?? 0))),
    dueOwed,
    duePaid,
    due: Math.max(0, r2(dueOwed - duePaid)),
    averageRating: rated.length ? Math.round((rated.reduce((s, o) => s + (o.feedback?.rating ?? 0), 0) / rated.length) * 10) / 10 : null,
  };
}

/** Set the indexed guest id from the bill's phone number (or clear it). */
export function withCustomerId<T extends { customer?: { phone?: string } | undefined; customerId?: string }>(order: T): T {
  const id = normalisePhone(order.customer?.phone);
  const next = { ...order };
  if (id) next.customerId = id; else delete next.customerId;
  return next;
}

/** Bills grouped by guest id, so every guest's stats come from one pass over the bills. */
export function ordersByCustomer(orders: Order[]): Map<string, Order[]> {
  const out = new Map<string, Order[]>();
  for (const o of orders) {
    const id = o.customerId ?? normalisePhone(o.customer?.phone);
    if (!id) continue;
    const list = out.get(id);
    if (list) list.push(o); else out.set(id, [o]);
  }
  return out;
}

export interface PointAward { orderId: number | undefined; billNo: string | null; customerId: string; name: string; points: number; balance: number; pending: boolean; at: number }

/** Points each recently settled bill earned. Offline bills stay pending until they sync and get a bill number; then they show at once. */
export function recentPointAwards(recent: Order[], guestOrders: Order[], customers: Pick<Customer, "id" | "name" | "pointsAdjustment" | "duesPaid">[], loyaltyPct: number): PointAward[] {
  const byGuest = ordersByCustomer(guestOrders.filter((o) => o.status === "settled"));
  return recent.filter((o) => o.status === "settled" && o.customerId).map((o) => {
    const c = customers.find((x) => x.id === o.customerId);
    const all = byGuest.get(o.customerId!) ?? [];
    const withBill = c ? customerStats(c, all, loyaltyPct) : null;
    const without = c ? customerStats(c, all.filter((x) => (o.uid ? x.uid !== o.uid : x.id !== o.id)), loyaltyPct) : null;
    const pending = !o.billNo;
    return { orderId: o.id, billNo: o.billNo || null, customerId: o.customerId!, name: c?.name ?? o.customer?.name ?? "Guest", points: pending || !withBill || !without ? 0 : Math.max(0, withBill.pointsEarned - without.pointsEarned), balance: withBill?.points ?? 0, pending, at: o.settledAt ?? o.createdAt };
  }).sort((a, b) => b.at - a.at);
}

/* ---- Guest directory: suggestions, priority, guest discount, WhatsApp bill messages ---- */

/** The admin's standing discount for this guest, 0 when none (always 0–100). */
export function guestDiscount(c: Pick<Customer, "discountPct"> | undefined | null): number {
  const d = Number(c?.discountPct ?? 0);
  return Number.isFinite(d) ? Math.min(100, Math.max(0, Math.round(d * 100) / 100)) : 0;
}

/**
 * Bill and visit messages on WhatsApp are on for every guest with a mobile number unless
 * someone switched them off for that guest. Offers are separate and need the guest's yes.
 */
export function guestGetsMessages(c: Pick<Customer, "phone" | "billMessages"> | undefined | null): boolean {
  return !!c && normalisePhone(c.phone) !== null && c.billMessages !== false;
}

/**
 * Saved guests for what's been typed in the name box: names starting with it first, then a
 * word in the name starting with it, then anywhere (or the digits of the phone); priority
 * guests and frequent visitors first within each group.
 */
export function guestMatches<T extends Pick<Customer, "id" | "phone" | "name" | "priority">>(guests: T[], typed: string, visits: Map<string, number> = new Map(), limit = 8): T[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [];
  const digits = q.replace(/\D/g, "");
  const rank = (g: T): number => {
    const name = (g.name ?? "").toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.split(/\s+/).some((w) => w.startsWith(q))) return 1;
    if (name.includes(q)) return 2;
    if (digits.length >= 3 && g.phone.replace(/\D/g, "").includes(digits)) return 3;
    return -1;
  };
  return guests
    .filter((g) => g.name && rank(g) >= 0)
    .sort((a, b) => rank(a) - rank(b) || Number(!!b.priority) - Number(!!a.priority) || (visits.get(b.id) ?? 0) - (visits.get(a.id) ?? 0) || (a.name ?? "").localeCompare(b.name ?? ""))
    .slice(0, limit);
}

/** The thank-you with the bill that staff send on WhatsApp after settling. */
export function billMessage(order: Pick<Order, "billNo" | "total" | "payments" | "settledAt" | "createdAt" | "customer" | "lines">, restaurant: string): string {
  const first = (order.customer?.name ?? "").trim().split(/\s+/)[0];
  const when = new Date(order.settledAt ?? order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const items = order.lines.reduce((n, l) => n + l.qty, 0);
  const paid = order.payments.length ? ` · paid by ${[...new Set(order.payments.map((p) => (p.mode === "upi" ? "UPI" : p.mode === "gift_card" ? "gift card" : p.mode === "pluxee" ? "Pluxee" : p.mode)))].join(" + ")}` : "";
  const amount = `₹${order.total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  return [
    `Hi${first ? ` ${first}` : ""}, thank you for visiting ${restaurant || "us"}!`,
    "",
    `Bill ${order.billNo} · ${when}`,
    `${items} ${items === 1 ? "item" : "items"} · ${amount}${paid}`,
    "",
    "See you again soon.",
  ].join("\n");
}
