import { describe, expect, it } from "vitest";
import { foodCost } from "./tools-logic";

describe("food cost calculator", () => {
  const lines = [{ name: "Paneer", qty: 0.15, unitPrice: 380 }, { name: "Butter", qty: 0.03, unitPrice: 520 }, { name: "", qty: 0, unitPrice: 99 }];
  it("costs a plate and works on the price without GST", () => {
    const r = foodCost(lines, 300, { gstPct: 5, inclusive: true, targetPct: 30 });
    expect(r.cost).toBe(72.6);
    expect(r.netPrice).toBeCloseTo(285.71, 2);
    expect(r.foodCost).toBeCloseTo(0.254, 3);
    expect(r.priceForTarget).toBe(255); // 72.6/0.3 = 242 → ×1.05 = 254.1 → 255
  });
  it("handles prices without GST, no price and bad input", () => {
    expect(foodCost(lines, 300, { gstPct: 5, inclusive: false, targetPct: 30 }).netPrice).toBe(300);
    expect(foodCost(lines, 0, { gstPct: 5, inclusive: true, targetPct: 30 }).foodCost).toBeNull();
    expect(foodCost([{ name: "x", qty: NaN, unitPrice: 10 }], 100, { gstPct: 5, inclusive: true, targetPct: 30 }).cost).toBe(0);
    expect(foodCost(lines, 300, { gstPct: 5, inclusive: true, targetPct: 0 }).priceForTarget).toBeNull();
  });
});
