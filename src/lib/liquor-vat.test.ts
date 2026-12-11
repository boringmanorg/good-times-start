import { describe, expect, it } from "vitest";
import { computeTotals, settledValueProblem } from "./billing";
import { buildLine, draftFromItem, itemFromDraft } from "./menu-logic";
import { gstByRate, liquorVatTotals, orderRateBuckets, untaxedSales } from "./report-logic";
import { billSlip } from "./slip";
import type { CartLine, MenuItem, Order, RestaurantSettings } from "./types";

const food: CartLine = { itemId: "f", name: "Chilli chicken", price: 300, qty: 1, veg: false, gstRate: 5, station: "Kitchen" };
const beer: CartLine = { itemId: "b", name: "Beer 650ml", price: 250, qty: 2, veg: true, gstRate: 0, vatRate: 20, station: "Bar" };

describe("liquor under state VAT (Bar / Pub)", () => {
  it("bills food under GST and liquor under VAT, apart", () => {
    const t = computeTotals([food, beer]);
    expect(t.taxable).toBe(300);
    expect(t.cgst).toBe(7.5);
    expect(t.sgst).toBe(7.5);
    expect(t.vatTaxable).toBe(500);
    expect(t.vat).toBe(100);
    expect(t.total).toBe(915);
    expect(settledValueProblem(t)).toBeNull();
  });

  it("leaves bills without liquor exactly as before", () => {
    const t = computeTotals([food], 10, 5);
    expect(t.vatTaxable).toBeUndefined();
    expect(t.vat).toBeUndefined();
    // 270 food + 13.5 service charge, GST 5% on both = 14.18 → 297.68 → 298
    expect(t).toMatchObject({ taxable: 270, serviceCharge: 13.5, total: 298 });
  });

  it("works with discounts, service charge and prices that include tax", () => {
    const t = computeTotals([food, beer], 10, 10, { inclusive: true });
    expect(t.vatTaxable).toBeCloseTo(375, 2); // 450 incl. 20% VAT
    expect(t.vat).toBeCloseTo(75, 2);
    expect(t.taxable).toBeCloseTo(257.14, 2); // 270 incl. 5% GST
    // service charge on food + liquor value; GST only on the food's share
    expect(t.serviceCharge).toBeCloseTo(63.21, 2);
    expect(settledValueProblem(t)).toBeNull();
  });

  it("keeps VAT on liquor when the outlet bills without GST", () => {
    const t = computeTotals([food, beer], 0, 0, { exempt: true });
    expect(t.cgst).toBe(0);
    expect(t.vat).toBe(100);
    expect(t.total).toBe(900);
  });

  it("puts a dish's VAT rate on its bill line, with no GST", () => {
    const item: MenuItem = { id: "beer", name: "Beer", category: "Bar", price: 250, veg: true, gstRate: 18, station: "Bar", available: true, vatRate: 22 };
    expect(buildLine(item, "dine-in")).toMatchObject({ gstRate: 0, vatRate: 22 });
    const { vatRate: _v, ...plain } = item;
    expect(buildLine(plain, "dine-in").vatRate).toBeUndefined();
  });

  it("saves VAT from the menu editor and refuses a bad rate", () => {
    const item: MenuItem = { id: "w", name: "House wine", category: "Bar", price: 400, veg: true, gstRate: 5, station: "Bar", available: true };
    const draft = { ...draftFromItem(item), vatRate: "25" };
    const saved = itemFromDraft("w", draft);
    expect("item" in saved && saved.item).toMatchObject({ vatRate: 25, gstRate: 0 });
    expect(itemFromDraft("w", { ...draft, vatRate: "-1" })).toHaveProperty("errors");
    const back = itemFromDraft("w", { ...draft, vatRate: "" });
    expect("item" in back && back.item.vatRate).toBeUndefined();
  });

  it("keeps liquor out of GST returns and counts it for the VAT return", () => {
    const t = computeTotals([food, beer], 0, 10);
    const o = { lines: [food, beer], discountPct: 0, status: "settled", tax: {}, ...t } as unknown as Order;
    const buckets = orderRateBuckets(o);
    expect([...buckets.keys()]).toEqual([5]);
    expect(buckets.get(5)).toBeCloseTo(330, 2); // 300 food + its share of the 80 service charge
    expect(gstByRate([o])[0]).toMatchObject({ rate: 5 });
    expect(liquorVatTotals([o])).toEqual({ value: 500, vat: 100, total: 600 });
    const exempt = { ...o, tax: { exempt: true } } as Order;
    expect(untaxedSales([exempt]).other).toBeCloseTo(o.total - 600, 2);
  });

  it("prints the VAT apart from GST", () => {
    const t = computeTotals([food, beer]);
    const o = { billNo: "POS/0001", orderType: "dine-in", lines: [food, beer], discountPct: 0, payments: [], status: "settled", createdAt: 0, synced: true, ...t } as unknown as Order;
    const text = billSlip(o, { name: "Bar", gstMode: "regular" } as RestaurantSettings, 80).lines.map((l) => l.text).join("\n");
    expect(text).toMatch(/CGST 2\.5%/);
    expect(text).toMatch(/VAT 20%\s+100\.00/);
    expect(text).toMatch(/Liquor value \(VAT bill\)\s+500\.00/);
  });
});
