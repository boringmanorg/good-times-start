import * as testApi from "vitest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type * as StaffCache from "@/lib/staff-cache";

/** Every login sees all its restaurant's bills; a staff device fetches the older ones once. */
let role = "cashier";
let fake: typeof import("./fakes/fake-dexie");
let server: typeof import("./fakes/fake-supabase");
let db: typeof import("@/lib/db");
let sync: typeof import("@/lib/cloud-sync");
const R = "restaurant-1";
const DAY = 86_400_000;

beforeAll(async () => {
  fake = await import("./fakes/fake-dexie");
  server = await import("./fakes/fake-supabase");
  testApi.vi.doMock("dexie", () => ({ default: fake.default }));
  testApi.vi.doMock("@/lib/supabase-app", () => ({ supabase: server.supabase }));
  testApi.vi.doMock("@/lib/staff-cache", async (original) => ({ ...(await original<typeof StaffCache>()), readRememberedStaff: () => ({ role }) }));
  db = await import("@/lib/db");
  sync = await import("@/lib/cloud-sync");
});
beforeEach(() => { fake.fakeDevices.reset(); server.fakeServer.reset(); fake.fakeDevices.use("counter"); role = "cashier"; });

const bill = (id: string, ageDays: number) => server.fakeServer.insertAt({
  restaurant_id: R, kind: "order", record_id: id, deleted: false, version: 1,
  payload: { uid: id, billNo: `POS/${id}`, status: "settled", lines: [], total: 100, subtotal: 100, payments: [], createdAt: Date.now() - ageDays * DAY, settledAt: Date.now() - ageDays * DAY },
} as never, Date.now() - ageDays * DAY);
const uids = async () => (await db.getDb().orders.toArray()).map((o) => o.uid).sort();

describe("bill history on a staff device", () => {
  it("brings bills behind the pull cursor, then never asks again", async () => {
    bill("0001", 40); bill("0002", 10);
    await db.getDb().meta.put({ key: "pullCursor", value: new Date().toISOString() });
    await sync.fetchBillHistory(R);
    expect(await uids()).toEqual(["0001", "0002"]);
    const asked = server.fakeServer.requests.select;
    await sync.fetchBillHistory(R);
    expect(server.fakeServer.requests.select).toBe(asked);
  });
  it("looks again later while the cloud still returns no older bill", async () => {
    await sync.fetchBillHistory(R);
    bill("0001", 40);
    await db.getDb().meta.put({ key: `billHistory:${R}`, value: Date.now() - 7 * 3_600_000 });
    await sync.fetchBillHistory(R);
    expect(await uids()).toEqual(["0001"]);
  });
  it("skips admins, who already have them", async () => {
    role = "owner"; bill("0001", 40);
    await sync.fetchBillHistory(R);
    expect(await uids()).toEqual([]);
  });
});
