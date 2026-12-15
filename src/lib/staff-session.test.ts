// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/lib/supabase-app", () => ({ supabase: { auth: { signOut } } }));

import { STAFF_CACHE, writeCachedStaff } from "./staff-cache";
import { markStaffSignIn, signOutStaff, staffSignOutRequested, STAFF_SIGNED_OUT_EVENT } from "./staff-session";
import type { SignedInStaff } from "./staff";

const staff = { id: "u1", email: "c@x.pos", displayName: "Counter", role: "cashier", restaurantId: "r1", restaurantName: "Restaurant", memberships: [], login: "billdesk", loginRow: null } as unknown as SignedInStaff;

beforeEach(() => {
  window.localStorage.clear();
  signOut.mockClear();
});

describe("deliberate device sign-out", () => {
  it("forgets the remembered staff member only for an explicit sign-out", async () => {
    writeCachedStaff(staff);
    expect(staffSignOutRequested()).toBe(false);
    const notified = vi.fn();
    window.addEventListener(STAFF_SIGNED_OUT_EVENT, notified, { once: true });
    await signOutStaff();
    expect(notified).toHaveBeenCalledOnce();
    expect(staffSignOutRequested()).toBe(true);
    expect(window.localStorage.getItem(STAFF_CACHE)).toBeNull();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("a later successful staff sign-in makes the device remembered again", async () => {
    await signOutStaff();
    markStaffSignIn();
    expect(staffSignOutRequested()).toBe(false);
  });
});
