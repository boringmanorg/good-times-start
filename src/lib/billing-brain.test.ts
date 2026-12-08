import { describe, expect, it } from "vitest";
import { ownerAdvice, pairIndex, settleChecks, suggestDishes } from "./billing-brain";
import type { CartLine, MenuItem, Order } from "./types";

const dish = (name: string, price: number, over: Partial<MenuItem> = {}): MenuItem => ({ id: name, name, category: "Mains", price, veg: true, gstRate: 5, station: "Kitchen", available: true, ...over });
const line = (name: string, qty = 1, price = 100): CartLine => ({ itemId: name, name, price, qty, veg: true, gstRate: 5, station: "Kitchen" });
const at = (hour: number) => new Date(2026, 11, 8, hour).getTime();
function bill(names: (string | [string, number, number])[], over: Partial<Order> = {}): Order {
  const lines = names.map((n) => (typeof n === "string" ? line(n) : line(n[0], n[1], n[2])));
  const subtotal = lines.reduce((t, l) => t + l.price * l.qty, 0);
  return { billNo: "POS/1", orderType: "dine-in", lines, subtotal, discountPct: 0, discountAmt: 0, cgst: 0, sgst: 0, roundOff: 0, total: subtotal, payments: [{ mode: "cash", amount: subtotal }], status: "settled", settledAt: at(13), createdAt: at(13), synced: true, ...over };
}

describe("checks before settling", () => {
  const base = { lines: [line("Tea", 2, 50)], discountPct: 0, discountLimit: 10 };
  it("says nothing about an ordinary bill", () => {
    expect(settleChecks(base)).toEqual([]);
    expect(settleChecks({ ...base, discountPct: 10 })).toEqual([]);
  });
  it("warns about a discount above the limit, but not the guest's own discount", () => {
    expect(settleChecks({ ...base, discountPct: 25 }).map((c) => c.id)).toEqual(["discount"]);
    expect(settleChecks({ ...base, discountPct: 25, guestDiscount: 25 })).toEqual([]);
  });
  it("warns about a no-payment bill, items taken off after the kitchen had them, ₹0 dishes and big quantities", () => {
    expect(settleChecks({ ...base, discountPct: 100 }).map((c) => c.id)).toEqual(["nc"]);
    expect(settleChecks({ ...base, removedQty: 2 })[0]?.text).toContain("2 items");
    expect(settleChecks({ ...base, lines: [line("Soup", 1, 0)] }).map((c) => c.id)).toEqual(["free_item"]);
    expect(settleChecks({ ...base, lines: [line("Roti", 15, 20)] }).map((c) => c.id)).toEqual(["quantity"]);
  });
  it("has nothing to say about an empty bill", () => {
    expect(settleChecks({ ...base, lines: [], discountPct: 100 })).toEqual([]);
  });
});

describe("dish suggestions", () => {
  const menu = [dish("Butter Chicken", 320), dish("Naan", 40), dish("Tea", 30), dish("Lassi", 80, { available: false })];
  const history = [
    ...Array.from({ length: 6 }, () => bill(["Butter Chicken", "Naan"])),
    ...Array.from({ length: 2 }, () => bill(["Butter Chicken", "Tea"])),
    ...Array.from({ length: 4 }, () => bill(["Butter Chicken", "Lassi"])),
    ...Array.from({ length: 10 }, () => bill(["Tea"])),
  ];
  const index = pairIndex(history);
  it("suggests what usually goes with the dish on the bill", () => {
    const s = suggestDishes(index, [line("Butter Chicken")], menu);
    expect(s.map((x) => x.item.name)).toEqual(["Naan"]);
    expect(s[0]?.because).toBe("Butter Chicken");
    expect(s[0]?.share).toBe(0.5);
  });
  it("never suggests a dish already on the bill, one that is switched off, or a rare pair", () => {
    expect(suggestDishes(index, [line("Butter Chicken"), line("Naan")], menu)).toEqual([]);
    expect(suggestDishes(index, [line("Tea")], menu)).toEqual([]);
  });
  it("counts only settled bills", () => {
    expect(pairIndex([bill(["A", "B"], { status: "void" })]).bills).toBe(0);
  });
});

describe("advice for the owner", () => {
  const menu = [dish("Butter Chicken", 320), dish("Naan", 40), dish("Paneer Tikka", 200), dish("Dal", 260), dish("Fish Fry", 280), dish("Kheer", 90, { category: "Desserts" })];
  const orders = [
    ...Array.from({ length: 12 }, (_, i) => bill([["Butter Chicken", 1, 320], ["Naan", 2, 40], ["Paneer Tikka", 1, 200]], { settledAt: at(i < 10 ? 13 : 20), createdAt: at(13) })),
    ...Array.from({ length: 8 }, () => bill([["Naan", 1, 40]])),
  ];
  it("is silent with too few bills", () => {
    expect(ownerAdvice({ orders: orders.slice(0, 3), menu, days: 30 })).toEqual([]);
  });
  it("names the top earner missing from Popular, unsold dishes, a combo and an under-priced best seller", () => {
    const a = ownerAdvice({ orders, menu, days: 30 });
    expect(a.find((x) => x.kind === "push")?.title).toBe("Put Butter Chicken on the Popular list");
    const drop = a.find((x) => x.kind === "drop");
    expect(drop?.title).toBe("3 dishes did not sell once");
    expect(drop?.detail).toContain("Dal");
    // Naan is on every bill and far cheaper than a usual dish, so the combo is the two real dishes.
    const combo = a.find((x) => x.kind === "combo");
    expect(combo?.title).toBe("Sell Butter Chicken and Paneer Tikka as a combo");
    expect(combo?.detail).toContain("12 bills");
    // Paneer Tikka ₹200 sells 12; Mains are around ₹260. Naan (₹40) is far below: a different kind of dish.
    expect(a.find((x) => x.kind === "price")?.title).toBe("Try ₹220 for Paneer Tikka");
  });
  it("does not call dishes unsold over a short period", () => {
    expect(ownerAdvice({ orders, menu, days: 1 }).some((x) => x.title.includes("did not sell"))).toBe(false);
  });
  it("points at discounts once they pass 5% of sales", () => {
    const cut = orders.map((o) => ({ ...o, discountPct: 10, discountAmt: o.subtotal * 0.1, total: o.subtotal * 0.9 }));
    expect(ownerAdvice({ orders: cut, menu, days: 30 }).find((x) => x.kind === "discount")?.title).toBe("Discounts took 10% of sales");
    expect(ownerAdvice({ orders, menu, days: 30 }).some((x) => x.kind === "discount")).toBe(false);
  });
  it("notices a smaller average bill and a dish that fell by half", () => {
    const before = Array.from({ length: 12 }, () => bill([["Butter Chicken", 2, 320], ["Naan", 2, 40], ["Dal", 2, 260]]));
    const now = Array.from({ length: 12 }, (_, i) => bill(i < 4 ? [["Butter Chicken", 1, 320], ["Dal", 1, 260]] : [["Butter Chicken", 1, 320]]));
    const a = ownerAdvice({ orders: now, before, menu, days: 30 });
    expect(a.some((x) => x.kind === "average")).toBe(true);
    expect(a.find((x) => x.title.includes("fallen by half"))?.title).toContain("Dal");
  });
});
