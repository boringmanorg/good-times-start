import { describe, expect, it } from "vitest";
import { dueForRebuild, linesFromTickets, missingBills, REBUILD_AFTER_MS } from "./missing-bills";
import type { MenuItem } from "./types";

const kot = (orderUid: string, kotNo: string, createdAt: number, qty = 1, tableLabel = "D2") => ({ orderUid, kotNo, createdAt, tableLabel, lines: [{ name: "Milk Chai", qty }] });

describe("missingBills: tickets whose bill never reached the cloud", () => {
  it("groups the tickets of a missing bill and skips bills the books have", () => {
    const list = missingBills([kot("d2", "KOT/0873", 10, 2), kot("ok", "KOT/0874", 11), kot("d2", "KOT/0990", 30, 1)], new Set(["ok"]));
    expect(list).toEqual([{ orderUid: "d2", table: "D2", tickets: ["KOT/0873", "KOT/0990"], items: 3, firstAt: 10, lastAt: 30 }]);
  });
  it("finds nothing when every ticket has its bill", () => {
    expect(missingBills([kot("a", "KOT/1", 1)], new Set(["a"]))).toEqual([]);
  });
  it("prices a missing bill's lines from the menu, minus cancelled items", () => {
    const menu = [{ id: "mc", name: "Milk Chai", category: "Beverages", price: 60, veg: true, gstRate: 5, station: "Beverages", available: true }] as MenuItem[];
    const r = linesFromTickets([
      { kind: "order", lines: [{ itemId: "mc", name: "Milk Chai", qty: 3 }] },
      { kind: "cancel", lines: [{ itemId: "mc", name: "Milk Chai", qty: 1 }] },
      { kind: "order", lines: [{ itemId: "gone", name: "Old dish", qty: 1 }] },
    ], menu, "dine-in");
    expect(r.lines.map((l) => [l.itemId, l.qty, l.price])).toEqual([["mc", 2, 60]]);
    expect(r.sent).toEqual({ mc: 2 });
    expect(r.unknown).toEqual(["Old dish"]);
  });
  it("waits for the counter before rebuilding", () => {
    const m = { orderUid: "x", table: "", tickets: [], items: 1, firstAt: 0, lastAt: 1000 };
    expect(dueForRebuild(m, 1000 + REBUILD_AFTER_MS - 1)).toBe(false);
    expect(dueForRebuild(m, 1000 + REBUILD_AFTER_MS)).toBe(true);
  });
});
