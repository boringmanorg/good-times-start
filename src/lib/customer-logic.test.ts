import { describe, expect, it } from "vitest";
import { customerStats, earnedPoints, normalisePhone, pointsAdjustmentProblem } from "./customer-logic";
import type { Order } from "./types";

const bill = (phone: string, total: number, payments: Order["payments"], extra: Partial<Order> = {}): Order => ({
  billNo: "B", orderType: "dine-in", lines: [{ itemId: "x", name: "Meal", price: total, qty: 1, veg: true, gstRate: 0, station: "k" }], subtotal: total, discountPct: 0, discountAmt: 0, cgst: 0, sgst: 0, roundOff: 0,
  total, payments, status: "settled", createdAt: 100, synced: true, customer: { phone }, ...extra,
});

describe("customers", () => {
  it("matches phone numbers however they're typed", () => {
    expect(normalisePhone("+91 98765 43210")).toBe("9876543210");
    expect(normalisePhone("09876543210")).toBe("9876543210");
    expect(normalisePhone("12345")).toBeNull();
  });

  it("blocks only new points on the signed-in staff member's own mobile number", () => {
    expect(pointsAdjustmentProblem("9876543210", "+91 98765 43210", 50)).toBe("You can't add points to your own mobile number.");
    expect(pointsAdjustmentProblem("9876543210", "9876543210", -20)).toBeNull();
    expect(pointsAdjustmentProblem("1111111111", "9876543210", 50)).toBeNull();
    expect(pointsAdjustmentProblem("9876543210", "", 50)).toBeNull();
  });

  it("earns 1% on discounted settled value from the sixth visit, excluding points redeemed", () => {
    const order = bill("x", 1180, [{ mode: "points", amount: 20 }, { mode: "upi", amount: 1160 }], { subtotal: 1500, discountAmt: 300, taxable: 1200 });
    expect(earnedPoints(order, 1, false)).toBe(0);
    expect(earnedPoints(order, 1, true)).toBe(11);
    expect(earnedPoints(order, 0, true)).toBe(0);
  });

  it("awards loyalty only from the sixth settled visit, in chronological order", () => {
    const orders = Array.from({ length: 6 }, (_, index) => bill("9876543210", 1000, [{ mode: "cash", amount: 1000 }], { createdAt: (6 - index) * 10, subtotal: 1000, taxable: 1000 }));
    const stats = customerStats({ id: "9876543210", pointsAdjustment: 0, duesPaid: [] }, orders, 1);
    expect(stats.visits).toBe(6);
    expect(stats.pointsEarned).toBe(10);
    expect(stats.points).toBe(10);
  });

  it("works out visits, points, dues and ratings from bills", () => {
    const orders = [
      bill("+91 98765 43210", 1000, [{ mode: "cash", amount: 1000 }], { createdAt: 10, feedback: { rating: 5, at: 1 } }),
      bill("9876543210", 600, [{ mode: "points", amount: 30 }, { mode: "credit", amount: 570 }], { createdAt: 20, feedback: { rating: 4, at: 2 } }),
      bill("9876543210", 999, [{ mode: "cash", amount: 999 }], { status: "void" }),
      bill("1111111111", 500, [{ mode: "cash", amount: 500 }]),
    ];
    const stats = customerStats({ id: "9876543210", pointsAdjustment: 5, duesPaid: [{ id: "p", amount: 200, mode: "upi", at: 30 }] }, orders, 5);
    expect(stats).toMatchObject({ visits: 2, spent: 1600, lastVisit: 20, pointsEarned: 0, pointsRedeemed: 30, points: 0, dueOwed: 570, duePaid: 200, due: 370, averageRating: 4.5 });
  });

  it("earns points only on money really received, not gift cards or pay-later dues", () => {
    const order = bill("x", 1000, [{ mode: "gift_card", amount: 600 }, { mode: "credit", amount: 300 }, { mode: "cash", amount: 100 }], { taxable: 1000 });
    expect(earnedPoints(order, 10, true)).toBe(10);
    expect(earnedPoints(bill("x", 500, [{ mode: "credit", amount: 500 }], { taxable: 500 }), 10, true)).toBe(0);
  });

  it("never earns more than the bill total, even if the taxable value is inflated", () => {
    const order = bill("x", 100, [{ mode: "cash", amount: 100 }], { subtotal: 100000, taxable: 100000 });
    expect(earnedPoints(order, 1, true)).toBe(1);
  });

  it("earns no points on a settled bill until it has an official bill number, then earns them", () => {
    const orders = Array.from({ length: 6 }, (_, i) => bill("9876543210", 1000, [{ mode: "cash", amount: 1000 }], { createdAt: i, billNo: i === 5 ? "" : "B" }));
    expect(customerStats({ id: "9876543210" }, orders, 1).pointsEarned).toBe(0);
    orders[5] = { ...orders[5]!, billNo: "POS/0099" };
    expect(customerStats({ id: "9876543210" }, orders, 1).pointsEarned).toBe(10);
  });

  it("keeps a new counter-added guest at zero until an admin approves points", () => {
    const orders = Array.from({ length: 8 }, (_, i) => bill("9876543210", 1000, [{ mode: "cash", amount: 1000 }], { createdAt: i }));
    expect(customerStats({ id: "9876543210", pointsApproved: false }, orders, 1)).toMatchObject({ visits: 8, pointsEarned: 0, points: 0 });
    expect(customerStats({ id: "9876543210", pointsApproved: true }, orders, 1).pointsEarned).toBe(30);
    expect(customerStats({ id: "9876543210", pointsApproved: false, pointsAdjustment: 7 }, orders, 1).points).toBe(7);
  });

  it("leaves existing guests' points treatment unchanged when no approval flag is stored", () => {
    const orders = Array.from({ length: 6 }, (_, i) => bill("9876543210", 1000, [{ mode: "cash", amount: 1000 }], { createdAt: i }));
    expect(customerStats({ id: "9876543210" }, orders, 1).pointsEarned).toBe(10);
  });

  it("counts a manager-entered sale as a visit but never mints its points", () => {
    const orders = Array.from({ length: 7 }, (_, i) => bill("9876543210", 1000, [{ mode: "cash", amount: 1000 }], {
      createdAt: i,
      loyaltyEligible: i === 5 ? false : true,
    }));
    const stats = customerStats({ id: "9876543210" }, orders, 1);
    expect(stats.visits).toBe(7);
    expect(stats.pointsEarned).toBe(10);
  });
});

import { linesMatchSubtotal as lms } from "./customer-logic";
describe("points only from bills that add up", () => {
  const line = { itemId: "a", name: "Tea", price: 50, qty: 2, veg: true, gstRate: 5, station: "k" };
  it("accepts a bill whose subtotal is its items", () => { expect(lms({ lines: [line], subtotal: 100 })).toBe(true); });
  it("refuses a bill whose subtotal is more than its items", () => { expect(lms({ lines: [line], subtotal: 5000 })).toBe(false); });
  it("refuses a bill with no items", () => { expect(lms({ lines: [], subtotal: 0 })).toBe(false); });
});
