import { describe, expect, it } from "vitest";
import { withBillPrefix, nextOfflineNumber, parseSequence } from "./counter-offline-numbering";

describe("counter offline numbering", () => {
  it("continues from the last synced bill number", () => {
    expect(nextOfflineNumber("POS", 4).number).toBe("POS/0005");
  });
  it("continues from the last synced KOT number", () => {
    expect(nextOfflineNumber("KOT", parseSequence("KOT/0019")).number).toBe("KOT/0020");
  });
});

it("puts the restaurant's letters on POS numbers only", () => {
  expect(["POS/0001", "POS-C2/0007", "KOT/0001", "TAB/0003", ""].map((n) => withBillPrefix(n, "TAB"))).toEqual(["TAB/0001", "TAB-C2/0007", "KOT/0001", "TAB/0003", ""]);
  expect(withBillPrefix("POS/0001", undefined)).toBe("POS/0001");
});
