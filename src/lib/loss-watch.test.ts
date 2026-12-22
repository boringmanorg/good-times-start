import { describe, expect, it } from "vitest";
import { checkKey, kitchenQty, lossHeadline, lossWatch, missingNumbers, RULE_TODO, splitBillNo, withoutChecked } from "./loss-watch";
import type { CartLine, Kot, Order } from "./types";

const T0 = new Date(2026, 11, 8, 12).getTime();
const range = { from: T0 - 6 * 3_600_000, to: T0 + 12 * 3_600_000 };
const line = (name: string, qty: number, price: number): CartLine => ({ itemId: name, name, price, qty, veg: true, gstRate: 5, station: "Kitchen" });
let n = 0;
function bill(over: Partial<Order> = {}): Order {
  n += 1;
  const lines = over.lines ?? [line("Tea", 2, 50)];
  const subtotal = lines.reduce((t, l) => t + l.price * l.qty, 0);
  return {
    id: n, uid: `u${n}`, billNo: `POS/${String(n).padStart(4, "0")}`, orderType: "dine-in", tableLabel: "T1", lines, subtotal,
    discountPct: 0, discountAmt: 0, cgst: 0, sgst: 0, roundOff: 0, total: subtotal, payments: [{ mode: "upi", amount: subtotal }],
    status: "settled", settledAt: T0, createdAt: T0 - 3_600_000, synced: true, closedBy: "Asha", ...over,
  };
}
const kot = (o: Order, lines: [string, number][], kind: "order" | "cancel" = "order"): Kot => ({
  uid: `k${Math.random()}`, orderId: o.id ?? 0, orderUid: o.uid!, billNo: o.billNo, station: "Kitchen", kind,
  lines: lines.map(([name, qty]) => ({ name, qty })), status: "served", createdAt: T0 - 1_800_000,
});
const rules = (w: ReturnType<typeof lossWatch>) => w.alerts.map((a) => a.rule);

