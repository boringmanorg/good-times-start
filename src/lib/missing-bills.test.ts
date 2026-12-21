import { describe, expect, it } from "vitest";
import { missingBills } from "./missing-bills";

const kot = (orderUid: string, kotNo: string, createdAt: number, qty = 1, tableLabel = "D2") => ({ orderUid, kotNo, createdAt, tableLabel, lines: [{ name: "Milk Chai", qty }] });

describe("missingBills: tickets whose bill never reached the cloud", () => {
  it("groups the tickets of a missing bill and skips bills the books have", () => {
    const list = missingBills([kot("d2", "KOT/0873", 10, 2), kot("ok", "KOT/0874", 11), kot("d2", "KOT/0990", 30, 1)], new Set(["ok"]));
    expect(list).toEqual([{ orderUid: "d2", table: "D2", tickets: ["KOT/0873", "KOT/0990"], items: 3, firstAt: 10, lastAt: 30 }]);
  });
  it("finds nothing when every ticket has its bill", () => {
    expect(missingBills([kot("a", "KOT/1", 1)], new Set(["a"]))).toEqual([]);
  });
});
