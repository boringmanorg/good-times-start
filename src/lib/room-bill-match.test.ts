import { describe, expect, it } from "vitest";
import { maskedPhone, phoneKey, roomBillMatch } from "./guest-order-logic";
import { acceptBlockedReason, prepaidRequired } from "./guest-payment-logic";

const bill = (uid: string, phone?: string, createdAt = 1) => ({ uid, createdAt, ...(phone ? { customer: { name: "G", phone } } : {}) });

describe("room QR order against the room's running bill", () => {
  it("no running bill: a new bill for the room", () => {
    expect(roomBillMatch("9876543210", [])).toEqual({ kind: "new" });
  });
  it("same mobile (any format) goes on that bill by itself", () => {
    expect(roomBillMatch("+91 98765 43210", [bill("a", "9876543210")])).toEqual({ kind: "match", billUid: "a" });
  });
  it("finds the matching bill among several, not just the latest", () => {
    expect(roomBillMatch("9876543210", [bill("old", "9876543210", 1), bill("new", "9000000000", 5)])).toEqual({ kind: "match", billUid: "old" });
  });
  it("another mobile: the desk decides, never a rejection", () => {
    expect(roomBillMatch("9876543210", [bill("a", "9000000001")])).toEqual({ kind: "ask", reason: "mismatch", billUid: "a", billPhone: "9000000001" });
  });
  it("a counter bill with no mobile: the desk decides (owner's choice)", () => {
    expect(roomBillMatch("9876543210", [bill("a")])).toMatchObject({ kind: "ask", reason: "no_phone", billUid: "a" });
  });
  it("a guest with no valid mobile never auto-merges", () => {
    expect(roomBillMatch("", [bill("a", "9876543210")]).kind).toBe("ask");
  });
  it("shows only the last five digits", () => {
    expect(phoneKey("+91-98765 43210")).toBe("9876543210");
    expect(maskedPhone("9876543210")).toBe("•••••43210");
    expect(maskedPhone("")).toBe("no mobile");
  });
});

describe("takeaway and delivery are prepaid", () => {
  it("needs a verified payment before accepting", () => {
    expect(prepaidRequired("online", "takeaway")).toBe(true);
    expect(prepaidRequired("online", "delivery")).toBe(true);
    expect(prepaidRequired("online", "dine-in")).toBe(false);
    expect(prepaidRequired("table", "dine-in")).toBe(false);
    expect(acceptBlockedReason("none", true)).toMatch(/paid by UPI first/);
    expect(acceptBlockedReason("paid", true)).toBeNull();
    expect(acceptBlockedReason("none", false)).toBeNull();
    expect(acceptBlockedReason("proof_sent", true)).toMatch(/screenshot/);
  });
});
