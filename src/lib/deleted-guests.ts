import { supabase } from "./supabase-app";
import { getDb, unsentKeys } from "./db";

export async function guestKeyHash(id: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Delete cached guests without downloading deleted names or phone-number keys. */
export async function syncDeletedGuests(restaurantId: string): Promise<void> {
  const db = getDb();
  const key = `deletedGuests:${restaurantId}`;
  const cursor = (await db.meta.get(key))?.value;
  const since = typeof cursor === "string" ? new Date(Date.parse(cursor) - 10_000).toISOString() : null;
  let newest = typeof cursor === "string" ? cursor : null;
  let offset = 0;
  let blocked = false;
  for (;;) {
    const { data, error } = await supabase.rpc("deleted_guest_keys", {
      _restaurant: restaurantId, ...(since ? { _since: since } : {}), _offset: offset,
    });
    // During rollout, old servers still deliver tombstones through the original pull.
    if (error?.code === "PGRST202") return;
    if (error) throw error;
    const rows = data ?? [];
    if (!rows.length) break;
    const hashes = new Set(rows.map((r) => r.key_hash));
    const guests = await db.customers.toArray();
    const matches = await Promise.all(guests.map(async (guest) => ({ id: guest.id, hash: await guestKeyHash(guest.id) })));
    await db.transaction("rw", db.customers, db.outbox, db.meta, async () => {
      const pending = new Set(await unsentKeys());
      for (const guest of matches) {
        if (!hashes.has(guest.hash)) continue;
        if (pending.has(`customer:${guest.id}`)) blocked = true;
        else await db.customers.delete(guest.id);
      }
    });
    for (const row of rows) if (!newest || row.updated_at > newest) newest = row.updated_at;
    offset += rows.length;
  }
  if (newest && !blocked) await db.meta.put({ key, value: newest });
}