/**
 * The three things Reception does here: check in, collect, check out. Pure; tested in desk.test.ts.
 * ZimmerStack stays the one record of the money, so an action counts only once ZimmerStack has taken it.
 */
import type { GuestLine } from "./live";
import { rupees } from "./board";

export const PAID_BY = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  net_banking: "Net banking",
} as const;
export type PaidBy = keyof typeof PAID_BY;
export type DeskAction =
  | { kind: "check_in"; booking: number }
  | { kind: "check_out"; booking: number }
  | { kind: "collect"; booking: number; amount: number; paidBy: PaidBy; transactionId: string };
/** Sends one action to ZimmerStack and answers once it is recorded there, or throws with the reason. */
export type Send = (a: DeskAction) => Promise<void>;

export type DeskList = "arrivals" | "house" | "departures";
/** Who belongs on a list. The work still to do comes first. */
export function deskList(all: GuestLine[], list: DeskList, today: string): GuestLine[] {
  const done = (g: GuestLine) => (list === "arrivals" ? g.state !== "due" : g.state === "out");
  return all
    .filter((g) =>
      list === "arrivals"
        ? g.arrives === today || (g.arrives < today && g.state === "due")
        : list === "house"
          ? g.state === "in"
          : g.leaves === today,
    )
    .sort((a, b) => Number(done(a)) - Number(done(b)));
}
/** How many on a list still need Reception. */
export const toDo = (all: GuestLine[], list: DeskList, today: string) =>
  deskList(all, list, today).filter((g) =>
    list === "arrivals" ? g.state === "due" : g.state !== "out",
  ).length;

export type Next = "check_in" | "collect" | "check_out";
/** What can be done for a booking now, the first one being the natural next step. */
export function nextSteps(g: GuestLine, today: string): Next[] {
  if (g.state === "out") return [];
  const steps: Next[] = [];
  if (g.state === "due" && g.arrives <= today) steps.push("check_in");
  if (g.balance > 0) steps.push("collect");
  if (g.state === "in" && g.balance <= 0) steps.push("check_out");
  return steps;
}

/** What is wrong with a payment before it is sent, or null. */
export function paymentProblem(
  balance: number,
  amount: number,
  paidBy: PaidBy,
  transactionId: string,
): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return "Type the amount the guest paid.";
  if (Math.round(amount * 100) > Math.round(balance * 100))
    return `The guest owes ${rupees(balance)}. Type that or less.`;
  if (paidBy !== "cash" && !transactionId.trim()) return "Type the transaction ID.";
  return null;
}

/** Minutes since the whole hotel was last read. Lists older than this must not be printed unnoticed. */
export const FRESH_MINUTES = 10;
export const minutesOld = (made: string, now = Date.now()) =>
  Math.max(0, Math.round((now - Date.parse(made)) / 60_000));
