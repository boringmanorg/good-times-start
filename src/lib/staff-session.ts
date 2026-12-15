import { supabase } from "@/lib/supabase-app";
import { writeCachedStaff } from "./staff-cache";

const SIGNED_OUT_BY_USER = "xtsy-pos-signed-out";
export const STAFF_SIGNED_OUT_EVENT = "xtsy:staff-signed-out";

/** A successful staff sign-in makes this device remembered again. */
export function markStaffSignIn(): void {
  try { window.localStorage.removeItem(SIGNED_OUT_BY_USER); } catch { /* storage unavailable */ }
}

/** True only after an explicit sign-out (including an admin-terminated login), never after a failed refresh. */
export function staffSignOutRequested(): boolean {
  try { return window.localStorage.getItem(SIGNED_OUT_BY_USER) === "1"; } catch { return false; }
}

/**
 * Deliberately forget this device. Local scope signs out even without internet and does not sign
 * out the person's other approved counters. Automatic session expiry never calls this function.
 */
export async function signOutStaff(): Promise<void> {
  try { window.localStorage.setItem(SIGNED_OUT_BY_USER, "1"); } catch { /* storage unavailable */ }
  writeCachedStaff(null);
  try { await supabase.auth.signOut({ scope: "local" }); }
  finally {
    // With no connection session left, Supabase has no SIGNED_OUT event to emit.
    try { window.dispatchEvent(new Event(STAFF_SIGNED_OUT_EVENT)); } catch { /* not in a browser */ }
  }
}
