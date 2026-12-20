import { describe, expect, it } from "vitest";
import { canReadLocalReceipt, mayRetireReceipt, parseReceiptStates, RECEIPT_WINDOW_MS } from "./receipt-access";
import type { Order } from "./types";

const bill = { uid: "bill", status: "settled", synced: true, settledAt: 1000, cloudUserId: "cashier" } as Order;
const cashier = { id: "cashier", role: "cashier" };
const state = { uid: "bill", version: 3, closed: true, readable: false, closedAt: 1000 };
describe("receipt access", () => {
  it("keeps own receipts until exactly 36 hours, with no extension on correction", () => {
    expect(canReadLocalReceipt(bill, cashier, 1000 + RECEIPT_WINDOW_MS - 1)).toBe(true);
    expect(canReadLocalReceipt({ ...bill, originalSettledAt: 1000, settledAt: 2000 }, cashier, 1000 + RECEIPT_WINDOW_MS)).toBe(false);
  });
  it("denies another staff member's receipt, unknown ownership and future timestamps", () => {
    expect(canReadLocalReceipt(bill, { id: "other", role: "cashier" }, 2000)).toBe(false);
    const { cloudUserId: _owner, ...unknownOwner } = bill;
    expect(canReadLocalReceipt(unknownOwner, cashier, 2000)).toBe(false);
    expect(canReadLocalReceipt(bill, cashier, 999)).toBe(false);
  });
  it("keeps running bills available and owners' history unrestricted", () => {
    expect(canReadLocalReceipt({ ...bill, status: "held" }, cashier, 2000)).toBe(true);
    expect(canReadLocalReceipt(bill, { id: "owner", role: "owner" }, 1e10)).toBe(true);
  });
  it("only retires confirmed synchronized mirrors, never offline work or older notices", () => {
    expect(mayRetireReceipt(bill, state, false, 2)).toBe(true);
    expect(mayRetireReceipt({ ...bill, synced: false }, state, false, 2)).toBe(false);
    expect(mayRetireReceipt(bill, state, true, 2)).toBe(false);
    expect(mayRetireReceipt(bill, state, false, 4)).toBe(false);
    expect(mayRetireReceipt(bill, { ...state, closed: false }, false, 2)).toBe(false);
  });
  it("rejects malformed authority replies", () => {
    expect(parseReceiptStates([state])).toEqual([state]);
    expect(() => parseReceiptStates(null)).toThrow();
    expect(() => parseReceiptStates([{ ...state, closed: undefined }])).toThrow();
  });
});