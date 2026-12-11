import { describe, expect, it } from "vitest";
import { membershipWithdrawn, staffFromCache, STAFF_CACHE_DAYS } from "./staff-cache";
import type { SignedInStaff } from "./staff";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 11);
const staff = { id: "u1", email: "c@x.pos", displayName: "C", role: "cashier", restaurantId: "r1", restaurantName: "R", memberships: [{ restaurantId: "r1", restaurantName: "R", role: "cashier" }], login: "billdesk", loginRow: null } as unknown as SignedInStaff;
const saved = (checkedAt?: unknown) => JSON.stringify({ ...staff, ...(checkedAt === undefined ? {} : { checkedAt }) });

describe("remembered sign-in", () => {
  it("is used while the cloud confirmed it within the allowance", () => {
    expect(staffFromCache(saved(now - (STAFF_CACHE_DAYS - 1) * DAY), "u1", now)?.role).toBe("cashier");
  });
  it("is dropped once the cloud has not confirmed it for longer than the allowance", () => {
    expect(staffFromCache(saved(now - (STAFF_CACHE_DAYS * DAY + 1)), "u1", now)).toBeNull();
  });
  it("is dropped when stamped in the future or with a broken stamp", () => {
    expect(staffFromCache(saved(now + DAY), "u1", now)).toBeNull();
    expect(staffFromCache(saved("yesterday"), "u1", now)).toBeNull();
  });
  it("belongs to one person only", () => {
    expect(staffFromCache(saved(now), "u2", now)).toBeNull();
    expect(staffFromCache("not json", "u1", now)).toBeNull();
  });
  it("keeps a sign-in saved before the rule existed", () => {
    expect(staffFromCache(saved(), "u1", now)?.id).toBe("u1");
  });
  it("does not hand the stamp back as part of the person", () => {
    expect(staffFromCache(saved(now), "u1", now)).not.toHaveProperty("checkedAt");
  });
});

describe("withdrawn membership", () => {
  it("is seen when a person who had a restaurant here now has none", () => {
    expect(membershipWithdrawn(staff, { ...staff, memberships: [], restaurantId: null })).toBe(true);
  });
  it("is not seen for a current member or a device that never had a restaurant", () => {
    expect(membershipWithdrawn(staff, staff)).toBe(false);
    expect(membershipWithdrawn(null, { ...staff, memberships: [], restaurantId: null })).toBe(false);
  });
});
