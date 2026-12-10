import { describe, expect, it } from "vitest";
import { dayRange, previousPeriod, weekPeriod } from "./periods";
import { spendInRange } from "./purchase-logic";
import type { StockEntry } from "./types";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();

describe("purchase periods", () => {
  it("weeks run Monday to Monday", () => {
    const thu = at(2026, 12, 10);
    const w = weekPeriod("this", thu);
    expect(new Date(w.from).getDay()).toBe(1);
    expect(new Date(w.from).getDate()).toBe(7);
    expect(new Date(w.to).getDate()).toBe(14);
    expect(new Date(weekPeriod("last", thu).from).getDate()).toBe(30);
    // Sunday belongs to the week that started the Monday before
    expect(new Date(weekPeriod("this", at(2026, 12, 13)).from).getDate()).toBe(7);
  });
  it("custom ranges include both days and refuse a backwards range", () => {
    const r = dayRange("2026-12-01", "2026-12-10")!;
    expect(r.from).toBe(new Date(2026, 11, 1).getTime());
    expect(r.to).toBe(new Date(2026, 11, 11).getTime());
    expect(dayRange("2026-12-10", "2026-12-01")).toBeNull();
    expect(dayRange("", "2026-12-01")).toBeNull();
    expect(previousPeriod(r).to).toBe(r.from);
  });
  it("spends per day inside the range only", () => {
    const e = (id: string, d: number, amt: number): StockEntry => ({ id, type: "purchase", at: at(2026, 12, d), supplierId: "s1", items: [{ materialId: "m", qty: 1, unitCost: amt }] } as StockEntry);
    const r = dayRange("2026-12-01", "2026-12-07")!;
    const v = spendInRange([e("a", 1, 100), e("b", 7, 50), e("c", 8, 999)], [{ id: "s1", name: "Sharma" }], r.from, r.to);
    expect(v.period).toBe("day");
    expect(v.buckets).toHaveLength(7);
    expect(v.total).toBe(150);
    expect(spendInRange([], [], at(2026, 1, 1), at(2026, 12, 31)).period).toBe("month");
  });
});
