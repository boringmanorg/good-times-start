import { getDb, getSettings, unsentKeys } from "./db";
import { mayHoldCosting, materialHasCosting, menuHasCosting, withoutMaterialCosting, withoutMenuCosting } from "./costing-privacy";
import type { RestaurantSettings } from "./types";

const PRIVATE_KINDS = new Set(["ledger", "day_close"]);
const COSTING_KINDS = new Set(["menu", "material"]);
export const PRIVATE_ACCOUNTS_CACHE = "privateAccountsCache:v1";
export const PRIVATE_COSTING_CACHE = "privateCostingCache:v1";

export class PrivateCacheError extends Error {
  constructor(message: string) { super(message); this.name = "PrivateCacheError"; }
}

/** Pure rule: a non-admin may use an outlet's device only after its private accounts copy is clear. */
export function privateCacheProblem(role: string | null | undefined, keys: string[], settings: Pick<RestaurantSettings, "rolePolicy"> = {}): string | null {
  if (role === "owner" || role === "manager" || role === "unknown" || !role) return null;
  const waiting = keys.filter((key) => PRIVATE_KINDS.has(key.split(":", 1)[0] ?? "")).length;
  if (waiting)
    return `This device has ${waiting} unsent accounts record${waiting === 1 ? "" : "s"}. An owner or manager must sync them before another role can sign in; nothing has been deleted.`;
  if (!mayHoldCosting(role, settings)) {
    const costing = keys.filter((key) => COSTING_KINDS.has(key.split(":", 1)[0] ?? "")).length;
    if (costing)
      return `This device has ${costing} unsent menu or purchase-item change${costing === 1 ? "" : "s"}. An owner or manager must sync them before another role can sign in; nothing has been deleted.`;
  }
  return null;
}

/** Remove previously cached costing fields when a role or its policy no longer allows them. */
export async function scrubCostingCache(role: string | null | undefined): Promise<void> {
  if (role === "owner" || role === "manager" || role === "unknown" || !role) return;
  const settings = await getSettings();
  if (mayHoldCosting(role, settings)) return;
  const db = getDb();
  await db.transaction("rw", [db.menu, db.materials, db.meta], async () => {
    const menu = (await db.menu.toArray()).filter(menuHasCosting).map(withoutMenuCosting);
    const materials = (await db.materials.toArray()).filter(materialHasCosting).map(withoutMaterialCosting);
    if (menu.length) await db.menu.bulkPut(menu);
    if (materials.length) await db.materials.bulkPut(materials);
    // Even an already-clean staff cache needs this marker: an owner signing in later must
    // refill fields that were never present on this device, not only fields scrubbed here.
    const previous = (await db.meta.get(PRIVATE_COSTING_CACHE))?.value;
    await db.meta.put({ key: PRIVATE_COSTING_CACHE, value: typeof previous === "number" ? previous + 1 : 1 });
  });
}

/**
 * Remove owner/manager accounts data before a non-admin role opens this device. Unsent records are
 * never discarded: the role change is refused so an admin can return and sync them first.
 */
export async function preparePrivateCache(role: string | null | undefined): Promise<void> {
  if (role === "owner" || role === "manager" || role === "unknown" || !role) return;
  const settings = await getSettings();
  const problem = privateCacheProblem(role, await unsentKeys(), settings);
  if (problem) throw new PrivateCacheError(problem);
  const db = getDb();
  const keepCosting = mayHoldCosting(role, settings);
  await db.transaction("rw", [db.ledger, db.dayCloses, db.menu, db.materials, db.meta], async () => {
    await Promise.all([db.ledger.clear(), db.dayCloses.clear()]);
    if (!keepCosting) {
      // The menu itself stays available for billing; only recipes and standard costs are removed.
      await db.menu.bulkPut((await db.menu.toArray()).map(withoutMenuCosting));
      await db.materials.bulkPut((await db.materials.toArray()).map(withoutMaterialCosting));
      const previous = (await db.meta.get(PRIVATE_COSTING_CACHE))?.value;
      await db.meta.put({ key: PRIVATE_COSTING_CACHE, value: typeof previous === "number" ? previous + 1 : 1 });
    }
    const previous = (await db.meta.get(PRIVATE_ACCOUNTS_CACHE))?.value;
    await db.meta.put({ key: PRIVATE_ACCOUNTS_CACHE, value: typeof previous === "number" ? previous + 1 : 1 });
  });
}
