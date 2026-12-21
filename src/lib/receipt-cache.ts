import { getDb } from "./db";
import { supabase } from "./supabase-app";
import { readRememberedStaff } from "./staff-cache";
import { baseKey, parseBase, parseConflicts } from "./record-versions";
import { outboxKey } from "./sync-core";
import { mayRetireReceipt, parseReceiptStates } from "./receipt-access";

/** Only synchronized mirrors are disposable. Financial originals, drafts and outbox stay untouched. */
export async function refreshReceiptAccess(restaurantId: string): Promise<void> {
  const user = readRememberedStaff();
  if (!user || user.restaurantId !== restaurantId || user.role === "owner" || user.role === "manager") return;
  const db = getDb();
  const keys = await db.orders.toCollection().primaryKeys();
  for (let offset = 0; offset < keys.length; offset += 200) {
    const orders = (await db.orders.bulkGet(keys.slice(offset, offset + 200))).filter((o) => !!o?.uid);
    const ids = orders.map((o) => o!.uid!);
    if (!ids.length) continue;
    const { data, error } = await supabase.rpc("receipt_access_state" as never, { _restaurant: restaurantId, _ids: ids } as never);
    // Staged deployment: a missing/new RPC must never interfere with push/pull or offline bills.
    if (error) throw new Error("Receipt access has not been refreshed. Billing remains available.");
    const states = parseReceiptStates(data);
    const requested = new Set(ids);
    await db.transaction("rw", [db.orders, db.kots, db.outbox, db.drafts, db.meta], async () => {
      const pending = new Set((await db.outbox.toCollection().primaryKeys()).map(String));
      const conflicts = new Set(parseConflicts((await db.meta.get("syncConflicts"))?.value).map((c) => c.key));
      const drafts = await db.drafts.toArray();
      for (const state of states) {
        if (!requested.has(state.uid)) continue;
        const order = await db.orders.where("uid").equals(state.uid).first();
        if (!order || order.id === undefined) continue;
        const key = outboxKey("order", state.uid);
        const base = parseBase((await db.meta.get(baseKey("order", state.uid)))?.value);
        const tickets = await db.kots.where("orderUid").equals(state.uid).toArray();
        const pendingKitchen = tickets.some((ticket) => !!ticket.uid && (pending.has(outboxKey("kot", ticket.uid)) || conflicts.has(outboxKey("kot", ticket.uid))));
        const protectedWork = pending.has(key) || conflicts.has(key) || pendingKitchen || drafts.some((draft) => draft.orderUid === state.uid);
        if (mayRetireReceipt(order, state, protectedWork, base?.version ?? 0)) {
          await db.orders.delete(order.id);
          await db.meta.delete(baseKey("order", state.uid));
        } else if (state.closed && state.readable && !protectedWork && order.synced && state.version >= (base?.version ?? 0)) {
          await db.orders.update(order.id, { cloudUserId: user.id });
        }
      }
    });
  }
  await db.meta.put({ key: "receiptAccessError", value: "" });
}