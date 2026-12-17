import { describe, expect, it } from "vitest";
import { parseProtectedRecords } from "./protected-records";

describe("protected screen records", () => {
  it("accepts only arrays from the approved cloud answer", () => {
    const parsed = parseProtectedRecords({ orders: [{ billNo: "POS/0001" }], kots: null, stock: {}, menu: [{ name: "Tea" }], materials: "no" });
    expect(parsed.orders).toHaveLength(1);
    expect(parsed.menu).toHaveLength(1);
    expect(parsed.kots).toEqual([]);
    expect(parsed.stock).toEqual([]);
    expect(parsed.materials).toEqual([]);
  });

  it("returns no records for an empty or malformed answer", () => {
    expect(parseProtectedRecords(null)).toEqual({ orders: [], kots: [], stock: [], menu: [], materials: [] });
    expect(parseProtectedRecords("not data")).toEqual({ orders: [], kots: [], stock: [], menu: [], materials: [] });
  });
});
