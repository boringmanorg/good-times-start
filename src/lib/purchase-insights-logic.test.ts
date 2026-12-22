import { describe, expect, it } from "vitest";
import { purchaseInsights } from "./purchase-insights-logic";
import type { Order, StockEntry } from "./types";

const DAY = 86_400_000;
const D = (d: number) => Date.parse("2026-12-01T12:00:00+05:30") + (d - 1) * DAY; // D(1) = 1 Dec
const materials = [{ id: "paneer", name: "Paneer", unit: "kg" }, { id: "tomato", name: "Tomato", unit: "kg" }, { id: "oil", name: "Oil", unit: "l" }];
const suppliers = [{ id: "dairy", name: "Dairy Co" }, { id: "farm", name: "Fresh Farms" }, { id: "mart", name: "Green Mart" }];
let n = 0;
const buy = (supplierId: string, at: number, items: [string, number, number][], over: Partial<StockEntry> = {}): StockEntry =>
  ({ id: `p${++n}`, type: "purchase", at, supplierId, reference: `INV${n}`, items: items.map(([materialId, qty, unitCost]) => ({ materialId, qty, unitCost })), ...over } as StockEntry);
const sale = (at: number, total: number): Order => ({ uid: `o${++n}`, status: "settled", settledAt: at, createdAt: at, total, cgst: 0, sgst: 0, lines: [], payments: [] } as unknown as Order);
// December so far against November.
const window = { from: D(1), to: D(22), beforeFrom: D(1) - 21 * DAY, beforeTo: D(1) };
const run = (entries: StockEntry[], orders?: Order[]) => purchaseInsights({ entries, suppliers, materials, ...window, ...(orders ? { orders } : {}) });

describe("purchase insights", () => {
  it("prices a rise in rupees against what the item usually cost", () => {
    const list = run([buy("dairy", D(-30), [["paneer", 10, 375]]), buy("dairy", D(-10), [["paneer", 10, 375]]), buy("dairy", D(10), [["paneer", 10, 420]])]);
    const rise = list.find((i) => i.kind === "price_rise")!;
    expect(rise).toMatchObject({ tone: "bad", amount: 450, title: "Paneer costs 12% more" });
    expect(rise.detail).toContain("₹420/kg on average now, against ₹375/kg");
  });

  it("ignores small price moves", () => {
    expect(run([buy("dairy", D(-10), [["paneer", 10, 400]]), buy("dairy", D(10), [["paneer", 10, 420]])]).some((i) => i.kind === "price_rise")).toBe(false);
  });

  it("names a cheaper vendor for the same item and what it would have saved", () => {
    const list = run([buy("mart", D(5), [["tomato", 20, 32]]), buy("farm", D(12), [["tomato", 30, 40]])]);
    expect(list.find((i) => i.kind === "cheaper_vendor")).toMatchObject({ amount: 240, title: "Tomato: Green Mart was cheaper" });
  });

  it("flags a bill far above the vendor's usual, and two bills that look like one", () => {
    const usual = [1, 3, 5, 7].map((d) => buy("farm", D(-d * 3), [["tomato", 25, 40]])); // ₹1,000 each
    const big = buy("farm", D(15), [["tomato", 90, 40]]); // ₹3,600
    const a = buy("dairy", D(8), [["oil", 10, 150]], { reference: "A1" });
    const b = buy("dairy", D(9), [["oil", 10, 150]], { reference: "A2" });
    const list = run([...usual, big, a, b]);
    expect(list.find((i) => i.kind === "unusual_bill")).toMatchObject({ title: "Big bill from Fresh Farms", amount: 2600 });
    expect(list.filter((i) => i.kind === "possible_duplicate")).toHaveLength(1);
    expect(list.find((i) => i.kind === "possible_duplicate")?.title).toBe("Two ₹1,500 bills from Dairy Co");
  });

  it("puts purchases against sales and says how it moved", () => {
    const entries = [buy("farm", D(-10), [["tomato", 100, 30]]), buy("farm", D(10), [["tomato", 100, 40]])];
    const orders = [sale(D(-10), 10000), sale(D(10), 10000)];
    const cost = run(entries, orders).find((i) => i.kind === "food_cost")!;
    expect(cost).toMatchObject({ tone: "bad", title: "Purchases are 40% of sales" });
    expect(cost.detail).toContain("up 10 points from 30%");
  });

  it("says which vendor moved spend, and warns when one vendor carries most of it", () => {
    const list = run([buy("farm", D(-10), [["tomato", 50, 40]]), buy("dairy", D(-9), [["paneer", 2, 400]]), buy("farm", D(10), [["tomato", 150, 40]]), buy("dairy", D(11), [["paneer", 2, 400]])]);
    expect(list.find((i) => i.kind === "spend_driver")).toMatchObject({ title: "Spend up ₹4,000 on the period before", detail: expect.stringContaining("Mostly Fresh Farms (+₹4,000)") });
    expect(list.find((i) => i.kind === "one_vendor")?.title).toBe("88% of spend went to Fresh Farms");
  });

  it("puts money at stake first and says nothing for an ordinary month", () => {
    const list = run([buy("dairy", D(-10), [["paneer", 10, 375]]), buy("dairy", D(10), [["paneer", 10, 420]]), buy("mart", D(5), [["tomato", 20, 32]]), buy("farm", D(12), [["tomato", 30, 40]])]);
    expect(list[0]?.tone).toBe("bad");
    expect(run([buy("dairy", D(-10), [["paneer", 10, 400]]), buy("dairy", D(10), [["paneer", 10, 400]])])).toEqual([]);
  });

  it("leaves out bills waiting for approval or rejected", () => {
    const list = run([buy("dairy", D(-10), [["paneer", 10, 375]]), buy("dairy", D(10), [["paneer", 10, 600]], { approval: { status: "pending" } as NonNullable<StockEntry["approval"]> })]);
    expect(list.some((i) => i.kind === "price_rise")).toBe(false);
  });
});
