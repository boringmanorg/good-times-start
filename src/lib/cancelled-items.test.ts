import { describe, expect, it } from "vitest";
import { cancelledBatches, itemsText } from "./cancelled-items";

describe("cancelled items on a bill", () => {
  it("lists each cancellation with its items, joining station tickets of one cancel", () => {
    const list = cancelledBatches([
      { kind: "order", kotNo: "KOT/0001", submissionId: "a", createdAt: 1, lines: [{ name: "Milk Chai", qty: 3 }] },
      { kind: "cancel", kotNo: "KOT/0002", submissionId: "b", createdAt: 5, lines: [{ name: "Milk Chai", qty: 1 }] },
      { kind: "cancel", kotNo: "KOT/0002", submissionId: "b", createdAt: 5, lines: [{ name: "Naan", qty: 2 }] },
      { kind: "cancel", kotNo: "KOT/0003", submissionId: "c", createdAt: 9, lines: [{ name: "Milk Chai", qty: 1 }] },
    ]);
    expect(list).toEqual([
      { kotNo: "KOT/0002", at: 5, items: [{ name: "Milk Chai", qty: 1 }, { name: "Naan", qty: 2 }] },
      { kotNo: "KOT/0003", at: 9, items: [{ name: "Milk Chai", qty: 1 }] },
    ]);
    expect(itemsText(list[0]!.items)).toBe("1 × Milk Chai, 2 × Naan");
  });
  it("is empty for a bill with nothing cancelled", () => {
    expect(cancelledBatches([{ kind: "order", kotNo: "KOT/1", createdAt: 1, lines: [{ name: "Tea", qty: 1 }] }])).toEqual([]);
  });
});
