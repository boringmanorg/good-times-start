import { describe, expect, it } from "vitest";
import { groupHeldBills, heldBillLine, type HeldBill } from "./held-bills";

const row = (kind: "order" | "kot", id: string, payload: Record<string, unknown>, at = "2026-12-21T10:00:00Z"): HeldBill =>
  ({ restaurant_id: "r", kind, record_id: id, payload: payload as never, reason: "no", sent_by_name: "Billdesk", updated_at: at });

describe("held bills for the admin", () => {
  it("groups a bill with its kitchen tickets and describes it", () => {
    const groups = groupHeldBills([
      row("kot", "k1", { orderUid: "b1" }),
      row("order", "b1", { tableLabel: "D2", customer: { name: "Amrudheen D" }, total: 0, discountPct: 100, lines: [{ qty: 24 }, { qty: 22 }] }),
      row("kot", "k2", { orderUid: "b1" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.tickets).toHaveLength(2);
    expect(heldBillLine(groups[0]!)).toBe("Table D2 · Amrudheen D · ₹0 (NC) · 46 items");
  });
  it("keeps separate bills apart, newest first", () => {
    const groups = groupHeldBills([row("order", "a", {}, "2026-12-20T00:00:00Z"), row("order", "b", {}, "2026-12-21T00:00:00Z")]);
    expect(groups.map((g) => g.key)).toEqual(["b", "a"]);
  });
});
