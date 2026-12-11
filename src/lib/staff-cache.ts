/**
 * The signed-in person remembered on this device, so the app opens at once and keeps working
 * through an outage. Two rules keep a withdrawn login from living on here:
 *  - the remembered role is trusted only for STAFF_CACHE_DAYS after the cloud last confirmed it;
 *  - when the cloud says the person no longer belongs to any restaurant, the device's copy of
 *    the restaurant's data is cleared (unless something on it is still waiting for the cloud).
 */
import type { SignedInStaff } from "./staff";

export const STAFF_CACHE = "xtsy-pos-staff";
export const STAFF_CACHE_DAYS = 7;
const MAX_AGE_MS = STAFF_CACHE_DAYS * 24 * 60 * 60 * 1000;

type Stored = SignedInStaff & { checkedAt?: number };

/** Pure (tested): the remembered person for `id`, or null when missing, someone else's or too old. */
export function staffFromCache(raw: string | null, id: string, now: number): SignedInStaff | null {
  if (!raw) return null;
  let parsed: Stored | null = null;
  try { parsed = JSON.parse(raw) as Stored; } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.id !== id) return null;
  const at = parsed.checkedAt;
  // Saved before this rule existed: counts from now (the caller re-stamps it).
  if (at === undefined) return parsed;
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  // A clock set back must not stretch the allowance.
  if (at > now + 60_000 || now - at > MAX_AGE_MS) return null;
  const { checkedAt: _checkedAt, ...staff } = parsed;
  return staff as SignedInStaff;
}

/** Pure (tested): the cloud answered and this person, who had a restaurant here, has none now. */
export function membershipWithdrawn(cached: SignedInStaff | null, fresh: SignedInStaff): boolean {
  return !!cached?.restaurantId && fresh.memberships.length === 0;
}

export function readCachedStaff(id: string): SignedInStaff | null {
  try {
    const raw = window.localStorage.getItem(STAFF_CACHE);
    const staff = staffFromCache(raw, id, Date.now());
    if (staff && raw && !/"checkedAt"/.test(raw)) stampCachedStaff(staff, Date.now());
    return staff;
  } catch { return null; }
}

function stampCachedStaff(staff: SignedInStaff, at: number) {
  try { window.localStorage.setItem(STAFF_CACHE, JSON.stringify({ ...staff, checkedAt: at })); } catch { /* storage unavailable */ }
}

/** Call only with what the cloud just confirmed (or null to forget). */
export function writeCachedStaff(staff: SignedInStaff | null) {
  try {
    if (staff) stampCachedStaff(staff, Date.now());
    else window.localStorage.removeItem(STAFF_CACHE);
  } catch { /* storage unavailable */ }
}

/** Clears the restaurant's data from this device once access is withdrawn; keeps it while anything is unsent. */
export async function clearAfterWithdrawal(): Promise<void> {
  try {
    const { getDb, resetDevice } = await import("@/lib/db");
    const db = getDb();
    const [pending, drafts] = await Promise.all([db.outbox.count(), db.drafts.count()]);
    if (pending === 0 && drafts === 0) await resetDevice();
  } catch { /* storage unavailable */ }
}
