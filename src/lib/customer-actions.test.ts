import { beforeEach, expect, it, vi } from "vitest";
import type { Customer } from "./types";

const state = vi.hoisted(() => ({
  customer: { id: "9876543210", phone: "9876543210", createdAt: 1, pointsAdjustment: 10 } as Customer,
  put: vi.fn(),
  dirty: vi.fn(),
}));
vi.mock("./db", () => ({
  getDb: () => ({
    customers: { get: async () => state.customer, put: state.put },
    orders: { where: () => ({ equals: () => ({ toArray: async () => [] }) }) },
  }),
  markDirty: state.dirty,
}));
import { adjustPoints } from "./customer-actions";

beforeEach(() => {
  state.customer = { id: "9876543210", phone: "9876543210", createdAt: 1, pointsAdjustment: 10 };
  state.put.mockReset();
  state.put.mockImplementation(async (customer: Customer) => { state.customer = customer; });
  state.dirty.mockReset();
});

it("refuses to mint points on the signed-in staff member's own number", async () => {
  await expect(adjustPoints("9876543210", 50, "+91 98765 43210")).rejects.toThrow("You can't add points to your own mobile number.");
  expect(state.put).not.toHaveBeenCalled();
  expect(state.customer.pointsAdjustment).toBe(10);
});

it("still permits a reduction on the staff member's own number", async () => {
  await adjustPoints("9876543210", -6, "9876543210");
  expect(state.customer.pointsAdjustment).toBe(4);
  expect(state.dirty).toHaveBeenCalledWith(["customer", "9876543210"]);
});

it("still permits an owner to add points for another guest", async () => {
  await adjustPoints("9876543210", 50, "9123456789");
  expect(state.customer.pointsAdjustment).toBe(60);
});
