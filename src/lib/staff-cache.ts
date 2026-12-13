/**
 * The signed-in person remembered on this device, so an open app keeps working
 * through an outage. Three rules keep that from being a way around access control:
 *  - roles come only from the cloud-signed grant stored beside the person (staff-grant.ts); a
 *    role edited in the browser's storage, or a copy with no grant, is not used;
 *  - a grant is trusted for GRANT_DAYS after the cloud issued it;
 *  - no app opens on a remembered sign-in: every opening waits for the cloud to confirm it
 *    (owner, 13 Dec 2026). The remembered copy only carries an app that is ALREADY open and
 *    confirmed through an outage, so an open counter keeps billing offline;
 *  - when the cloud says the person no longer belongs to any restaurant, the device's copy of
 *    the restaurant's data is cleared (unless something on it is still waiting for the cloud).
 */
import type { SignedInStaff } from "./staff";
import { GRANT_PUBLIC_KEY, rolesFromGrant, type StaffGrant } from "./staff-grant";

export const STAFF_CACHE = "xtsy-pos-staff";

type Stored = SignedInStaff & { grant?: StaffGrant };

/** Pure (tested): the remembered person for `id` with roles taken from their signed grant, else null. */
export function staffFromCache(raw: string | null, id: string, now: number, publicKey = GRANT_PUBLIC_KEY): SignedInStaff | null {
  if (!raw) return null;
  let parsed: Stored | null = null;
  try { parsed = JSON.parse(raw) as Stored; } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.id !== id) return null;
  const roles = rolesFromGrant(parsed.grant, id, now, publicKey);
  if (!roles) return null;
  const { grant: _grant, ...rest } = parsed;
  const memberships = (Array.isArray(rest.memberships) ? rest.memberships : [])
    .filter((m) => roles[m.restaurantId])
    .map((m) => ({ ...m, role: roles[m.restaurantId] as typeof m.role }));
  if (!rest.restaurantId) return { ...rest, role: "unknown", restaurantId: null, memberships } as SignedInStaff;
  const role = roles[rest.restaurantId];
  if (!role) return null;
  return { ...rest, role: role as SignedInStaff["role"], memberships } as SignedInStaff;
}

/** The grant stored on this device, whatever its state (re-used when a fresh one can't be fetched). */
export function storedGrant(): StaffGrant | null {
  try {
    const raw = window.localStorage.getItem(STAFF_CACHE);
    const g = raw ? (JSON.parse(raw) as Stored).grant : null;
    return g && typeof g.p === "string" && typeof g.s === "string" ? g : null;
  } catch { return null; }
}

/** Pure (tested): the cloud answered and this person, who had a restaurant here, has none now. */
export function membershipWithdrawn(cached: SignedInStaff | null, fresh: SignedInStaff): boolean {
  return !!cached?.restaurantId && fresh.memberships.length === 0;
}

/** How often an open app asks the cloud again: every minute until confirmed, then every half hour. */
export const RECHECK_UNCONFIRMED_MS = 60_000;
export const RECHECK_CONFIRMED_MS = 30 * 60_000;

/** Pure (tested): whether to ask the cloud about this sign-in again now. */
export function recheckDue(confirmed: boolean, sinceConfirmedMs: number, online: boolean): boolean {
  if (!online) return false;
  return !confirmed || sinceConfirmedMs >= RECHECK_CONFIRMED_MS;
}

/** Pure (tested): whether an app may show staff screens. Never before the cloud confirmed this window's sign-in. */
export function mayOpen(confirmedThisWindow: boolean): boolean {
  return confirmedThisWindow;
}

export function readCachedStaff(id: string): SignedInStaff | null {
  try { return staffFromCache(window.localStorage.getItem(STAFF_CACHE), id, Date.now()); } catch { return null; }
}

/** Call only with what the cloud just confirmed (or null to forget). Without a grant it can't be read back. */
export function writeCachedStaff(staff: SignedInStaff | null, grant?: StaffGrant | null) {
  try {
    if (staff) window.localStorage.setItem(STAFF_CACHE, JSON.stringify(grant ? { ...staff, grant } : staff));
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
