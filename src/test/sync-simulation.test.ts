import * as testApi from "vitest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Kot, MenuItem, Order, RestaurantTable } from "@/lib/types";

/**
 * Multi-device sync regression tests. These run the app's real sync code
 * (cloud-sync, db, stock-actions) against an in-memory device database and
 * an in-memory server, switching between "devices" the way a counter, a
 * waiter tablet and a kitchen screen share one restaurant.
 */

type Mocker = { mock?: { module?: (p: string, f: () => unknown) => void }; vi?: { doMock: (p: string, f: () => unknown) => void } };
function mockModule(path: string, factory: () => unknown) {
  const api = testApi as unknown as Mocker;
  if (typeof api.mock?.module === "function") api.mock.module(path, factory);
  else api.vi?.doMock(path, factory);
}

let fake: typeof import("./fakes/fake-dexie");
let server: typeof import("./fakes/fake-supabase");
let db: typeof import("@/lib/db");
let sync: typeof import("@/lib/cloud-sync");
let stock: typeof import("@/lib/stock-actions");
let rememberedRole: string | null = null;

beforeAll(async () => {
  fake = await import("./fakes/fake-dexie");
  server = await import("./fakes/fake-supabase");
  mockModule("dexie", () => ({ default: fake.default }));
  mockModule("@/lib/supabase-app", () => ({ supabase: server.supabase }));
  mockModule("@/lib/staff-cache", () => ({ readRememberedStaff: () => rememberedRole ? { role: rememberedRole } : null }));
  try { Object.defineProperty(globalThis.navigator, "onLine", { value: true, configurable: true }); } catch { /* already online */ }
  db = await import("@/lib/db");
  sync = await import("@/lib/cloud-sync");
  stock = await import("@/lib/stock-actions");
});

beforeEach(() => {
  rememberedRole = null;
  fake.fakeDevices.reset();
  server.fakeServer.reset();
});

const R = "restaurant-1";
const on = <T>(device: string, fn: () => Promise<T>) => { fake.fakeDevices.use(device); return fn(); };
const syncNow = (device: string, restaurant = R) => on(device, () => sync.syncCloudData(restaurant));

const dish = (id: string, price = 100): MenuItem => ({ id, name: `Dish ${id}`, category: "Mains", price, veg: true, gstRate: 5, station: "Indian", available: true });
const table = (id: string, status: RestaurantTable["status"] = "free"): RestaurantTable => ({ id, label: id, section: "AC", seats: 4, status, runningTotal: 0 });
function order(uid: string, o: Partial<Order> = {}): Order {
  return {
    uid, billNo: `C1/26-27/${uid.slice(-4).padStart(4, "0")}`, orderType: "dine-in", tableId: "T1",
    lines: [{ itemId: "d1", name: "Dish d1", price: 100, qty: 2, veg: true, gstRate: 5, station: "Indian" }],
    subtotal: 200, discountPct: 0, discountAmt: 0, cgst: 5, sgst: 5, roundOff: 0, total: 210, payments: [], status: "held",
    createdAt: Date.parse("2026-10-17T13:00:00Z"), synced: false, ...o,
  };
}

async function addOrder(o: Order, kots: Omit<Kot, "orderId">[] = []) {
  const d = db.getDb();
  const id = Number(await d.orders.add(o));
  for (const k of kots) await d.kots.add({ ...k, orderId: id });
  await db.markDirty(["order", o.uid!], ...kots.map((k): ["kot", string] => ["kot", k.uid!]));
  return id;
}

