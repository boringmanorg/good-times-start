import { beforeEach, expect, it, vi } from "vitest";
import { rebuildMissingBill } from "./missing-bills-actions";

const f = vi.hoisted(() => ({
  cloud: null as null | { record_id: string; deleted: boolean }, error: null as null | { message: string },
  user: true, role: "owner", local: false, arrive: false,
  add: vi.fn(), put: vi.fn(), dirty: vi.fn(), filters: [] as [string, unknown][],
}));
vi.mock("./supabase-app", () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: f.user ? { id: "admin" } : null }, error: null }) },
  from: (table: string) => {
    const q = { select: () => q, eq: (key: string, value: unknown) => { f.filters.push([key, value]); return q; },
      maybeSingle: async () => table === "restaurant_members"
        ? { data: { role: f.role }, error: null } : { data: f.cloud, error: f.error } };
    return q;
  },
} }));
vi.mock("./db", () => ({
  getSettings: async () => ({}), markDirty: f.dirty,
  getDb: () => ({
    orders: { where: () => ({ equals: () => ({ first: async () => f.local ? { uid: "bill" } : undefined }) }), add: f.add },
    kots: { filter: () => ({ toArray: async () => [{ id: 1, orderUid: "bill", tableId: "D2", createdAt: 1, lines: [{ itemId: "tea", name: "Tea", qty: 2 }] }] }), update: vi.fn() },
    menu: { toArray: async () => [{ id: "tea", name: "Tea", category: "Drinks", price: 50, gstRate: 0, veg: true, station: "Drinks", available: true }] },
    restTables: { get: async () => ({ id: "D2", label: "D2", status: "free" }), put: f.put }, outbox: {},
    transaction: async (_mode: string, _tables: unknown[], run: () => Promise<unknown>) => { if (f.arrive) f.local = true; return run(); },
  }),
}));
const missing = { orderUid: "bill", table: "D2", tickets: ["KOT/0001"], items: 2, firstAt: 1, lastAt: 1 };
beforeEach(() => {
  f.cloud = null; f.error = null; f.user = true; f.role = "owner"; f.local = false; f.arrive = false; f.filters = [];
  f.add.mockReset().mockResolvedValue(1); f.put.mockReset(); f.dirty.mockReset();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});
it.each([false, true])("never rebuilds an existing cloud bill, including a tombstone (deleted=%s)", async (deleted) => {
  f.cloud = { record_id: "bill", deleted };
  expect(await rebuildMissingBill(missing, "outlet")).toBeNull();
  expect(f.add).not.toHaveBeenCalled(); expect(f.put).not.toHaveBeenCalled(); expect(f.dirty).not.toHaveBeenCalled();
  expect(f.filters).toContainEqual(["restaurant_id", "outlet"]);
  expect(f.filters).toContainEqual(["record_id", "bill"]);
});
it("does not turn a cloud read failure into proof of absence", async () => {
  f.error = { message: "connection lost" };
  expect(await rebuildMissingBill(missing, "outlet")).toBeNull(); expect(f.dirty).not.toHaveBeenCalled();
});
it("keeps a real bill that arrives before the local transaction", async () => {
  f.arrive = true;
  expect(await rebuildMissingBill(missing, "outlet")).toBeNull(); expect(f.add).not.toHaveBeenCalled(); expect(f.put).not.toHaveBeenCalled();
});
it("still rebuilds a genuinely absent bill and queues its table atomically", async () => {
  expect((await rebuildMissingBill(missing, "outlet"))?.total).toBe(100);
  expect(f.add).toHaveBeenCalledTimes(1); expect(f.put).toHaveBeenCalledTimes(1);
  expect(f.dirty).toHaveBeenCalledWith(["order", "bill"], ["table", "D2"]);
});
it.each(["offline", "signed out", "cashier"])("does not rebuild when %s", async (state) => {
  if (state === "offline") Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
  if (state === "signed out") f.user = false;
  if (state === "cashier") f.role = "cashier";
  expect(await rebuildMissingBill(missing, "outlet")).toBeNull(); expect(f.add).not.toHaveBeenCalled();
});