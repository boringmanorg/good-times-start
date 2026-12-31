import { MAX_ROUND_OFF } from "./billing";
import type { Order, PaymentMode } from "./types";

/** A payment line in plain words: Swiggy/Zomato bills settle as "wallet" and read "Paid on Swiggy". */
export function paymentLine(mode: string, orderType: string | undefined, label: string): string {
  if (mode === "credit") return "Due";
  if (mode === "wallet" && (orderType === "swiggy" || orderType === "zomato")) return `Paid on ${orderType === "swiggy" ? "Swiggy" : "Zomato"}`;
  return `Paid by ${label}`;
}

export const PAYMENT_MODES: { v: PaymentMode; l: string }[] = [
  { v: "cash", l: "Cash" },
  { v: "upi", l: "UPI" },
  { v: "card", l: "Card" },
  { v: "pluxee", l: "Pluxee" },
  { v: "wallet", l: "Wallet" },
  { v: "credit", l: "Due (pay later)" },
  { v: "points", l: "Loyalty points" },
  { v: "gift_card", l: "Gift card" },
];

export interface Payment { mode: PaymentMode; amount: number; giftCardCode?: string }

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Pluxee (meal card) bills carry no restaurant discount (owner, 22 Dec 2026), whether Pluxee pays all
 * of the bill or part of it. Returns what to tell the cashier, or "" when the bill may be settled.
 */
export function pluxeeProblem(entries: Payment[], discountAmt: number): string {
  return discountAmt > 0 && entries.some((p) => p.mode === "pluxee" && p.amount > 0)
    ? "No discount on Pluxee bills. Set Discount to None, then take the payment." : "";
}

/** How a set of tendered amounts covers a bill. Only cash can be over-tendered (change is given). */
export function paymentSummary(entries: Payment[], total: number) {
  const tendered = r2(entries.reduce((sum, p) => sum + (p.amount > 0 ? p.amount : 0), 0));
  const nonCash = r2(entries.filter((p) => p.mode !== "cash").reduce((sum, p) => sum + Math.max(0, p.amount), 0));
  const change = tendered > total ? r2(tendered - total) : 0;
  const remaining = tendered < total ? r2(total - tendered) : 0;
  const nonCashOver = nonCash > total;
  const cashTendered = r2(tendered - nonCash);
  return {
    tendered,
    remaining,
    change,
    /** Card, UPI and other non-cash amounts can't exceed the bill. */
    error: nonCashOver ? "Card, UPI, Pluxee and other payments add up to more than the bill." : change > cashTendered ? "Change can only be given from cash." : "",
    complete: remaining === 0 && !nonCashOver && change <= cashTendered,
  };
}

/** The payments to record on the bill: what was actually kept, after change. Merges repeated modes. */
export function settledPayments(entries: Payment[], total: number): Payment[] {
  const { change } = paymentSummary(entries, total);
  const byMode = new Map<PaymentMode, number>();
  for (const p of entries) if (p.amount > 0) byMode.set(p.mode, r2((byMode.get(p.mode) ?? 0) + p.amount));
  if (change > 0) byMode.set("cash", r2((byMode.get("cash") ?? 0) - change));
  return [...byMode].filter(([, amount]) => amount > 0).map(([mode, amount]) => ({ mode, amount,
    ...(mode === "gift_card" ? { giftCardCode: entries.find(p => p.mode === "gift_card")?.giftCardCode?.trim().toUpperCase().replace(/\s+/g, "") ?? "" } : {}),
  }));
}

/** Repair only legacy zero tenders on queued settlements; never infer or alter money received. */
export function repairedSettlementPayments(order: Pick<Order, "status" | "total" | "payments">): Payment[] | null {
  if (order.status !== "settled" || !Number.isFinite(order.total) || order.total < 0 || !Array.isArray(order.payments)) return null;
  if (!order.payments.every((p) => p && PAYMENT_MODES.some((m) => m.v === p.mode) && Number.isFinite(p.amount) && p.amount >= 0)) return null;
  if (!order.payments.some((p) => p.amount === 0)) return null;
  const payments = order.payments.filter((p) => p.amount > 0);
  if (payments.some((p) => r2(p.amount) <= 0) || Math.abs(r2(payments.reduce((sum, p) => sum + r2(p.amount), 0)) - r2(order.total)) > 0.01) return null;
  return payments;
}

/** Highest discount a role may give without an owner or manager. */
export function maxDiscountFor(role: string, staffLimit: number): number {
  return role === "owner" || role === "manager" || role === "unknown" ? 100 : Math.max(0, staffLimit);
}

/**
 * The round-off the counter can offer: settle at what the guest actually paid.
 * Offered when they paid a little less (₹1162 on ₹1163), or more by UPI/card with
 * no cash to give change from. The bill's whole round-off stays within ±₹100.
 */
export function roundOffOffer(entries: Payment[], total: number, autoRoundOff: number): { payTotal: number; adjust: number } | null {
  const s = paymentSummary(entries, total);
  if (s.tendered <= 0) return null;
  const cash = r2(entries.filter((p) => p.mode === "cash").reduce((sum, p) => sum + Math.max(0, p.amount), 0));
  const target = s.remaining > 0 ? s.tendered : s.tendered > total && cash === 0 ? s.tendered : null;
  if (target === null) return null;
  const adjust = r2(target - total);
  if (adjust === 0 || Math.abs(r2(autoRoundOff + adjust)) > MAX_ROUND_OFF) return null;
  return { payTotal: target, adjust };
}

/**
 * Apply a round-off the cashier chose. `seenTotal` is the total the payment screen
 * showed: if the bill changed since (another device added items), refuse rather
 * than quietly rounding the new items away.
 */
export function withManualRoundOff<T extends { total: number; roundOff: number }>(t: T, seenTotal: number, payTotal: number): T | string {
  if (Math.abs(t.total - seenTotal) > 0.005) return `This bill is now ${t.total.toLocaleString("en-IN")}. Take payment again.`;
  if (!Number.isFinite(payTotal) || payTotal <= 0) return "Enter what the guest paid";
  const roundOff = r2(t.roundOff + payTotal - t.total);
  if (Math.abs(roundOff) > MAX_ROUND_OFF) return `Round-off can't be more than ₹${MAX_ROUND_OFF} either way`;
  return { ...t, total: r2(payTotal), roundOff };
}
