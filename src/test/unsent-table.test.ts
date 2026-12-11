import * as testApi from "vitest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Order, RestaurantTable } from "@/lib/types";

/**
 * A bill starts at its first KOT (owner, 11 Dec 2026). Room 8B was opened at the Billdesk, ₹280
 * of dishes tapped, nothing sent, and the screen left: it then sat in Orders as "Billdesk · ₹280".
 * Leaving such a table now clears its draft and frees it; a table with a KOT is never touched.
 */

type Mocker = { mock?: { module?: (p: string, f: () => unknown) => void }; vi?: { doMock: (p: string, f: () => unknown) => void } };
function mockModule(path: string, factory: () => unknown) {
  const api = testApi as unknown as Mocker;
  if (typeof api.mock?.module === "function") api.mock.module(path, factory);
  else api.vi?.doMock(path, factory);
}

let fake: typeof import("./fakes/fake-dexie");
let db: typeof import("@/lib/db");
let cart: typeof import("@/lib/cart-store");

beforeAll(async () => {
  fake = await import("./fakes/fake-dexie");
  const server = await import("./fakes/fake-supabase");
  mockModule("dexie", () => ({ default: fake.default }));
  mockModule("@/lib/supabase-app", () => ({ supabase: server.supabase }));
  db = await import("@/lib/db");
  cart = await import("@/lib/cart-store");
});
beforeEach(() => { fake.fakeDevices.reset(); fake.fakeDevices.use("billdesk"); });

const table = (id: string, extra: Partial<RestaurantTable> = {}): RestaurantTable => ({ id, label: id, seats: 2, section: "Rooms", status: "free", runningTotal: 0, ...extra }) as RestaurantTable;
const line = { key: "xcb", itemId: "xcb", name: "XTSY Chicken Biryani", price: 280, qty: 1, gstRate: 5, station: "Kitchen" };

describe("leaving a table that never sent a KOT", () => {
  it("clears the unsent dishes and frees the table held by this device", async () => {
    const d = db.getDb();
    await d.restTables.put(table("ROOM-8B", { status: "occupied", runningTotal: 280, heldDevice: "dev-1", heldBy: "Billdesk", heldAt: Date.now() }));
    await d.drafts.put({ id: "ROOM-8B", tableId: "ROOM-8B", lines: [line], discountPct: 0, customer: {}, updatedAt: Date.now() } as never);
    expect(await cart.discardUnsentTable("ROOM-8B", "dev-1")).toBe(1);
    expect(await d.drafts.get("ROOM-8B")).toBeUndefined();
    const t = await d.restTables.get("ROOM-8B");
    expect([t?.status, t?.runningTotal, t?.heldDevice]).toEqual(["free", 0, undefined]);
  });

  it("never touches a table with a running bill, or another device's order in progress", async () => {
    const d = db.getDb();
    await d.restTables.put(table("ROOM-6", { status: "occupied", runningTotal: 480 }));
    await d.orders.put({ uid: "b6", billNo: "", tableId: "ROOM-6", lines: [line], status: "held", createdAt: Date.now(), total: 480 } as unknown as Order);
    await d.drafts.put({ id: "ROOM-6", tableId: "ROOM-6", orderUid: "b6", lines: [line, line], discountPct: 0, customer: {}, updatedAt: Date.now() } as never);
    expect(await cart.discardUnsentTable("ROOM-6", "dev-1")).toBe(0);
    expect((await d.restTables.get("ROOM-6"))?.status).toBe("occupied");
    expect(await d.drafts.get("ROOM-6")).toBeDefined();

    await d.restTables.put(table("D2", { status: "occupied", runningTotal: 120, heldDevice: "waiter-phone", heldAt: Date.now() }));
    await cart.discardUnsentTable("D2", "dev-1");
    expect((await d.restTables.get("D2"))?.heldDevice).toBe("waiter-phone");

    // An amount with no hold may be another counter's bill still syncing here: leave it.
    await d.restTables.put(table("D3", { status: "occupied", runningTotal: 450 }));
    await cart.discardUnsentTable("D3", "dev-1");
    expect((await d.restTables.get("D3"))?.status).toBe("occupied");
  });
});
