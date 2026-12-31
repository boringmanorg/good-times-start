import { describe, expect, it } from "vitest";
import { closingReport, closingText } from "./closing-report";
import type { CartLine, Order } from "./types";

const line = (name: string, price: number, qty = 1): CartLine => ({ itemId: name, name, price, qty, veg: true, gstRate: 0, station: "Indian" }) as CartLine;
const range = { from: 1_000, to: 2_000 };
let n = 0;
const bill = (o: Partial<Order>): Order => ({
  uid: `u${++n}`, billNo: `TAB/000${n}`, orderType: "dine-in", lines: [line("Dal", 100)], subtotal: 100, discountPct: 0, discountAmt: 0, cgst: 0, sgst: 0,
  roundOff: 0, total: 100, payments: [{ mode: "cash", amount: 100 }], status: "settled", createdAt: 1_500, settledAt: 1_500, synced: true, closedBy: "Reception", ...o });
const info = { restaurant: "TAB Bistro", day: "Thu, 31 Dec 2026" };

describe("closing report", () => {
  it("adds up one overall sales figure and never splits it by payment", () => {
    const r = closingReport([bill({}), bill({ total: 90, discountPct: 10, discountAmt: 10, payments: [{ mode: "upi", amount: 90 }] }), bill({ settledAt: 5_000 })], range);
    expect(r).toMatchObject({ sales: 190, bills: 2, discount: 10, discounted: 1 });
    expect(closingText(r, info)).toContain("*Sales: ₹190* (2 bills)\nDiscounts: ₹10 on 1 bill");
    expect(closingText(r, info)).not.toMatch(/cash|upi/i);
  });
  it("counts a bill once when it arrives twice", () => { const b = bill({}); expect(closingReport([b, { ...b }], range).bills).toBe(1); });
  it("keeps complimentary bills apart from discounts", () => {
    const r = closingReport([bill({ discountPct: 100, discountAmt: 100, total: 0, payments: [] })], range);
    expect(r).toMatchObject({ discount: 0, discounted: 0, sales: 0 });
    expect(closingText(r, info)).toContain("*Complimentary (NC): 1*, worth ₹100");
  });
  it("lists cancelled bills by the time they were cancelled, with reason and login", () => {
    const r = closingReport([bill({ billNo: "TAB/0044", status: "void", createdAt: 10, settledAt: undefined as never, cancelledAt: 1_200, voidReason: "Guest *left*\nearly", total: 250 }), bill({ status: "void", cancelledAt: 9_000 })], range);
    expect(closingText(r, info)).toContain("*Cancelled bills: 1*, worth ₹250\n• TAB/0044: ₹250. Guest left early – Reception");
  });
  it("shows an edit made today on a bill settled yesterday, without counting it as today's sale", () => {
    const base = { discountPct: 0, discountAmt: 0, taxable: 0, cgst: 0, sgst: 0, serviceCharge: 0, roundOff: 0, payments: [] };
    const r = closingReport([bill({ billNo: "TAB/0009", settledAt: 500, createdAt: 400, amendments: [{ at: 1_100, by: "Owner", reason: "Wrong naan count", from: { ...base, total: 180, lines: [line("Naan", 60, 3)] }, to: { ...base, total: 120, lines: [line("Naan", 60, 2)] } }] })], range);
    expect(r.bills).toBe(0);
    expect(closingText(r, info)).toContain("*Edited after settling: 1*\n• TAB/0009: ₹180 → ₹120 (removed 1 × Naan). Wrong naan count – Owner");
  });
  it("shows running bills and the time only while the day is open", () => {
    const r = closingReport([bill({ status: "held", total: 340 })], range);
    expect(closingText(r, { ...info, live: true, now: 1_600 })).toContain("Running now: 1 bill, ₹340");
    expect(closingText(r, info)).not.toContain("Running now");
    expect(closingText(r, info)).toContain("No complimentary, cancelled or edited bills.");
  });
  it("never carries a guest's name or number", () =>
    expect(closingText(closingReport([bill({ customer: { name: "Asha", phone: "9876543210" }, status: "void", cancelledAt: 1_500 })], range), info)).not.toMatch(/Asha|98765/));
  it("stays short on a bad day", () =>
    expect(closingText(closingReport(Array.from({ length: 20 }, () => bill({ status: "void", cancelledAt: 1_500 })), range), info)).toContain("• and 12 more in the app"));
});
