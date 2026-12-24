import { getDb, unsentKeys } from "./db";

const PRIVATE_KINDS = new Set(["ledger", "day_close"]);
export const PRIVATE_ACCOUNTS_CACHE = "privateAccountsCache:v1";

export class PrivateCacheError extends Error {
  constructor(message: string) { super(message); this.name = "PrivateCacheError"; }
}

/** Pure rule: a non-admin may use an outlet's device only after its private accounts copy is clear. */
export function privateCacheProblem(role: string | null | undefined, keys: string[]): string | null {
  if (role === "owner" || role === "manager" || role === "unknown" || !role) return null;
  const waiting = keys.filter((key) => PRIVATE_KINDS.has(key.split(":", 1)[0] ?? "")).length;
  return waiting
    ? `This device has ${waiting} unsent accounts record${waiting === 1 ? "" : "s"}. An owner or manager must sync them before another role can sign in; nothing has been deleted.`
    : null;
}

/**
 * Remove owner/manager accounts data before a non-admin role opens this device. Unsent records are
 * never discarded: the role change is refused so an admin can return and sync them first.
 */
export async function preparePrivateCache(role: string | null | undefined): Promise<void> {
  if (role === "owner" || role === "manager" || role === "unknown" || !role) return;
  const problem = privateCacheProblem(role, await unsentKeys());
  if (problem) throw new PrivateCacheError(problem);
  const db = getDb();
  await db.transaction("rw", [db.ledger, db.dayCloses, db.meta], async () => {
    await Promise.all([db.ledger.clear(), db.dayCloses.clear()]);
    const previous = (await db.meta.get(PRIVATE_ACCOUNTS_CACHE))?.value;
    await db.meta.put({ key: PRIVATE_ACCOUNTS_CACHE, value: typeof previous === "number" ? previous + 1 : 1 });
  });
}
