import { describe, expect, it } from "vitest";
import { classify, costingSummary, dishCosts, ingredientImpact, materialPrices, withSales, atPrice } from "./costing-logic";
import type { Material, MenuItem, Order, StockEntry } from "./types";

const DAY = 86_400_000;
const now = 100 * DAY;
const materials: Material[] = [
  { id: "paneer", name: "Paneer", unit: "kg", lowStockLevel: 0, costPerUnit: 300 },
  { id: "butter", name: "Butter", unit: "kg", lowStockLevel: 0, costPerUnit: 500 },
  { id: "flour", name: "Flour", unit: "kg", lowStockLevel: 0 },
];
const buy = (id: string, at: number, materialId: string, qty: number, unitCost: number, extra: Partial<StockEntry> = {}): StockEntry => ({ id, type: "purchase", at, items: [{ materialId, qty, unitCost }], ...extra });
const entries: StockEntry[] = [
  buy("p1", now - 40 * DAY, "paneer", 10, 320),
  buy("p2", now - 2 * DAY, "paneer", 5, 380),
  buy("p3", now - 1 * DAY, "paneer", 50, 999, { approval: { status: "pending" } as NonNullable<StockEntry["approval"]> }),
];
const menu: MenuItem[] = [
  { id: "pbm", name: "Paneer Butter Masala", category: "Gravy", price: 300, veg: true, gstRate: 5, station: "Main", available: true, recipe: [{ materialId: "paneer", qty: 0.15 }, { materialId: "butter", qty: 0.02 }] },
  { id: "naan", name: "Naan", category: "Bread", price: 60, veg: true, gstRate: 5, station: "Tandoor", available: true, variants: [{ id: "plain", name: "Plain", price: 60 }, { id: "butter", name: "Butter", price: 80, recipe: [{ materialId: "butter", qty: 0.01 }] }], recipe: [{ materialId: "flour", qty: 0.1 }] },
  { id: "tea", name: "Tea", category: "Drinks", price: 40, veg: true, gstRate: 5, station: "Bar", available: true },
];

describe("materialPrices", () => {
  it("uses the latest approved purchase and remembers the one before", () => {
    const p = materialPrices(materials, entries, "latest", now);
    expect(p.get("paneer")).toMatchObject({ cost: 380, previous: 320, source: "purchase" });
    expect(p.get("butter")).toMatchObject({ cost: 500, source: "saved" });
    expect(p.get("flour")).toMatchObject({ cost: 0, source: "none" });
  });
  it("averages by quantity over the window", () => {
    expect(materialPrices(materials, entries, "average", now, 90).get("paneer")!.cost).toBeCloseTo((10 * 320 + 5 * 380) / 15, 2);
    expect(materialPrices(materials, entries, "average", now, 30).get("paneer")!.cost).toBe(380);
  });
});

describe("dishCosts", () => {
  const prices = materialPrices(materials, entries, "latest", now);
  const rows = dishCosts(menu, materials, prices, { target: 0.3, inclusive: false });
  it("costs each dish and each portion, flags missing prices", () => {
    const pbm = rows.find((r) => r.key === "pbm")!;
    expect(pbm.cost).toBe(67); // 0.15×380 + 0.02×500
    expect(pbm.foodCost).toBeCloseTo(0.223, 3);
    expect(pbm.margin).toBe(233);
    expect(pbm.costChange).toBe(9); // 0.15 × (380−320)
    expect(pbm.priceForTarget).toBeNull(); // already under 30%
    const butterNaan = rows.find((r) => r.key === "naan:butter")!;
    expect(butterNaan.cost).toBe(5);
    expect(butterNaan.missingPrices).toBe(1);
    expect(rows.find((r) => r.key === "tea")!.hasRecipe).toBe(false);
  });
  it("works on the price without GST when menu prices include it", () => {
    const inc = dishCosts(menu, materials, prices, { target: 0.2, inclusive: true }).find((r) => r.key === "pbm")!;
    expect(inc.netPrice).toBeCloseTo(285.71, 2);
    expect(inc.priceForTarget).toBe(355); // 67/0.2 = 335 → ×1.05 = 351.75 → 355
    expect(atPrice(inc, 355, true, 5).foodCost).toBeLessThanOrEqual(0.2);
  });
  it("adds sales, classifies the menu and sums up", () => {
    const order = (lines: Order["lines"]): Order => ({ billNo: "1", orderType: "dine-in", status: "settled", lines, discountPct: 0 } as unknown as Order);
    const line = (itemId: string, price: number, qty: number, menuItemId?: string) => ({ itemId, ...(menuItemId ? { menuItemId } : {}), name: itemId, price, qty, veg: true, gstRate: 5, station: "x" });
    const sold = withSales(rows, [order([line("pbm", 300, 10), line("naan|v:butter", 80, 30, "naan"), line("naan|v:plain", 60, 1)])], menu);
    expect(sold.find((r) => r.key === "naan:butter")!.sold).toBe(30);
    expect(sold.find((r) => r.key === "pbm")!.revenue).toBe(3000);
    const q = Object.fromEntries(sold.map((r) => [r.key, r.quadrant]));
    expect(q["pbm"]).toBe("star");
    expect(q["naan:butter"]).toBe("unsold");
    expect(q["naan:plain"]).toBe("unsold"); // flour has no price: never classified
    expect(q["tea"]).toBe("unsold");
    const s = costingSummary(sold, 0.3);
    expect(s.withRecipe).toBe(3);
    expect(s.ingredientCost).toBe(67 * 10);
    expect(s.missingPrices).toBe(2);
    expect(ingredientImpact(sold)[0]!.materialId).toBe("paneer");
    expect(classify([])).toEqual([]);
  });
});
