import { describe, expect, it } from "vitest";
import { mayHoldCosting, materialForRole, menuForRole, withoutMenuCosting } from "./costing-privacy";
import type { Material, MenuItem } from "./types";

const dish: MenuItem = {
  id: "d1", name: "Dish", category: "Mains", price: 100, veg: true, gstRate: 5, station: "Main", available: true,
  recipe: [{ materialId: "m1", qty: 0.2 }],
  variants: [{ id: "v1", name: "Full", price: 120, recipe: [{ materialId: "m2", qty: 1 }] }],
  addons: [{ id: "a1", name: "Extra", price: 20, recipe: [{ materialId: "m3", qty: 2 }] }],
};
const material: Material = { id: "m1", name: "Paneer", unit: "kg", lowStockLevel: 1, costPerUnit: 300 };

describe("costing privacy", () => {
  it("removes every recipe quantity while keeping selling prices and options", () => {
    const safe = withoutMenuCosting(dish);
    expect(safe.recipe).toBeUndefined();
    expect(safe.variants?.[0]).toEqual({ id: "v1", name: "Full", price: 120 });
    expect(safe.addons?.[0]).toEqual({ id: "a1", name: "Extra", price: 20 });
    expect(safe.price).toBe(100);
  });

  it("allows full costing only to admins or a cashier whose policy is On", () => {
    expect(mayHoldCosting("owner", {})).toBe(true);
    expect(mayHoldCosting("manager", {})).toBe(true);
    expect(mayHoldCosting("cashier", {})).toBe(false);
    expect(mayHoldCosting("cashier", { rolePolicy: { cashier: { actions: { dishCosting: "pin" } } } })).toBe(false);
    expect(mayHoldCosting("cashier", { rolePolicy: { cashier: { actions: { dishCosting: "on" } } } })).toBe(true);
    expect(mayHoldCosting("captain", { rolePolicy: { captain: { actions: { dishCosting: "on" } } } })).toBe(false);
  });

  it("strips a cached standard cost for protected roles but not for an allowed cashier", () => {
    expect(materialForRole(material, "cashier", {}).costPerUnit).toBeUndefined();
    expect(materialForRole(material, "cashier", { rolePolicy: { cashier: { actions: { dishCosting: "on" } } } }).costPerUnit).toBe(300);
    expect(menuForRole(dish, "owner", {}).recipe).toHaveLength(1);
  });
});