describe("multi-device sync", () => {
  it("restores old private accounts after a staff login without rewinding billing sync", async () => {
    const privacy = await import("@/lib/private-local-data");
    const old = Date.parse("2026-09-01T00:00:00Z");
    server.fakeServer.insertAt({ restaurant_id: R, kind: "ledger", record_id: "payment-1", deleted: false, payload: { id: "payment-1", type: "vendor_payment", supplierId: "vendor-1", amount: 700, mode: "upi", at: old, recordedAt: old, by: "Owner" } }, old);
    server.fakeServer.insertAt({ restaurant_id: R, kind: "day_close", record_id: "close-1", deleted: false, payload: { id: "close-1", day: "2026-09-01", series: "POS", countedCash: 500 } }, old);
    await on("shared", () => addOrder(order("latest-bill")));
    await syncNow("shared");
    const cursor = await on("shared", async () => (await db.getDb().meta.get("pullCursor"))?.value);
    expect(await on("shared", () => db.getDb().ledger.count())).toBe(1);
    await on("shared", () => privacy.preparePrivateCache("cashier"));
    expect(await on("shared", () => db.getDb().ledger.count())).toBe(0);
    rememberedRole = "cashier";
    server.fakeServer.staffOnly.add("shared");
    await syncNow("shared");
    expect(await on("shared", () => db.getDb().ledger.count())).toBe(0);
    expect(await on("shared", () => db.getDb().dayCloses.count())).toBe(0);
    rememberedRole = "owner";
    server.fakeServer.staffOnly.delete("shared");
    await syncNow("shared");
    expect(await on("shared", async () => (await db.getDb().ledger.get("payment-1"))?.amount)).toBe(700);
    expect(await on("shared", () => db.getDb().dayCloses.count())).toBe(1);
    expect(await on("shared", async () => (await db.getDb().meta.get("pullCursor"))?.value)).toBe(cursor);
    const payloads = server.fakeServer.requests.payloadRows ?? 0;
    await syncNow("shared");
    expect(server.fakeServer.requests.payloadRows ?? 0).toBe(payloads);
  });

  it("repairs an already-cleared accounts cache and retries failed admin recovery", async () => {
    const old = Date.parse("2026-09-01T00:00:00Z");
    server.fakeServer.insertAt({ restaurant_id: R, kind: "ledger", record_id: "old-expense", deleted: false, payload: { id: "old-expense", type: "expense", amount: 300, mode: "cash", at: old } }, old);
    await on("shared", () => db.getDb().meta.put({ key: "pullCursor", value: "2026-10-17T09:00:00.000Z" }));
    rememberedRole = "manager";
    server.fakeServer.offline = true;
    await expect(syncNow("shared")).rejects.toBeTruthy();
    expect(await on("shared", () => db.getDb().ledger.count())).toBe(0);
    server.fakeServer.offline = false;
    await syncNow("shared");
    expect(await on("shared", async () => (await db.getDb().ledger.get("old-expense"))?.amount)).toBe(300);
  });

  it("gives staff a working menu without recipes or standard costs, and restores them for an admin", async () => {
    const fullDish: MenuItem = {
      ...dish("costed"), recipe: [{ materialId: "paneer", qty: 0.2 }],
      variants: [{ id: "full", name: "Full", price: 180, recipe: [{ materialId: "paneer", qty: 0.3 }] }],
      addons: [{ id: "extra", name: "Extra", price: 30, recipe: [{ materialId: "butter", qty: 0.02 }] }],
    };
    await on("owner", async () => {
      await db.getDb().menu.put(fullDish);
      await db.getDb().materials.put({ id: "paneer", name: "Paneer", unit: "kg", lowStockLevel: 1, costPerUnit: 300 });
      await db.markDirty(["menu", "costed"], ["material", "paneer"]);
    });
    rememberedRole = "owner";
    await syncNow("owner");

    rememberedRole = "cashier";
    server.fakeServer.staffOnly.add("counter");
    await syncNow("counter");
    const staffDish = await on("counter", () => db.getDb().menu.get("costed"));
    expect(staffDish?.price).toBe(100);
    expect(staffDish?.variants?.[0]?.price).toBe(180);
    expect(staffDish?.recipe).toBeUndefined();
    expect(staffDish?.variants?.[0]?.recipe).toBeUndefined();
    expect(staffDish?.addons?.[0]?.recipe).toBeUndefined();
    expect((await on("counter", () => db.getDb().materials.get("paneer")))?.costPerUnit).toBeUndefined();

    // Turning the explicit cashier costing permission off must scrub an already populated cache,
    // even when the cloud has no newer menu or material row to return.
    await on("counter", async () => {
      await db.getDb().meta.put({ key: "restaurantSettings", value: JSON.stringify({ name: "Test", rolePolicy: { cashier: { actions: { dishCosting: "on" } } } }) });
    });
    server.fakeServer.costingOpen = true;
    await syncNow("counter");
    // The local role policy and the cloud's policy agree while the permission is On.
    await on("counter", async () => {
      await db.getDb().menu.put(fullDish);
      await db.getDb().materials.put({ id: "paneer", name: "Paneer", unit: "kg", lowStockLevel: 1, costPerUnit: 300 });
    });
    await on("counter", async () => {
      await db.getDb().meta.put({ key: "restaurantSettings", value: JSON.stringify({ name: "Test", rolePolicy: { cashier: { actions: { dishCosting: "off" } } } }) });
    });
    server.fakeServer.costingOpen = false;
    await syncNow("counter");
    expect((await on("counter", () => db.getDb().menu.get("costed")))?.recipe).toBeUndefined();
    expect((await on("counter", () => db.getDb().materials.get("paneer")))?.costPerUnit).toBeUndefined();

    // A device that was staff-only from the start must also refill the full records for an owner.
    server.fakeServer.staffOnly.delete("counter");
    rememberedRole = "owner";
    await syncNow("counter");
    expect((await on("counter", () => db.getDb().menu.get("costed")))?.recipe).toHaveLength(1);
    expect((await on("counter", () => db.getDb().materials.get("paneer")))?.costPerUnit).toBe(300);

    // A shared device that previously held the admin's full copy is scrubbed on role change,
    // then the owner gets the complete records back through the normal direct read.
    const privacy = await import("@/lib/private-local-data");
    await on("shared", async () => {
      await db.getDb().menu.put(fullDish);
      await db.getDb().materials.put({ id: "paneer", name: "Paneer", unit: "kg", lowStockLevel: 1, costPerUnit: 300 });
      await privacy.preparePrivateCache("cashier");
    });
    expect((await on("shared", () => db.getDb().menu.get("costed")))?.recipe).toBeUndefined();
    expect((await on("shared", () => db.getDb().materials.get("paneer")))?.costPerUnit).toBeUndefined();
    rememberedRole = "owner";
    await syncNow("shared");
    expect((await on("shared", () => db.getDb().menu.get("costed")))?.recipe).toHaveLength(1);
    expect((await on("shared", () => db.getDb().materials.get("paneer")))?.costPerUnit).toBe(300);
  });

  it("delivers a KOT sent at the counter to the kitchen screen, linked to the kitchen's copy of the bill", async () => {
    await on("counter", () => addOrder(order("o-0001"), [{ uid: "k-1", orderUid: "o-0001", billNo: "C1/26-27/0001", station: "Tandoor", kind: "order", lines: [{ name: "Naan", qty: 2 }], status: "new", createdAt: 1 }]));
    await syncNow("counter");
    await syncNow("kitchen");

    const [kitchenOrder, kitchenKot] = await on("kitchen", async () => [await db.getDb().orders.where("uid").equals("o-0001").first(), await db.getDb().kots.where("uid").equals("k-1").first()] as const);
    expect(kitchenOrder?.total).toBe(210);
    expect(kitchenOrder?.synced).toBe(true);
    expect(kitchenKot?.orderId).toBe(kitchenOrder?.id);
    expect(await on("counter", () => db.getDb().outbox.count())).toBe(0);
  });

  it("keeps sales made offline and uploads them once the connection is back", async () => {
    server.fakeServer.offline = true;
    for (let i = 1; i <= 30; i += 1) await on("counter", () => addOrder(order(`o-${String(i).padStart(4, "0")}`, { status: "settled" })));
    await expect(syncNow("counter")).rejects.toBeTruthy();
    expect(await on("counter", () => db.getDb().outbox.count())).toBe(30);
    expect(await on("counter", () => db.getDb().orders.count())).toBe(30);

    server.fakeServer.offline = false;
    await syncNow("counter");
    expect(await on("counter", () => db.getDb().outbox.count())).toBe(0);
    await syncNow("manager-phone");
    expect(await on("manager-phone", () => db.getDb().orders.where("status").equals("settled").count())).toBe(30);
  });

  it("still uploads bills when confirming the counter's offline numbers fails", async () => {
    server.fakeServer.claimFails = true;
    await on("counter", async () => {
      const d = db.getDb();
      await d.meta.put({ key: "restaurantId", value: R });
      await d.meta.put({ key: `offlineClaims:${R}`, value: JSON.stringify([{ series: "KOT", requestId: "00000000-0000-4000-8000-000000000001", number: 21 }]) });
      await addOrder(order("o-claim", { status: "held" }));
    });
    await syncNow("counter");
    expect(await on("counter", () => db.getDb().outbox.count())).toBe(0);
    await syncNow("manager-phone");
    expect(await on("manager-phone", () => db.getDb().orders.where("uid").equals("o-claim").count())).toBe(1);
  });

  it("still receives the counter's running bills when its own upload keeps failing (owner, 21 Dec 2026)", async () => {
    await on("counter", () => addOrder(order("o-live")));
    await syncNow("counter");
    // The admin terminal holds an old bill the server won't take.
    await on("admin", () => addOrder(order("o-old", { tableId: "T9" })));
    server.fakeServer.pushBroken = true;
    await expect(syncNow("admin")).rejects.toBeTruthy();
    expect(await on("admin", () => db.getDb().orders.where("uid").equals("o-live").count())).toBe(1);
    // Its own bill stays queued for the next try.
    expect(await on("admin", () => db.getDb().outbox.count())).toBe(1);
  });

  it("says so when the cloud session has lapsed instead of reporting an empty sync (owner, 21 Dec 2026)", async () => {
    await on("counter", () => addOrder(order("o-live2")));
    await syncNow("counter");
    server.fakeServer.signedOut = true;
    await expect(syncNow("admin")).rejects.toThrow(/not signed in to the cloud/);
    server.fakeServer.signedOut = false;
    await syncNow("admin");
    expect(await on("admin", () => db.getDb().orders.where("uid").equals("o-live2").count())).toBe(1);
  });

  it("keeps offering a refused running bill until the cloud takes it, then the admin gets it (owner, 21 Dec 2026)", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    server.fakeServer.refuseBills.add("o-nc");
    await on("billdesk", () => addOrder(order("o-nc", { discountPct: 100, discountAmt: 200, total: 0 })));
    await syncNow("billdesk");
    // Kept on the billdesk, with the cloud's reason, and not lost.
    expect(await on("billdesk", () => db.getDb().orders.where("uid").equals("o-nc").count())).toBe(1);
    expect(await on("billdesk", async () => (await db.getDb().meta.get("heldReasons"))?.value)).toContain("order:o-nc");
    await syncNow("admin");
    expect(await on("admin", () => db.getDb().orders.where("uid").equals("o-nc").count())).toBe(0);
    // The owner fixes the rule; the next retry window sends it without anyone tapping anything.
    server.fakeServer.refuseBills.delete("o-nc");
    await on("billdesk", () => db.getDb().meta.put({ key: "heldRetryAt", value: 0 }));
    await syncNow("billdesk");
    await syncNow("admin");
    expect(await on("admin", () => db.getDb().orders.where("uid").equals("o-nc").count())).toBe(1);
    expect(await on("billdesk", async () => (await db.getDb().meta.get("heldReasons"))?.value)).not.toContain("order:o-nc");
  });

  it("lets the admin pull a bill the cloud refused from the counter, without the counter's login changing (owner, 21 Dec 2026)", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    server.fakeServer.refuseBills.add("o-d2");
    await on("billdesk", () => addOrder(order("o-d2", { tableId: "D2", tableLabel: "D2", discountPct: 100, discountAmt: 200, total: 0 })));
    await syncNow("billdesk");
    const held = await import("@/lib/held-bills");
    const waiting = await on("admin", () => held.loadHeldBills(R));
    expect(waiting.map((h) => h.record_id)).toEqual(["o-d2"]);
    // The admin accepts: it goes up under the admin's login and reaches every terminal.
    await on("admin", () => sync.adoptHeldRecords(R, waiting));
    expect(server.fakeServer.heldBills.size).toBe(0);
    await syncNow("manager-phone");
    expect(await on("manager-phone", async () => (await db.getDb().orders.where("uid").equals("o-d2").first())?.tableLabel)).toBe("D2");
  });

  it("does not rebuild a discounted cloud bill when its ticket arrives before the bill page", async () => {
    const real = order("backlog", { discountPct: 10, discountAmt: 20, total: 189, customer: { name: "Returning guest" } });
    await on("billdesk", () => addOrder(real));
    await syncNow("billdesk");
    // The admin has only the early ticket page, not the later order page yet.
    await on("admin", async () => {
      await db.getDb().kots.add({ uid: "early-kot", orderUid: "backlog", orderId: 0, billNo: real.billNo, tableId: "D2", tableLabel: "D2", station: "Indian", kind: "order", status: "new", lines: [{ itemId: "d1", name: "Dish d1", qty: 2 }], createdAt: 1 });
      await db.getDb().restTables.put(table("D2"));
    });
    const { rebuildMissingBill } = await import("@/lib/missing-bills-actions");
    const result = await on("admin", () => rebuildMissingBill({ orderUid: "backlog", table: "D2", tickets: ["early-kot"], items: 2, firstAt: 1, lastAt: 1 }, R));
    expect(result).toBeNull();
    expect(await on("admin", () => db.getDb().outbox.count())).toBe(0);
    expect(await on("admin", async () => (await db.getDb().restTables.get("D2"))?.status)).toBe("free");
    await syncNow("admin");
    const received = await on("admin", () => db.getDb().orders.where("uid").equals("backlog").first());
    expect(received?.discountPct).toBe(10);
    expect(received?.customer?.name).toBe("Returning guest");
    expect(received?.total).toBe(189);
  });

  it("rebuilds a bill on the admin from its kitchen tickets when the counter never hands it over (owner, 21 Dec 2026)", async () => {
    // The billdesk's bill is refused, its kitchen ticket goes through; the billdesk then stays on an old version.
    server.fakeServer.staffOnly.add("billdesk");
    server.fakeServer.refuseBills.add("o-d2b");
    await on("billdesk", () => addOrder(order("o-d2b", { tableId: "D2", tableLabel: "D2" }), [{ uid: "k-d2b", orderUid: "o-d2b", billNo: "C1/26-27/0099", tableId: "D2", tableLabel: "D2", station: "Beverages", kind: "order", lines: [{ itemId: "d1", name: "Dish d1", qty: 2 }], status: "new", createdAt: 1 }]));
    await syncNow("billdesk");
    server.fakeServer.heldBills.clear(); // as if the counter never left a copy
    await on("admin", async () => { await db.getDb().menu.put(dish("d1", 100)); });
    await syncNow("admin");
    const { missingBills } = await import("@/lib/missing-bills");
    const { rebuildMissingBill } = await import("@/lib/missing-bills-actions");
    const missing = await on("admin", async () => missingBills(await db.getDb().kots.toArray(), new Set((await db.getDb().orders.toArray()).map((o) => o.uid!))));
    expect(missing.map((m) => [m.orderUid, m.items])).toEqual([["o-d2b", 2]]);
    const rebuilt = await on("admin", () => rebuildMissingBill(missing[0]!, R));
    expect([rebuilt?.total, rebuilt?.billNo, rebuilt?.tableLabel]).toEqual([210, "C1/26-27/0099", "D2"]);
    await syncNow("admin");
    await syncNow("manager-phone");
    expect(await on("manager-phone", async () => (await db.getDb().orders.where("uid").equals("o-d2b").first())?.lines[0]?.qty)).toBe(2);
  });

  it("keeps queued voids and payment corrections when the cloud still has the older settled bill", async () => {
    await on("admin", async () => {
      await addOrder(order("o-void-pending", { status: "settled", settledAt: 100 }));
      await addOrder(order("o-amend-pending", { status: "settled", settledAt: 100 }));
    });
    await syncNow("admin");

    await on("admin", async () => {
      const d = db.getDb();
      const voided = (await d.orders.where("uid").equals("o-void-pending").first())!;
      const { voidSettledBill } = await import("@/lib/bill-actions");
      await voidSettledBill(voided, "Guest returned the order", "Owner");
      const corrected = (await d.orders.where("uid").equals("o-amend-pending").first())!;
      await d.orders.put({ ...corrected, payments: [{ mode: "upi", amount: 210 }], synced: false });
      await db.markDirty(["order", "o-amend-pending"]);
    });

    server.fakeServer.pushBroken = true;
    await expect(syncNow("admin")).rejects.toThrow(/push failed on the server/);

    const left = await on("admin", async () => ({
      voided: await db.getDb().orders.where("uid").equals("o-void-pending").first(),
      corrected: await db.getDb().orders.where("uid").equals("o-amend-pending").first(),
      queued: (await db.getDb().outbox.toArray()).map((entry) => entry.recordId).sort(),
    }));
    expect(left.voided?.status).toBe("void");
    expect(left.voided?.voidReason).toBe("Guest returned the order");
    expect(left.corrected?.status).toBe("settled");
    expect(left.corrected?.payments).toEqual([{ mode: "upi", amount: 210 }]);
    expect(left.queued).toEqual(["o-amend-pending", "o-void-pending"]);
    expect((server.fakeServer.rows.get(`${R}|order|o-void-pending`)!.payload as Order).status).toBe("settled");

    server.fakeServer.pushBroken = false;
    await syncNow("admin");
    expect(await on("admin", () => db.getDb().outbox.count())).toBe(0);
    expect((server.fakeServer.rows.get(`${R}|order|o-void-pending`)!.payload as Order).status).toBe("void");
    expect((server.fakeServer.rows.get(`${R}|order|o-amend-pending`)!.payload as Order).payments).toEqual([{ mode: "upi", amount: 210 }]);
  });

  it("keeps a newer correction made while an earlier one is uploading", async () => {
    server.fakeServer.versioned = true;
    sync.resetVersionedServerProbe();
    await on("admin", () => addOrder(order("o-amend-race", { status: "settled", settledAt: 100 })));
    await syncNow("admin");
    await on("admin", async () => {
      const d = db.getDb();
      const bill = (await d.orders.where("uid").equals("o-amend-race").first())!;
      await d.orders.put({ ...bill, payments: [{ mode: "cash", amount: 210 }], synced: false });
      await db.markDirty(["order", "o-amend-race"]);
    });

    const rpc = server.supabase.rpc;
    let edited = false;
    server.supabase.rpc = (async (name?: string, args?: Parameters<typeof rpc>[1]) => {
      const result = await rpc(name, args);
      if (!edited && (name === "push_restaurant_records_from" || name === "push_restaurant_records")) {
        edited = true;
        await on("admin", async () => {
          const d = db.getDb();
          const bill = (await d.orders.where("uid").equals("o-amend-race").first())!;
          await d.orders.put({ ...bill, payments: [{ mode: "upi", amount: 210 }], synced: false });
          await db.markDirty(["order", "o-amend-race"]);
        });
        // The immediate retry fails, leaving the newer edit queued when closed-bill recovery runs.
        server.fakeServer.pushBroken = true;
      }
      return result;
    }) as typeof rpc;
    try { await expect(syncNow("admin")).rejects.toThrow(/push failed on the server/); } finally { server.supabase.rpc = rpc; }

    const pending = await on("admin", async () => ({
      bill: await db.getDb().orders.where("uid").equals("o-amend-race").first(),
      queued: await db.getDb().outbox.count(),
    }));
    expect({
      payments: pending.bill?.payments,
      queued: pending.queued,
      cloud: (server.fakeServer.rows.get(`${R}|order|o-amend-race`)!.payload as Order).payments,
    }).toEqual({
      payments: [{ mode: "upi", amount: 210 }],
      queued: 1,
      cloud: [{ mode: "cash", amount: 210 }],
    });

    server.fakeServer.pushBroken = false;
    await syncNow("admin");
    expect(await on("admin", () => db.getDb().outbox.count())).toBe(0);
    expect((server.fakeServer.rows.get(`${R}|order|o-amend-race`)!.payload as Order).payments).toEqual([{ mode: "upi", amount: 210 }]);
  });

  it("drops a counter's stale copy of a bill closed elsewhere once a continuing bill exists (owner, 21 Dec 2026)", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    const line = (qty: number) => [{ itemId: "d1", name: "Dish d1", price: 100, qty, veg: true, gstRate: 5, station: "Indian" }];
    // The bill reaches everyone with 1 item; the admin closes it as NC.
    await on("billdesk", () => addOrder(order("o-old", { tableId: "D2", lines: line(1), kotSubmittedQty: { d1: 1 } })));
    await syncNow("billdesk");
    await syncNow("admin");
    await on("admin", async () => {
      const d = db.getDb(); const o = (await d.orders.where("uid").equals("o-old").first())!;
      await d.orders.put({ ...o, status: "settled", settledAt: Date.now(), discountPct: 100, discountAmt: 100, total: 0, payments: [], synced: false });
      await db.markDirty(["order", "o-old"]);
    });
    await syncNow("admin");
    // The billdesk never takes the closing in (its copy is pending) and keeps adding: 4 items in all.
    await on("billdesk", async () => {
      const d = db.getDb(); const o = (await d.orders.where("uid").equals("o-old").first())!;
      await d.orders.put({ ...o, status: "held", lines: line(4), kotSubmittedQty: { d1: 4 }, synced: false });
      await db.markDirty(["order", "o-old"]);
    });
    // The continuing bill carries the 2 items the kitchen had by then.
    await on("admin", () => addOrder(order("o-new", { tableId: "D2", lines: line(2), kotSubmittedQty: { d1: 2 }, continuationOf: "o-old" })));
    await syncNow("admin");
    await syncNow("billdesk");
    await syncNow("billdesk");
    const [old, next] = await on("billdesk", async () => [await db.getDb().orders.where("uid").equals("o-old").first(), await db.getDb().orders.where("uid").equals("o-new").first()] as const);
    expect(old?.status).toBe("settled");
    // 4 sent = 1 on the closed bill + 2 on the continuation + 1 sent after it was made.
    expect(next?.kotSubmittedQty).toEqual({ d1: 3 });
    await syncNow("manager-phone");
    expect(await on("manager-phone", async () => (await db.getDb().orders.where("uid").equals("o-new").first())?.lines[0]?.qty)).toBe(3);
  });

  it("opens a continuing bill itself for items added after its bill was closed elsewhere", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    const line = (qty: number) => [{ itemId: "d1", name: "Dish d1", price: 100, qty, veg: true, gstRate: 5, station: "Indian" }];
    await on("billdesk", () => addOrder(order("o-hut", { tableId: "HUT1", lines: line(3), kotSubmittedQty: { d1: 3 }, customer: { name: "Naveen" } })));
    await syncNow("billdesk");
    await syncNow("admin");
    await on("admin", async () => {
      const d = db.getDb(); const o = (await d.orders.where("uid").equals("o-hut").first())!;
      await d.orders.put({ ...o, status: "settled", settledAt: Date.now(), discountPct: 100, discountAmt: 300, total: 0, payments: [], synced: false });
      await db.markDirty(["order", "o-hut"]);
    });
    await syncNow("admin");
    await on("billdesk", async () => {
      const d = db.getDb(); const o = (await d.orders.where("uid").equals("o-hut").first())!;
      await d.orders.put({ ...o, lines: line(5), kotSubmittedQty: { d1: 5 }, synced: false });
      await db.markDirty(["order", "o-hut"]);
    });
    await syncNow("billdesk");
    await syncNow("billdesk");
    await syncNow("admin");
    const bills = await on("admin", async () => (await db.getDb().orders.toArray()).map((o) => [o.status, o.continuationOf ?? "", o.kotSubmittedQty, o.customer?.name]));
    expect(bills).toEqual(expect.arrayContaining([["settled", "", { d1: 3 }, "Naveen"], ["held", "o-hut", { d1: 2 }, "Naveen"]]));
  });

  it("takes the cloud's closing for bills a counter can no longer read, and never sends them to the admin (owner, 22 Dec 2026)", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    server.fakeServer.staffCantReadClosed = true;
    const line = (qty: number) => [{ itemId: "d1", name: "Dish d1", price: 100, qty, veg: true, gstRate: 5, station: "Indian" }];
    await on("billdesk", () => addOrder(order("o-hut", { tableId: "HUT1", tableLabel: "Hut 1", lines: line(1), kotSubmittedQty: { d1: 1 } })));
    await syncNow("billdesk");
    await syncNow("admin");
    // The admin closes the bill and the continuing bill made for the later items.
    await on("admin", () => addOrder(order("o-cont", { tableId: "HUT1", lines: line(3), kotSubmittedQty: { d1: 3 }, continuationOf: "o-hut" })));
    await syncNow("admin");
    await syncNow("billdesk"); // the counter sees the continuing bill while it is still running
    for (const [uid, no] of [["o-hut", "POS/0238"], ["o-cont", "POS/0364"]] as const) {
      await on("admin", async () => {
        const d = db.getDb(); const o = (await d.orders.where("uid").equals(uid).first())!;
        await d.orders.put({ ...o, billNo: no, status: "settled", settledAt: Date.now(), discountPct: 100, total: 0, payments: [], synced: false });
        await db.markDirty(["order", uid]);
      });
    }
    await syncNow("admin");
    // The counter, unaware, closes its own copies as NC with every item: the cloud refuses both.
    for (const uid of ["o-hut", "o-cont"]) {
      await on("billdesk", async () => {
        const d = db.getDb(); const o = (await d.orders.where("uid").equals(uid).first())!;
        await d.orders.put({ ...o, status: "settled", settledAt: Date.now(), lines: line(4), kotSubmittedQty: { d1: 4 }, discountPct: 100, total: 0, payments: [], synced: false });
        await db.markDirty(["order", uid]);
      });
    }
    await syncNow("billdesk");
    await syncNow("billdesk");
    expect(server.fakeServer.heldBills.size).toBe(0);
    const left = await on("billdesk", async () => ({
      outbox: await db.getDb().outbox.count(),
      bills: (await db.getDb().orders.toArray()).map((o) => [o.uid, o.status, o.billNo]).sort(),
    }));
    expect(left.outbox).toBe(0);
    expect(left.bills).toEqual([["o-cont", "settled", "POS/0364"], ["o-hut", "settled", "POS/0238"]]);
    // The cloud keeps the admin's closing.
    expect((server.fakeServer.rows.get(`${R}|order|o-hut`)!.payload as Order).lines[0]?.qty).toBe(1);
    const held = await import("@/lib/held-bills");
    expect(await on("admin", () => held.loadHeldBills(R))).toEqual([]);
  });

  it("clears a held copy of a bill that is already closed instead of offering it to the admin", async () => {
    await on("admin", () => addOrder(order("o-shut", { status: "settled", settledAt: Date.now(), billNo: "POS/0237", total: 0, payments: [], discountPct: 100 })));
    await syncNow("admin");
    // A copy left before the cloud rule existed.
    server.fakeServer.heldBills.set(`${R}|order|o-shut`, { restaurant_id: R, kind: "order", record_id: "o-shut", payload: order("o-shut"), reason: "Only the owner or a manager can close a no-charge bill", sent_by_name: "Billdesk", updated_at: new Date().toISOString() });
    const held = await import("@/lib/held-bills");
    expect(await on("admin", () => held.loadHeldBills(R))).toEqual([]);
    expect(server.fakeServer.heldBills.size).toBe(0);
  });

  it("keeps a refused bill on the list to resend even when the connection drops before it is put back (audit, 22 Dec 2026)", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    server.fakeServer.refuseBills.add("o-drop");
    await on("billdesk", () => addOrder(order("o-drop")));
    // The cloud refuses the bill, and the connection drops right after its answer arrives.
    const from = server.supabase.from;
    let attempts = 0;
    server.supabase.from = ((table: string) => {
      const q = from(table) as { upsert?: (...a: unknown[]) => Promise<unknown> };
      if (table !== "restaurant_records" || !q.upsert) return q;
      const upsert = q.upsert.bind(q);
      return { ...q, upsert: async (...a: unknown[]) => {
        const r = await upsert(...a);
        // The batch is refused, then the bill is tried on its own: the drop comes after that answer.
        if ((a[0] as { record_id: string }[]).some((row) => row.record_id === "o-drop") && ++attempts === 2) server.fakeServer.offline = true;
        return r;
      } };
    }) as typeof from;
    try { await syncNow("billdesk").catch(() => undefined); } finally { server.supabase.from = from; server.fakeServer.offline = false; }
    const { unsentBillCount } = await import("@/lib/db");
    expect(await on("billdesk", () => db.getDb().outbox.count())).toBe(0);
    // Not in the outbox any more, but still counted as unsent and still offered again later.
    expect(await on("billdesk", () => unsentBillCount())).toBe(1);
    expect(await on("billdesk", async () => (await db.getDb().orders.where("uid").equals("o-drop").first())?.uid)).toBe("o-drop");
    server.fakeServer.refuseBills.delete("o-drop");
    server.fakeServer.staffOnly.delete("billdesk");
    await on("billdesk", () => sync.requeueHeldRecords());
    await syncNow("billdesk");
    expect(server.fakeServer.rows.get(`${R}|order|o-drop`)).toBeDefined();
    expect(await on("billdesk", () => unsentBillCount())).toBe(0);
  });

  it("never clears a device for another outlet while it holds a refused bill (audit, 22 Dec 2026)", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    server.fakeServer.refuseBills.add("o-keep");
    await on("billdesk", () => addOrder(order("o-keep")));
    await syncNow("billdesk");
    expect(await on("billdesk", () => db.getDb().outbox.count())).toBe(0);
    const { freeDeviceFor } = await import("@/lib/device-switch");
    const refusal = await on("billdesk", () => freeDeviceFor(["another-outlet"]));
    expect(refusal).toMatch(/haven't reached the cloud/);
    expect(await on("billdesk", async () => (await db.getDb().orders.where("uid").equals("o-keep").first())?.uid)).toBe("o-keep");
  });

  it("hands every unsent bill to the admin before a device is cleared on purpose", async () => {
    server.fakeServer.staffOnly.add("billdesk");
    server.fakeServer.refuseBills.add("o-left");
    await on("billdesk", () => addOrder(order("o-left")));
    await syncNow("billdesk");
    server.fakeServer.heldBills.clear();
    await on("billdesk", () => addOrder(order("o-queued")));
    server.fakeServer.offline = true; // the second one never got a chance to go up
    server.fakeServer.offline = false;
    const handed = await on("billdesk", () => sync.handOverUnsentBills(R));
    expect(handed).toBe(2);
    expect([...server.fakeServer.heldBills.keys()].sort()).toEqual([`${R}|order|o-left`, `${R}|order|o-queued`]);
  });

  it("settles two edits to the same table by push order, and every device ends up agreeing", async () => {
    for (const device of ["counter", "waiter"]) {
      await on(device, async () => { await db.getDb().restTables.put(table("T1")); });
    }
    await on("counter", async () => { await db.getDb().restTables.put(table("T1")); await db.markDirty(["table", "T1"]); });
    await syncNow("counter");
    await syncNow("waiter");

    // Waiter reserves T1 while offline; meanwhile the counter seats guests at T1 and syncs first.
    await on("waiter", async () => { await db.getDb().restTables.update("T1", { status: "reserved" }); await db.markDirty(["table", "T1"]); });
    await on("counter", async () => { await db.getDb().restTables.update("T1", { status: "occupied", runningTotal: 450 }); await db.markDirty(["table", "T1"]); });
    await syncNow("counter");
    await syncNow("waiter");
    await syncNow("counter");

    const statuses = await Promise.all(["counter", "waiter"].map((d) => on(d, async () => (await db.getDb().restTables.get("T1"))?.status)));
    expect(statuses).toEqual(["reserved", "reserved"]);
    expect([...server.fakeServer.rows.values()].find((r) => r.record_id === "T1")?.payload).toMatchObject({ status: "reserved" });
  });

  it("pages a big backlog to a new device and doesn't download it again", async () => {
    await on("counter", async () => {
      const items = Array.from({ length: 1234 }, (_, i) => dish(`d${i}`, 100 + i));
      await db.getDb().menu.bulkPut(items);
      await db.markDirty(...items.map((m): ["menu", string] => ["menu", m.id]));
    });
    await syncNow("counter");
    expect(server.fakeServer.requests.upsert).toBe(7); // batches of 200

    server.fakeServer.requests = { upsert: 0, select: 0, rowsReturned: 0 };
    await syncNow("new-tablet");
    expect(await on("new-tablet", () => db.getDb().menu.count())).toBe(1234);
    expect(server.fakeServer.requests.select).toBe(3); // pages of 500

    server.fakeServer.requests = { upsert: 0, select: 0, rowsReturned: 0 };
    await syncNow("new-tablet");
    // The 10-second safety overlap is checked by keys only: no row is downloaded again.
    expect(server.fakeServer.requests.select).toBe(2);
    expect(server.fakeServer.requests.payloadRows ?? 0).toBe(0);
    expect(await on("new-tablet", () => db.getDb().menu.count())).toBe(1234);
  });

  it("still picks up a row that committed with a timestamp just behind the last pull", async () => {
    await on("counter", async () => { await db.getDb().menu.put(dish("first")); await db.markDirty(["menu", "first"]); });
    await syncNow("counter");
    await syncNow("kitchen");
    const cursor = await on("kitchen", async () => (await db.getDb().meta.get("pullCursor"))?.value);
    expect(typeof cursor).toBe("string");
    const behind = Date.parse(String(cursor)) - 5000;
    server.fakeServer.insertAt({ restaurant_id: R, kind: "menu", record_id: "late", payload: dish("late"), deleted: false }, behind);
    await syncNow("kitchen");
    expect(await on("kitchen", () => db.getDb().menu.get("late"))).toBeTruthy();
  });

  it("refuses a cashier's menu and settings changes without holding up their sales, and puts the menu back", async () => {
    await on("owner", async () => { await db.getDb().menu.put(dish("d1", 100)); await db.markDirty(["menu", "d1"]); });
    await syncNow("owner");
    await syncNow("cashier");

    server.fakeServer.staffOnly.add("cashier");
    rememberedRole = "cashier";
    await on("cashier", async () => {
      await db.saveSettings({ name: "Renamed by cashier" });
      await db.getDb().menu.put(dish("d1", 150)); // price change
      await db.getDb().menu.put(dish("new-dish", 90)); // new dish
      await db.markDirty(["menu", "d1"], ["menu", "new-dish"]);
      await addOrder(order("o-5001", { status: "settled" }));
    });
    await syncNow("cashier"); // no error: the sale goes through

    expect(await on("cashier", () => db.getDb().outbox.count())).toBe(0);
    const kinds = [...server.fakeServer.rows.values()].map((r) => `${r.kind}:${r.record_id}`).sort();
    expect(kinds).toEqual(["menu:d1", "order:o-5001"]);
    expect([...server.fakeServer.rows.values()].find((r) => r.record_id === "d1")?.payload).toMatchObject({ price: 100 });
    // The cashier's screen matches the cloud again.
    expect((await on("cashier", () => db.getDb().menu.get("d1")))?.price).toBe(100);
    expect(await on("cashier", () => db.getDb().menu.get("new-dish"))).toBeUndefined();
    const notice = await on("cashier", async () => (await db.getDb().meta.get("syncNotice"))?.value);
    expect(JSON.parse(String(notice))).toMatchObject({ count: 3 });
    expect(sync.describeNotice(notice)).toMatch(/3 changes to restaurant details, menu were undone/);
  });

  it("drops test bills a device held offline from before launch, and keeps everything made after", async () => {
    // Offline since before launch, the counter holds an old test bill and its ticket.
    await on("old-counter", () => addOrder(order("o-test", { status: "held", createdAt: Date.parse("2026-10-19T11:00:00Z") })));
    server.fakeServer.launchedAt = Date.parse("2026-10-24T04:05:00Z");
    // After launch it takes a real bill, then reconnects.
    await on("old-counter", () => addOrder(order("o-real", { status: "settled", createdAt: Date.parse("2026-10-25T13:54:00Z") })));
    await syncNow("old-counter");

    const kept = [...server.fakeServer.rows.values()].filter((r) => r.kind === "order").map((r) => r.record_id);
    expect(kept).toEqual(["o-real"]);
    // The device no longer shows the old test bill, has nothing stuck waiting, and says why.
    expect(await on("old-counter", () => db.getDb().orders.where("uid").equals("o-test").first())).toBeUndefined();
    expect(await on("old-counter", () => db.getDb().outbox.count())).toBe(0);
    const notice = await on("old-counter", async () => (await db.getDb().meta.get("syncNotice"))?.value);
    expect(sync.describeNotice(notice)).toMatch(/1 test record from before launch .* was removed from this device/);
    expect(sync.describeNotice(notice)).not.toMatch(/owner or a manager/);
  });

  it("won't let staff rewrite a settled bill, and restores the original on their device", async () => {
    await on("counter", () => addOrder(order("o-6001", { status: "settled", total: 210 })));
    await syncNow("counter");
    server.fakeServer.staffOnly.add("counter");
    await on("counter", async () => {
      const d = db.getDb();
      const o = await d.orders.where("uid").equals("o-6001").first();
      await d.orders.update(o!.id!, { total: 10 });
      await db.markDirty(["order", "o-6001"]);
      await addOrder(order("o-6002", { status: "held" }));
    });
    await syncNow("counter");
    expect([...server.fakeServer.rows.values()].find((r) => r.record_id === "o-6001")?.payload).toMatchObject({ total: 210 });
    expect([...server.fakeServer.rows.values()].some((r) => r.record_id === "o-6002")).toBe(true);
    expect((await on("counter", () => db.getDb().orders.where("uid").equals("o-6001").first()))?.total).toBe(210);
  });

  it("keeps retrying when the cloud can't be reached, rather than dropping changes", async () => {
    server.fakeServer.offline = true;
    await on("counter", () => addOrder(order("o-7001")));
    await expect(syncNow("counter")).rejects.toBeTruthy();
    expect(await on("counter", () => db.getDb().outbox.count())).toBe(1);
  });

  it("shares a guest's WhatsApp yes with every device, and campaigns only reach guests who said yes", async () => {
    const marketing = await import("@/lib/marketing-actions");
    const logic = await import("@/lib/marketing-logic");
    await on("counter", async () => {
      await marketing.setWhatsappConsent("+91 90000 00001", true, "in person", "Asha");
      await db.getDb().customers.put({ id: "9000000002", phone: "9000000002", name: "Bina", createdAt: 1 });
      await db.markDirty(["customer", "9000000002"]);
    });
    await syncNow("counter");
    await syncNow("manager-phone");
    const guests = await on("manager-phone", async () => logic.buildAudience(await db.getDb().customers.toArray(), []));
    expect(guests.find((g) => g.id === "9000000001")?.optIn).toBe(true);
    const { ready } = logic.pickRecipients(guests, "all", Date.now());
    expect(ready.map((r) => r.name)).toEqual(["Asha"]);

    // Messaging her records the time on every device, so she isn't messaged again too soon.
    await on("manager-phone", () => marketing.markMessaged(["9000000001"]));
    await syncNow("manager-phone");
    await syncNow("counter");
    const again = await on("counter", async () => logic.pickRecipients(logic.buildAudience(await db.getDb().customers.toArray(), []), "all", Date.now()));
    expect(again.ready).toEqual([]);
    expect(again.skipped.map((s) => s.reason).sort()).toEqual(["messaged recently", "no consent"]);
  });

  it("won't mix two restaurants' data on one device", async () => {
    await syncNow("counter", "restaurant-1");
    await expect(syncNow("counter", "restaurant-2")).rejects.toThrow(/another restaurant/);
  });

  it("keeps stock levels right when ledger entries arrive more than once", async () => {
    await on("store-room", async () => {
      await stock.recordStockEntry({ type: "purchase", items: [{ materialId: "paneer", qty: 5, unitCost: 380 }] });
      const purchase = (await db.getDb().stockEntries.toArray())[0];
      if (!purchase) throw new Error("Missing purchase");
      const entry = { id: "supplier-return-1", at: Date.now(), type: "return" as const, purchaseId: purchase.id, items: [{ materialId: "paneer", qty: -0.4, unitCost: 380 }] };
      await stock.recordStockEntry(entry);
      await stock.recordStockEntry(entry); // the same recorded return is idempotent
    });
    expect((await on("store-room", () => db.getMaterialLevels())).get("paneer")).toBe(4.6);
    await syncNow("store-room");
    await syncNow("counter");
    await syncNow("counter"); // overlap re-delivers recent entries
    expect((await on("counter", () => db.getMaterialLevels())).get("paneer")).toBe(4.6);
  });

  it("removes a deleted dish from every device", async () => {
    await on("counter", async () => { await db.getDb().menu.put(dish("gone")); await db.markDirty(["menu", "gone"]); });
    await syncNow("counter");
    await syncNow("waiter");
    expect(await on("waiter", () => db.getDb().menu.get("gone"))).toBeTruthy();
    await on("counter", async () => { await db.getDb().menu.delete("gone"); await db.markDirty(["menu", "gone"]); });
    await syncNow("counter");
    await syncNow("waiter");
    expect(await on("waiter", () => db.getDb().menu.get("gone"))).toBeUndefined();
  });

  it("removes cached dishes through content-free notices when deleted payloads are hidden", async () => {
    await on("counter", async () => { await db.getDb().menu.put(dish("private-gone")); await db.markDirty(["menu", "private-gone"]); });
    await syncNow("counter");
    await syncNow("waiter");
    expect(await on("waiter", () => db.getDb().menu.get("private-gone"))).toBeTruthy();
    await on("counter", async () => { await db.getDb().menu.delete("private-gone"); await db.markDirty(["menu", "private-gone"]); });
    await syncNow("counter");
    server.fakeServer.privateDeleted = true;
    await syncNow("waiter");
    expect(await on("waiter", () => db.getDb().menu.get("private-gone"))).toBeUndefined();
    expect(await on("waiter", async () => (await db.getDb().meta.get(`deletedRecords:${R}`))?.value)).toBeTruthy();
  });

  it("keeps queued local edits and retries skipped deletion notices after the upload problem is resolved", async () => {
    await on("waiter", async () => { await db.getDb().menu.put(dish("pending-gone")); await db.markDirty(["menu", "pending-gone"]); });
    server.fakeServer.insertAt({ restaurant_id: R, kind: "menu", record_id: "pending-gone", payload: { name: "Removed" }, deleted: true, version: 2 }, server.fakeServer.now);
    server.fakeServer.privateDeleted = true;
    server.fakeServer.pushBroken = true;
    server.fakeServer.versioned = true;
    await expect(syncNow("waiter")).rejects.toBeTruthy();
    expect(await on("waiter", () => db.getDb().menu.get("pending-gone"))).toBeTruthy();
    expect(await on("waiter", async () => (await db.getDb().meta.get(`deletedRecords:${R}`))?.value)).toBeUndefined();
    // Simulate the user resolving this unsent edit by accepting the cloud's removal.
    await on("waiter", () => db.getDb().outbox.delete("menu:pending-gone"));
    server.fakeServer.pushBroken = false;
    await syncNow("waiter");
    expect(await on("waiter", () => db.getDb().menu.get("pending-gone"))).toBeUndefined();
  });

  it("keeps both bills when two counters settle at the same moment", async () => {
    await on("counter-1", () => addOrder(order("o-1001", { status: "settled", billNo: "C1/26-27/0001" })));
    await on("counter-2", () => addOrder(order("o-2001", { status: "settled", billNo: "C2/26-27/0001" })));
    await syncNow("counter-1");
    await syncNow("counter-2");
    await syncNow("counter-1");
    for (const d of ["counter-1", "counter-2"]) {
      expect((await on(d, () => db.getDb().orders.toArray())).map((o) => o.billNo).sort()).toEqual(["C1/26-27/0001", "C2/26-27/0001"]);
    }
  });

  it("finds a table's running bill by index, ignoring its settled history", async () => {
    await on("counter", async () => {
      for (let i = 0; i < 200; i += 1) await db.getDb().orders.add(order(`o-h${i}`, { status: "settled", createdAt: i }));
      await db.getDb().orders.add(order("o-run", { status: "held", createdAt: 999 }));
    });
    const { latestHeldOrder } = await import("@/lib/table-actions");
    expect((await on("counter", () => latestHeldOrder("T1")))?.uid).toBe("o-run");
  });

  it("indexes bills from older app versions by guest phone, so the Guests page finds them without scanning every bill", async () => {
    server.fakeServer.insertAt({ restaurant_id: R, kind: "order", record_id: "o-old", payload: order("o-old", { status: "settled", customer: { phone: "+91 98765 43210" } }), deleted: false }, server.fakeServer.now);
    await syncNow("tablet");
    const found = await on("tablet", () => db.getDb().orders.where("customerId").above("").toArray());
    expect(found.map((o) => [o.uid, o.customerId])).toEqual([["o-old", "9876543210"]]);
  });
});