describe("loss watch", () => {
  it("is clear when every bill is ordinary", () => {
    const a = bill(), b = bill();
    const w = lossWatch({ orders: [a, b], kots: [kot(a, [["Tea", 2]])], range });
    expect(w.alerts).toEqual([]);
    expect(w.level).toBe("clear");
  });

  it("puts a paid bill that was cancelled later at the top, with its value", () => {
    const o = bill({ status: "void", voidReason: "guest left" });
    const w = lossWatch({ orders: [bill(), o], kots: [], range });
    expect(w.alerts[0]?.rule).toBe("paid_then_cancelled");
    expect(w.alerts[0]?.amount).toBe(100);
    expect(w.level).toBe("act");
    expect(w.toCheck).toBe(100);
  });

  it("tells a printed-then-cancelled bill from one cancelled before any print", () => {
    const printed = bill({ status: "void", payments: [], settledAt: undefined as never, cancelledAt: T0 });
    delete printed.settledAt;
    const unprinted = bill({ status: "void", billNo: "", payments: [], cancelledAt: T0, kotSubmittedQty: { Tea: 2 } });
    delete unprinted.settledAt;
    const never = bill({ status: "void", billNo: "", payments: [], cancelledAt: T0 });
    delete never.settledAt;
    const w = lossWatch({ orders: [printed, unprinted, never], kots: [], range });
    expect(w.alerts.find((a) => a.rule === "printed_then_cancelled")?.bills).toHaveLength(1);
    expect(w.alerts.find((a) => a.rule === "cancelled_after_kitchen")?.bills).toHaveLength(1);
    expect(w.alerts.flatMap((a) => a.bills)).toHaveLength(2);
  });

  it("finds dishes the kitchen made that are not on the settled bill", () => {
    const o = bill({ lines: [line("Roti", 2, 20), line("Dal", 1, 180)] });
    const w = lossWatch({ orders: [o], kots: [kot(o, [["Roti", 4], ["Dal", 1]])], range });
    const a = w.alerts.find((x) => x.rule === "kitchen_more_than_billed");
    expect(a?.bills[0]?.note).toContain("2 × Roti");
    expect(a?.amount).toBe(40);
  });

  it("does not flag dishes the kitchen was told to stop, and lists the removal instead", () => {
    const o = bill({ lines: [line("Roti", 2, 20)] });
    const w = lossWatch({ orders: [o], kots: [kot(o, [["Roti", 4]]), kot(o, [["Roti", 2]], "cancel")], range });
    expect(rules(w)).toEqual(["items_cancelled"]);
  });

  it("judges a split bill with all its parts", () => {
    const parent = bill({ lines: [line("Roti", 1, 20)] });
    const part = bill({ lines: [line("Roti", 3, 20)], splitOf: parent.uid });
    const tickets = [kot(parent, [["Roti", 4]])];
    expect(rules(lossWatch({ orders: [parent, part], kots: tickets, range }))).toEqual([]);
    expect(rules(lossWatch({ orders: [parent], parts: [part], kots: tickets, range }))).toEqual([]);
    expect(rules(lossWatch({ orders: [parent], kots: tickets, range }))).toEqual(["kitchen_more_than_billed"]);
  });

  it("lists discounts above the limit but not a guest's own standing discount", () => {
    const big = bill({ discountPct: 25, discountAmt: 25, total: 75, payments: [{ mode: "cash", amount: 75 }] });
    const guest = bill({ discountPct: 15, discountAmt: 15, total: 85, payments: [{ mode: "cash", amount: 85 }], customerId: "9876543210" });
    const small = bill({ discountPct: 10, discountAmt: 10, total: 90, payments: [{ mode: "cash", amount: 90 }] });
    const w = lossWatch({ orders: [big, guest, small], kots: [], range, discountLimit: 10, guestDiscounts: new Map([["9876543210", 15]]) });
    const a = w.alerts.find((x) => x.rule === "large_discount");
    expect(a?.bills.map((b) => b.billNo)).toEqual([big.billNo]);
    expect(a?.amount).toBe(25);
  });

  it("lists bills closed without payment at the value of the food", () => {
    const nc = bill({ payments: [] });
    const free = bill({ discountPct: 100, discountAmt: 100, total: 0, payments: [] });
    const a = lossWatch({ orders: [nc, free], kots: [], range }).alerts.find((x) => x.rule === "complimentary");
    expect(a?.bills).toHaveLength(2);
    expect(a?.amount).toBe(200);
  });

  it("flags a hand round-off but not rounding to the rupee", () => {
    const auto = bill({ roundOff: -0.4 });
    const hand = bill({ roundOff: -20 });
    const a = lossWatch({ orders: [auto, hand], kots: [], range }).alerts.find((x) => x.rule === "round_off");
    expect(a?.bills.map((b) => b.billNo)).toEqual([hand.billNo]);
    expect(a?.amount).toBe(20);
  });

  it("makes a payment correction high only when the total went down", () => {
    const snap = (total: number, mode: "cash" | "upi") => ({ discountPct: 0, discountAmt: 0, taxable: total, cgst: 0, sgst: 0, serviceCharge: 0, roundOff: 0, total, payments: [{ mode, amount: total }] });
    const moved = bill({ amendments: [{ at: T0, by: "Owner", reason: "wrong mode", from: snap(100, "cash"), to: snap(100, "upi") }] as never });
    const lower = bill({ amendments: [{ at: T0, by: "Owner", reason: "discount missed", from: snap(100, "cash"), to: snap(60, "cash") }] as never });
    expect(lossWatch({ orders: [moved], kots: [], range }).alerts[0]?.severity).toBe("low");
    const w = lossWatch({ orders: [lower], kots: [], range });
    expect(w.alerts[0]?.severity).toBe("high");
    expect(w.alerts[0]?.amount).toBe(40);
  });

  it("leaves room bills out of old running bills", () => {
    const now = T0;
    const table = bill({ status: "held", createdAt: now - 13 * 3_600_000, payments: [] });
    const room = bill({ status: "held", createdAt: now - 50 * 3_600_000, payments: [], tableSection: "Rooms" });
    const fresh = bill({ status: "held", createdAt: now - 2 * 3_600_000, payments: [] });
    const a = lossWatch({ orders: [], kots: [], running: [table, room, fresh], range, now }).alerts.find((x) => x.rule === "old_running");
    expect(a?.bills.map((b) => b.billNo)).toEqual([table.billNo]);
  });

  it("names a login that cancels far more than the rest", () => {
    const orders = [
      ...Array.from({ length: 20 }, () => bill({ closedBy: "Asha" })),
      ...Array.from({ length: 5 }, () => bill({ closedBy: "Ravi" })),
      ...Array.from({ length: 4 }, () => { const o = bill({ closedBy: "Ravi", status: "void", billNo: "", payments: [] }); delete o.settledAt; return o; }),
    ];
    const w = lossWatch({ orders, kots: [], range });
    expect(w.staff[0]?.name).toBe("Ravi");
    expect(w.staff[0]?.flags[0]).toContain("Cancelled 4 bills");
    expect(w.staff.find((s) => s.name === "Asha")?.flags).toEqual([]);
    expect(rules(w)).toContain("staff_pattern");
  });
});

