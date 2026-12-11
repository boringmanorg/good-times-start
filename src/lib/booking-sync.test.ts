import { describe, expect, it } from "vitest";
import { BOOKINGS_FULL_EVERY_MS, BOOKINGS_KEPT_DAYS, bookingRead, mergeBookings, type Reservation } from "./reservations";

const now = Date.parse("2026-12-11T12:00:00Z");
const row = (id: string, arrival: string, updated: string, status: Reservation["status"] = "pending") =>
  ({ id, arrival_at: arrival, updated_at: updated, status, party_size: 2 }) as unknown as Reservation & { updated_at: string };

describe("bookings read only what changed", () => {
  it("reads everything the first time and every 6 hours", () => {
    expect(bookingRead(null, now).full).toBe(true);
    const rows = [row("a", "2026-12-12T10:00:00Z", "2026-12-11T11:00:00Z")];
    expect(bookingRead({ rows, fullAt: now - BOOKINGS_FULL_EVERY_MS }, now).full).toBe(true);
    const plan = bookingRead({ rows }, now);
    expect(plan.full).toBe(true);
    if (plan.full) expect(Date.parse(plan.arrivalFrom)).toBe(now - BOOKINGS_KEPT_DAYS * 86_400_000);
  });
  it("otherwise asks only for changes since the newest one, with a minute of overlap", () => {
    const rows = [row("a", "2026-12-12T10:00:00Z", "2026-12-11T11:00:00Z"), row("b", "2026-12-13T10:00:00Z", "2026-12-11T11:30:00Z")];
    expect(bookingRead({ rows, fullAt: now - 60_000 }, now)).toEqual({ full: false, since: "2026-12-11T11:29:00.000Z" });
  });
  it("lays changes over the cache by id, drops old arrivals, keeps arrival order", () => {
    const cached = [row("old", "2026-08-01T10:00:00Z", "2026-08-01T09:00:00Z"), row("a", "2026-12-14T10:00:00Z", "2026-12-11T11:00:00Z")];
    const merged = mergeBookings(cached, [row("a", "2026-12-14T10:00:00Z", "2026-12-11T11:40:00Z", "confirmed"), row("n", "2026-12-12T10:00:00Z", "2026-12-11T11:41:00Z")], now);
    expect(merged.map((r) => r.id)).toEqual(["n", "a"]);
    expect(merged[1]!.status).toBe("confirmed");
  });
});
