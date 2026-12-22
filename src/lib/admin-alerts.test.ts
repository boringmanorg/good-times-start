import { describe, expect, it } from "vitest";
import { adminAlerts, type AlertInput } from "./admin-alerts";

const base: AlertInput = { pendingTerminals: [], waitingForSeat: 0, pendingPurchases: [], qrOrders: 0, bookingRequests: 0, plan: null, now: Date.parse("2026-11-13T12:00:00Z") };

describe("admin alerts", () => {
  it("is quiet when nothing waits", () => {
    expect(adminAlerts(base)).toEqual([]);
    expect(adminAlerts({ ...base, plan: { name: "Pro", dueDate: Date.parse("2026-12-13"), lapsed: false, paused: false } })).toEqual([]);
  });

  it("lists everything waiting on the admin, urgent first", () => {
    const list = adminAlerts({
      ...base,
      pendingTerminals: [{ device_id: "d1", app: "pos", login_email: "billdesk@xtsy.pos" }],
      waitingForSeat: 2,
      pendingPurchases: [{ id: "p1", returns: false, amount: 1200 }, { id: "p2", returns: true, amount: -300 }],
      qrOrders: 3,
      bookingRequests: 1,
      plan: { name: "Pro", dueDate: Date.parse("2026-11-15T12:00:00Z"), lapsed: false, paused: false },
    });
    expect(list.map((a) => a.title)).toEqual([
      "New POS Billdesk wants to join", "2 purchases to approve", "3 QR orders waiting", "1 table booking request",
      "2 devices waiting for a free place", "Pro renews in 2 days",
    ]);
    expect(list[1]?.detail).toMatch(/1 supplier return included · ₹1,500 in all/);
    expect(list[0]?.action).toEqual({ to: "/settings", hash: "terminals" });
  });

  it("flags a lapsed or paused plan", () => {
    expect(adminAlerts({ ...base, plan: { name: "Basic", dueDate: null, lapsed: true, paused: false } })[0]?.title).toBe("Basic renewal overdue");
    expect(adminAlerts({ ...base, plan: { name: "Basic", dueDate: null, lapsed: false, paused: true } })[0]?.title).toBe("Basic plan is paused");
  });

  it("gives each waiting thing a stable id so it alerts once", () => {
    const a = adminAlerts({ ...base, pendingTerminals: [{ device_id: "d1", app: "waiter", login_email: "" }] });
    const b = adminAlerts({ ...base, pendingTerminals: [{ device_id: "d1", app: "waiter", login_email: "" }] });
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

describe("a login asking for a device in use", () => {
  it("alerts the admin and says the device keeps working", () => {
    const a = adminAlerts({ ...base, terminalRequests: [{ device_id: "d1", name: "Counter 1", claim_email: "waiter@xtsy.pos" }] });
    expect(a).toHaveLength(1);
    expect(a[0]?.urgent).toBe(true);
    expect(a[0]?.title).toBe("Another login wants Counter 1");
    expect(a[0]?.detail).toContain("keeps working");
  });
  it("raises bills held back on a counter for the admin (owner, 21 Dec 2026)", () => {
    const list = adminAlerts({ pendingTerminals: [], waitingForSeat: 0, pendingPurchases: [], qrOrders: 0, bookingRequests: 0, plan: null, heldBills: 1 });
    expect(list[0]).toMatchObject({ urgent: true, title: "1 bill held back on a counter", action: { event: "pos:held-bills" } });
  });

  it("names a terminal holding bills the cloud hasn't accepted, after 10 minutes (audit, 22 Dec 2026)", () => {
    const now = Date.parse("2026-12-22T08:00:00Z");
    const base = { pendingTerminals: [], waitingForSeat: 0, pendingPurchases: [], qrOrders: 0, bookingRequests: 0, plan: null, now };
    const t = (minsAgo: number, reportedMinsAgo: number, count = 3) => ({ device_id: "d1", name: "Billdesk", count, since: now - minsAgo * 60_000, reportedAt: now - reportedMinsAgo * 60_000 });
    expect(adminAlerts({ ...base, unsentTerminals: [t(5, 1)] })).toEqual([]);
    expect(adminAlerts({ ...base, unsentTerminals: [t(40, 0, 0)] })).toEqual([]);
    const trying = adminAlerts({ ...base, unsentTerminals: [t(40, 1)] })[0]!;
    expect(trying).toMatchObject({ urgent: true, title: "Billdesk: 3 bills not in the cloud for 40 min" });
    expect(trying.detail).toMatch(/keeps trying/);
    const offline = adminAlerts({ ...base, unsentTerminals: [t(150, 60, 1)] })[0]!;
    expect(offline.title).toBe("Billdesk: 1 bill not in the cloud for 2 h 30 min");
    expect(offline.detail).toMatch(/hasn't been online since/);
  });
});
