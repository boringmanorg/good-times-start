import { describe, expect, it } from "vitest";
import { countProblem, countReport, itemsInUse, priceAt } from "./stock-count-logic";
import { countedPayments, dayBook, moneyTotals, owedBills } from "./ledger-logic";
import type { LedgerEntry, StockEntry } from "./types";

const t = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
const count = (id: string, at: number, items: [string, number][]): StockEntry => ({ id, type: "count", at, items: items.map(([materialId, qty]) => ({ materialId, qty, name: materialId, unit: "kg" })) });
const buy = (id: string, at: number, materialId: string, qty: number, unitCost: number, more: Partial<StockEntry> = {}): StockEntry => ({ id, type: "purchase", at, items: [{ materialId, qty, unitCost }], ...more });

describe("stock count", () => {
  it("used = last count + bought − counted now, at the latest bill price", () => {
    const a = count("a", t(1), [["rice", 10], ["oil", 4]]);
    const b = count("b", t(8), [["rice", 6], ["oil", 0]]);
    const entries = [a, b, buy("p", t(3), "rice", 5, 60), buy("later", t(9), "rice", 50, 90),
      { ...buy("wait", t(4), "rice", 7, 60), approval: { status: "pending" as const, requestedBy: "x", requestedAt: 1 } }];
    const r = countReport(b, entries, [{ id: "oil", name: "Oil", unit: "l", costPerUnit: 100 }]);
    expect(r.lines.map((l) => [l.materialId, l.bought, l.used, l.usedValue, l.state])).toEqual([["rice", 5, 9, 540, "ok"], ["oil", 0, 4, 400, "ok"]]);
    expect(r).toMatchObject({ used: 940, value: 360, since: a.at, over: [], missed: [] });
  });
  it("subtracts supplier returns, and counts a bill with only a date from the start of that day", () => {
    const a = count("a", t(1), [["rice", 1]]), b = count("b", t(5, 9), [["rice", 2]]);
    const r = countReport(b, [a, b, buy("p", new Date(2026, 11, 5).getTime(), "rice", 6, 60), { id: "r", type: "return", purchaseId: "p", at: t(5, 8), items: [{ materialId: "rice", qty: -2 }] }], []);
    expect(r.lines[0]).toMatchObject({ bought: 4, used: 3 });
  });
  it("flags more on the shelf than possible, first counts and items left blank", () => {
    const a = count("a", t(1), [["rice", 1], ["salt", 2]]), b = count("b", t(2), [["rice", 5], ["dal", 3]]);
    const r = countReport(b, [a, b], []);
    expect(r.over.map((l) => [l.name, l.used])).toEqual([["rice", -4]]);
    expect(r.lines.find((l) => l.name === "dal")?.state).toBe("first");
    expect(r.missed).toEqual(["salt"]);
    expect(r.used).toBe(0);
  });
  it("an item skipped once compares with its own last count but stays out of the total", () => {
    const e = [count("a", t(1), [["rice", 9]]), count("b", t(2), [["oil", 1]]), count("c", t(3), [["rice", 4]]), buy("p", t(1, 1), "rice", 1, 10)];
    const r = countReport(e[2]!, e, []);
    expect(r.lines[0]).toMatchObject({ used: 5, usedValue: 50 });
    expect(r.used).toBe(0);
  });
  it("refuses empty, negative and repeated lines; zero is a real count", () => {
    expect(countProblem([])).toMatch(/at least one/);
    expect(countProblem([{ materialId: "a", qty: -1 }])).toMatch(/0 or more/);
    expect(countProblem([{ materialId: "a", qty: 1 }, { materialId: "a", qty: 2 }])).toMatch(/twice/);
    expect(countProblem([{ materialId: "a", qty: 0 }])).toBeNull();
  });
  it("lists items in use, and falls back to the standard price", () => {
    expect([...itemsInUse([buy("old", t(1) - 100 * 86_400_000, "old", 1, 1), buy("n", t(1), "new", 1, 1), count("c", t(2), [["counted", 1]])], t(3))]).toEqual(["counted", "new"]);
    expect(priceAt("x", [], t(1), 12)).toBe(12);
  });
});

describe("a Pay later bill paid once is counted once", () => {
  const pay = (id: string, amount: number, purchaseId: string): LedgerEntry => ({ id, type: "vendor_payment", at: t(20), recordedAt: t(20), amount, mode: "upi", supplierId: "s", by: "Admin", allocations: [{ purchaseId, amount }] });
  const bill = (mode: "credit" | "upi") => buy("p", t(18), "water", 1, 1140, { payments: [{ mode, amount: 1140 }] });
  const range = [t(1), t(31)] as const;
  it("paid on Pay later: the payment is the money", () => {
    expect(moneyTotals([], [bill("credit")], [pay("l", 1140, "p")], ...range).moneyOut).toBe(1140);
    expect(owedBills([bill("credit")], [pay("l", 1140, "p")])[0]?.owed).toBe(0);
  });
  it("also switched to UPI on the bill: still 1,140, not 2,280 (Fiamis, 20 Dec 2026)", () => {
    expect(moneyTotals([], [bill("upi")], [pay("l", 1140, "p")], ...range).moneyOut).toBe(1140);
    const book = dayBook([], [bill("upi")], [pay("l", 1140, "p")], ...range, () => "Fiamis");
    expect(book.reduce((n, l) => n + l.moneyOut, 0)).toBe(1140);
    expect(book.find((l) => l.kind === "vendor_payment")?.title).toContain("already on the bill");
  });
  it("keeps the money when the bill isn't here, and counts part payments in full", () => {
    expect(countedPayments([], [pay("l", 500, "gone")]).get("l")).toBe(500);
    expect([...countedPayments([bill("credit")], [pay("a", 700, "p"), pay("b", 440, "p")]).values()]).toEqual([700, 440]);
  });
});