describe("bill numbers", () => {
  it("splits a number into its series and count", () => {
    expect(splitBillNo("POS/0136")).toEqual({ series: "POS/", n: 136, width: 4 });
    expect(splitBillNo("draft")).toBeNull();
  });
  it("finds numbers with no bill, ignoring ones known elsewhere", () => {
    expect(missingNumbers(["POS/0001", "POS/0002", "POS/0005"])).toEqual(["POS/0003", "POS/0004"]);
    expect(missingNumbers(["POS/0001", "POS/0005"], ["POS/0002", "POS/0003", "POS/0004"])).toEqual([]);
    expect(missingNumbers(["POS/0001", "TBX/0007"])).toEqual([]);
  });
  it("ignores a series that jumps (a reset), instead of listing thousands", () => {
    expect(missingNumbers(["POS/0002", "POS/5000"])).toEqual([]);
  });
  it("nets cancel tickets off what the kitchen made", () => {
    const k = (kind: "order" | "cancel", qty: number): Kot => ({ orderId: 1, billNo: "", station: "K", kind, lines: [{ name: "Roti", qty }], status: "served", createdAt: 0 });
    expect(kitchenQty([k("order", 4), k("cancel", 1)]).get("Roti")).toBe(3);
  });

  it("says in one line what there is to check, and what to do about each finding (owner, 22 Dec 2026)", () => {
    const nc = bill({ discountPct: 100, discountAmt: 4870, total: 0, payments: [], lines: [line("Thali", 10, 487)] });
    const paidVoid = bill({ status: "void", cancelledAt: T0, voidReason: "guest left" });
    const w = lossWatch({ orders: [nc, paidVoid], kots: [], range });
    expect(lossHeadline(w)).toBe("2 items worth ₹4,970 to check. Biggest: Bills closed without payment (NC), ₹4,870.");
    expect(w.alerts.every((a) => a.todo === RULE_TODO[a.rule] && a.todo.length > 20)).toBe(true);
    expect(lossHeadline(lossWatch({ orders: [bill()], kots: [], range }))).toBe("Nothing unusual in this period.");
  });

  it("works the list down: checked bills drop out, and the level follows what is left", () => {
    const nc = bill({ discountPct: 100, discountAmt: 100, total: 0, payments: [] });
    const paidVoid = bill({ status: "void", cancelledAt: T0 });
    const w = lossWatch({ orders: [nc, paidVoid], kots: [], range });
    expect(w.level).toBe("act");
    const after = withoutChecked(w, new Set([checkKey("paid_then_cancelled", paidVoid.uid!)]));
    expect(after.hidden).toBe(1);
    expect(after.level).toBe("watch");
    expect(after.alerts.map((a) => a.rule)).toEqual(["complimentary"]);
    const done = withoutChecked(w, new Set([checkKey("paid_then_cancelled", paidVoid.uid!), checkKey("complimentary", nc.uid!)]));
    expect([done.level, done.alerts.length, done.toCheck, done.hidden]).toEqual(["clear", 0, 0, 2]);
  });
});
