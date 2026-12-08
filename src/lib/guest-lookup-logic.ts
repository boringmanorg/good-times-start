/**
 * "Find my order" on the guest page (owner, 9 Dec 2026): a guest types the mobile number they
 * ordered with and picks the date, and sees that day's orders, live or past, up to LOOKUP_DAYS
 * back. Older bills are asked for at the helpdesk. The cloud (guest_orders_lookup) applies the same
 * window and never returns the order's private link, so a lookup can't cancel or pay for an order.
 */
import type { GuestLine, GuestStatus } from "./guest-order-logic";

export const LOOKUP_DAYS = 7;
export const HELPDESK_EMAIL = "admin@xtsy.one";

export interface FoundOrder {
  code: string; qrNo: number | null; status: GuestStatus; reason: string; channel: string; orderType: string | null;
  tableLabel: string | null; lines: GuestLine[]; subtotal: number; payment: string; payState: string | null;
  billNo: string | null; createdAt: string; updatedAt: string;
  bill: { billNo: string | null; status: string | null; subtotal: number | null; discountAmt: number | null; cgst: number | null; sgst: number | null; roundOff: number | null; total: number | null; settledAt: number | null } | null;
}

/** Ten digits as dialled in India, whatever was typed around them (+91, spaces, dashes). */
export function lookupPhone(typed: string): string | null {
  const digits = typed.replace(/\D/g, "");
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return ten.length === 10 && (digits.length === 10 || /^(91|0)\d{10}$/.test(digits)) ? ten : null;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Calendar day in India (the restaurant's day), as YYYY-MM-DD. */
export function indiaDay(at: number): string {
  const d = new Date(at + 5.5 * 3_600_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Today first, then each of the seven days before it. */
export function lookupDays(now: number): { value: string; label: string }[] {
  return Array.from({ length: LOOKUP_DAYS + 1 }, (_, i) => {
    const at = now - i * 86_400_000;
    const value = indiaDay(at);
    const label = i === 0 ? "Today" : i === 1 ? "Yesterday"
      : new Date(at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
    return { value, label };
  });
}

export function lookupProblem(typedPhone: string, day: string, now: number): string | null {
  if (!lookupPhone(typedPhone)) return "Type the 10-digit mobile number you ordered with.";
  if (!lookupDays(now).some((d) => d.value === day)) return olderBillsNote();
  return null;
}

export function olderBillsNote(): string {
  return `Orders are shown here for ${LOOKUP_DAYS} days. For an older bill, write to ${HELPDESK_EMAIL} with your mobile number and the date.`;
}

/** Still moving: worth refreshing while the guest watches. */
export function isLiveOrder(status: GuestStatus): boolean {
  return status === "new" || status === "accepted" || status === "ready";
}
