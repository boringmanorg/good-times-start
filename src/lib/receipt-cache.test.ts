import { beforeEach, expect, it, vi } from "vitest";
import type { Order } from "./types";
import { refreshReceiptAccess } from "./receipt-cache";

const fixture = vi.hoisted(() => ({ orders: new Map<number, Order>(), meta: new Map<string, string | number>(), pending: [] as string[], drafts: [] as { orderUid: string }[], tickets: [] as { uid: string; orderUid: string }[], rpc: vi.fn() }));
vi.mock("./staff-cache", () => ({ readRememberedStaff: () => ({ id: "cashier", role: "cashier", restaurantId: "outlet" }) }));
vi.mock("./supabase-app", () => ({ supabase: { rpc: fixture.rpc } }));
vi.mock("./db", () => ({ getDb: () => ({
  orders: {
    toCollection: () => ({ primaryKeys: async () => [...fixture.orders.keys()] }),
    bulkGet: async (keys: number[]) => keys.map((key) => fixture.orders.get(key)),
    where: () => ({ equals: (uid: string) => ({ first: async () => [...fixture.orders.values()].find((order) => order.uid === uid) }) }),
    delete: async (id: number) => fixture.orders.delete(id),
    update: async (id: number, patch: Partial<Order>) => fixture.orders.set(id, { ...fixture.orders.get(id)!, ...patch }),
  },
  meta: { get: async (key: string) => ({ value: fixture.meta.get(key) }), delete: async (key: string) => fixture.meta.delete(key), put: async ({ key, value }: { key: string; value: string }) => fixture.meta.set(key, value) },
  outbox: { toCollection: () => ({ primaryKeys: async () => fixture.pending }) },
  kots: { where: () => ({ equals: (uid: string) => ({ toArray: async () => fixture.tickets.filter((ticket) => ticket.orderUid === uid) }) }) },
  drafts: { toArray: async () => fixture.drafts },
  transaction: async (_mode: string, _tables: unknown[], work: () => Promise<void>) => work(),
}) }));
beforeEach(() => { fixture.orders.clear(); fixture.meta.clear(); fixture.pending=[]; fixture.drafts=[]; fixture.tickets=[]; fixture.rpc.mockReset(); });
it("retires only an authorized closed mirror and keeps every kind of protected offline work", async () => {
  for (let id=1;id<=8;id++) fixture.orders.set(id, { id, uid: String(id), billNo: "", orderType: "dine-in", status: "held", synced: id!==2, createdAt: 1000, lines: [], subtotal: 100, total: 100, discountPct: 0, discountAmt: 0, cgst: 0, sgst: 0, roundOff: 0, payments: [] });
  const before = new Map(fixture.orders);
  fixture.pending=["order:3"];
  fixture.drafts=[{ orderUid: "4" }];
  fixture.meta.set("syncConflicts", JSON.stringify([{ key: "order:5", kind: "order", recordId: "5", local: {}, remote: {}, version: 1 }]));
  fixture.meta.set("recordBase:order:6", JSON.stringify({ version: 4 }));
  fixture.rpc.mockResolvedValue({ data: [...fixture.orders.keys()].map((id) => ({ uid: String(id), version: 3, closed: id!==7, readable: id===8, closedAt: 1000 })), error: null });
  await refreshReceiptAccess("outlet");
  expect(fixture.orders.has(1)).toBe(false);
  for (const id of [2,3,4,5,6,7]) expect(fixture.orders.get(id)).toEqual(before.get(id));
  expect(fixture.orders.get(8)?.cloudUserId).toBe("cashier");
  expect(fixture.pending).toEqual(["order:3"]);
  expect(fixture.drafts).toEqual([{ orderUid: "4" }]);
});
it("does not retire anything when the database safeguards are missing or unavailable", async () => {
  const order = { id: 1, uid: "bill", status: "held", synced: true } as Order;
  fixture.orders.set(1, order);
  fixture.rpc.mockResolvedValue({ data: null, error: { message: "missing" } });
  await expect(refreshReceiptAccess("outlet")).rejects.toThrow("Billing remains available");
  expect(fixture.orders.get(1)).toBe(order);
});
it("preserves the parent of a kitchen ticket still queued for upload", async () => {
  const order = { id: 1, uid: "bill", status: "held", synced: true } as Order;
  fixture.orders.set(1, order);
  fixture.tickets=[{ uid: "ticket", orderUid: "bill" }];
  fixture.pending=["kot:ticket"];
  fixture.rpc.mockResolvedValue({ data: [{ uid: "bill", version: 3, closed: true, readable: false, closedAt: 1000 }], error: null });
  await refreshReceiptAccess("outlet");
  expect(fixture.orders.get(1)).toBe(order);
  expect(fixture.pending).toEqual(["kot:ticket"]);
});