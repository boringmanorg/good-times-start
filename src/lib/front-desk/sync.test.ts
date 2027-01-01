import { describe, expect, it } from "vitest";
import {
  bookingOf,
  catchUp,
  receive,
  refresh,
  rowOf,
  type Db,
  type Row,
  type Zs,
  type ZsBooking,
  type ZsEvent,
} from "../../../supabase/functions/front-desk-sync/sync";

const booking = (o: Partial<ZsBooking> = {}): ZsBooking => ({
  id: 7,
  version: 2,
  status: "CONFIRMED",
  stayStatus: "UPCOMING",
  channel: { otaName: "AirBNB" },
  stay: { checkIn: "2030-01-02", checkOut: "2030-01-03" },
  guest: { fullName: " Asha Rao " },
  rooms: [{ roomTypeId: 1, checkIn: "2030-01-02", checkOut: "2030-01-03", status: "UPCOMING" }],
  amounts: { currency: "INR", total: 900, balanceDue: 100 },
  createdAt: "2030-01-01T01:00:00Z",
  updatedAt: "2030-01-01T01:00:00Z",
  ...o,
});
const event = (type: string, o: Partial<ZsEvent> = {}): ZsEvent => ({
  type,
  occurredAt: "2030-01-01T02:00:00Z",
  property: { id: 295 },
  data: { booking: booking() },
  ...o,
});
function fake(pages: { items: ZsEvent[]; more: boolean; nextAfter: number }[], fail?: string) {
  const log: string[] = [],
    rows: Row[] = [];
  const db: Db = {
    keyOk: async () => true,
    hotels: async () => [{ restaurant_id: "r", hotel_id: 295, last_sequence: 0 }],
    take: async (_r, x) => void (rows.push(...x), log.push(`take ${x.length}`)),
    saveFree: async (_r, f) => void log.push(`free ${JSON.stringify(f)}`),
    ask: async () => "trig_1",
    mark: async (_r, at) =>
      void log.push(
        at.last_sequence ? `place ${at.last_sequence}` : at.error ? `error ${at.error}` : "ok",
      ),
  };
  const zs: Zs = {
    events: async (_h, after) => {
      if (fail) throw new Error(fail);
      return pages.shift() ?? { items: [], more: false, nextAfter: after };
    },
    available: async () => [{ roomTypeId: 1, date: "2030-01-01", available: 3 }],
  };
  return { db, zs, log, rows };
}
const hotel = { restaurant_id: "r", hotel_id: 295, last_sequence: 0 };

describe("front-desk-sync", () => {
  it("keeps the stay, the money and an Indian mobile, and no email", () => {
    const phone = (p: string) =>
      rowOf({ ...booking(), guest: { fullName: " Asha Rao ", phone: p, email: "a@b" } as never });
    expect(phone("+91 98765 43210")).toMatchObject({
      guest: "Asha Rao",
      via: "Airbnb",
      state: "due",
      balance: 100,
      phone: "9876543210",
      rooms: [[1, "2030-01-02", "2030-01-03"]],
    });
    expect([phone("+44 20 7946 0000").phone, phone("").phone, rowOf(booking()).phone]).toEqual([
      null,
      null,
      null,
    ]);
    expect(JSON.stringify(phone("x"))).not.toMatch(/a@b/);
  });
  it("reads every way a stay can stand", () => {
    const s = (o: Partial<ZsBooking>) => rowOf(booking(o)).state;
    expect([
      s({ stayStatus: "CHECKEDIN" }),
      s({ stayStatus: "CHECKEDOUT" }),
      s({ stayStatus: "NOSHOW" }),
      s({ status: "CANCELLED" }),
    ]).toEqual(["in", "out", "gone", "gone"]);
    expect(s({ rooms: [{ roomTypeId: 1, checkIn: "", checkOut: "", status: "CANCELLED" }] })).toBe(
      "gone",
    );
    expect(
      rowOf(
        booking({ amounts: { currency: "INR", receivedCurrency: "USD", total: 9, balanceDue: 1 } }),
      ).balance,
    ).toBeNull();
  });
  it("only takes bookings out of events", () => {
    expect(bookingOf(event("channel.sync.alert"))).toBeNull();
    expect(bookingOf(event("direct.booking.created"))?.changed_at).toBe("2030-01-01T02:00:00Z");
  });
  it("saves the bookings before it moves its place, page by page", async () => {
    const f = fake([
      {
        items: [
          event("channel.booking.created"),
          event("channel.booking.created", { mode: "test" }),
        ],
        more: true,
        nextAfter: 4,
      },
      { items: [event("channel.sync.alert")], more: false, nextAfter: 6 },
    ]);
    await catchUp(hotel, f.db, f.zs);
    expect(f.log).toEqual(["take 1", "place 4", "place 6", 'free {"1":{"2030-01-01":3}}', "ok"]);
  });
  it("writes down what went wrong and leaves the last good check alone", async () => {
    const f = fake([], "KEY_REVOKED");
    await catchUp(hotel, f.db, f.zs);
    expect(f.log).toEqual(["error KEY_REVOKED"]);
  });
  it("Refresh reads at once and starts the full reading", async () => {
    const f = fake([{ items: [event("channel.booking.cancelled")], more: false, nextAfter: 2 }]);
    const started: string[] = [];
    const start = async (r: string) => started.push(r) > 0;
    expect(await refresh(hotel, f.db, f.zs, start)).toEqual({ live: "done", full: "started" });
    expect([f.rows.length, started]).toEqual([1, ["trig_1"]]);
    expect(await refresh(hotel, { ...f.db, ask: async () => null }, null, start)).toEqual({
      live: "off",
      full: "recent",
    });
    expect(started).toHaveLength(1);
    const no = async () => Promise.reject(new Error("down"));
    expect(await refresh(hotel, f.db, fake([], "X").zs, no)).toEqual({
      live: "failed",
      full: "failed",
    });
    expect(await refresh(hotel, f.db, null, null)).toEqual({ live: "off", full: "off" });
  });
  it("saves a message at once, but not a test one or another hotel's", async () => {
    const f = fake([]);
    expect(await receive(event("channel.booking.created", { mode: "test" }), f.db)).toBeNull();
    expect(
      await receive(event("channel.booking.created", { property: { id: 1 } }), f.db),
    ).toBeNull();
    expect(await receive(event("channel.booking.cancelled"), f.db)).toMatchObject({
      hotel_id: 295,
    });
    expect(f.rows).toHaveLength(1);
  });
});
