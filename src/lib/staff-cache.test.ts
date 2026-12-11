import { describe, expect, it } from "vitest";
import { membershipWithdrawn, opensWithoutCloud, recheckDue, RECHECK_CONFIRMED_MS, staffFromCache } from "./staff-cache";
import { GRANT_DAYS, GRANT_PUBLIC_KEY, rolesFromGrant } from "./staff-grant";
import { grantPublicKey, signGrantWith } from "./staff-grant.server";
import type { SignedInStaff } from "./staff";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 11);
const SECRET = "test-secret";
const KEY = grantPublicKey(SECRET);
const staff = { id: "u1", email: "c@x.pos", displayName: "C", role: "cashier", restaurantId: "r1", restaurantName: "R", memberships: [{ restaurantId: "r1", restaurantName: "R", role: "cashier" }], login: "billdesk", loginRow: null } as unknown as SignedInStaff;
const grant = (at = now, roles: Record<string, string> = { r1: "cashier" }, uid = "u1") => signGrantWith(SECRET, uid, roles, at);
const saved = (over: Record<string, unknown> = {}, g: unknown = grant()) => JSON.stringify({ ...staff, ...over, ...(g ? { grant: g } : {}) });
const read = (raw: string, id = "u1") => staffFromCache(raw, id, now, KEY);

describe("remembered sign-in", () => {
  it("is used with the role the cloud signed", () => {
    expect(read(saved())?.role).toBe("cashier");
  });
  it("ignores a role edited on the device: the signed role wins", () => {
    const edited = read(saved({ role: "manager", memberships: [{ restaurantId: "r1", restaurantName: "R", role: "owner" }] }));
    expect(edited?.role).toBe("cashier");
    expect(edited?.memberships[0]?.role).toBe("cashier");
  });
  it("is refused when the signed text itself was edited", () => {
    const g = grant();
    expect(read(saved({ role: "manager" }, { p: g.p.replace("cashier", "manager"), s: g.s }))).toBeNull();
  });
  it("is refused with no grant, a grant for someone else, or one signed by another key", () => {
    expect(read(saved({}, null))).toBeNull();
    expect(read(saved({}, grant(now, { r1: "manager" }, "u2")))).toBeNull();
    expect(staffFromCache(saved(), "u1", now, GRANT_PUBLIC_KEY)).toBeNull();
  });
  it("is refused for a restaurant the grant does not name", () => {
    expect(read(saved({ restaurantId: "r2" }))).toBeNull();
  });
  it("lapses once the cloud has not confirmed it for longer than the allowance", () => {
    expect(read(saved({}, grant(now - (GRANT_DAYS - 1) * DAY)))?.role).toBe("cashier");
    expect(read(saved({}, grant(now - GRANT_DAYS * DAY - 1)))).toBeNull();
    expect(read(saved({}, grant(now + DAY)))).toBeNull();
  });
  it("belongs to one person only and never returns the grant as part of the person", () => {
    expect(read(saved(), "u2")).toBeNull();
    expect(read("not json")).toBeNull();
    expect(read(saved())).not.toHaveProperty("grant");
  });
  it("accepts only real roles", () => {
    expect(rolesFromGrant(grant(now, { r1: "superuser" }), "u1", now, KEY)).toEqual({});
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

describe("asking the cloud again about a remembered sign-in", () => {
  it("keeps asking while the cloud has not confirmed it", () => {
    expect(recheckDue(false, 0, true)).toBe(true);
  });
  it("asks a confirmed sign-in again only after half an hour", () => {
    expect(recheckDue(true, RECHECK_CONFIRMED_MS - 1, true)).toBe(false);
    expect(recheckDue(true, RECHECK_CONFIRMED_MS, true)).toBe(true);
  });
  it("does not ask while the device is offline", () => {
    expect(recheckDue(false, 0, false)).toBe(false);
  });
  it("trusts a remembered sign-in for 3 days without the cloud", () => {
    expect(GRANT_DAYS).toBe(3);
  });
});

describe("opening before the cloud confirms the sign-in", () => {
  it("is for POS Billdesk only", () => {
    expect(opensWithoutCloud("pos")).toBe(true);
    expect(opensWithoutCloud("manager")).toBe(false);
    expect(opensWithoutCloud("waiter")).toBe(false);
  });
});
