import { getDb, markDirty } from "@/lib/db";
import { supabase } from "@/lib/supabase-app";
import type { RecordKind } from "@/lib/sync-core";
import { isQrBill, latestHeldOrder, mergeTables, retargetKots } from "@/lib/table-actions";
import type { Move, Target } from "./room-moves";

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const call: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc).call(supabase, fn, args);

/** Puts one bill, its kitchen tickets and any unsent dishes on another room's table, all or nothing. */
export async function moveRoomBill(move: Move, to: Target): Promise<void> {
  const db = getDb();
  const changes: [RecordKind, string][] = [];
  await db.transaction("rw", db.orders, db.kots, db.restTables, db.drafts, async () => {
    const order = await db.orders.where("uid").equals(move.uid).first();
    const [from, table] = await Promise.all([
      order?.tableId ? db.restTables.get(order.tableId) : undefined,
      db.restTables.get(to.tableId),
    ]);
    if (!order?.id || order.status !== "held" || !from || from.label !== move.fromLabel || !table)
      throw new Error("This bill has changed since.");
    const qr = isQrBill(order);
    if (await latestHeldOrder(to.tableId, qr ? "qr" : "staff"))
      throw new Error(`${table.label} has another bill open.`);
    await db.orders.update(order.id, {
      tableId: table.id,
      tableLabel: table.label,
      tableSection: table.section,
      stay: { booking: move.booking, rooms: move.rooms },
      synced: false,
    });
    changes.push(["order", move.uid], ...(await retargetKots(order.uid, table)));
    if (qr) return;
    await db.restTables.update(table.id, {
      status: from.status === "billed" ? "billed" : "occupied",
      runningTotal: order.total,
      since: from.since ?? order.createdAt,
    });
    await db.restTables.update(from.id, {
      status: "free",
      runningTotal: 0,
      since: undefined,
      heldBy: undefined,
      heldDevice: undefined,
      heldAt: undefined,
    });
    const draft = await db.drafts.get(from.id);
    if (draft) {
      await db.drafts.delete(from.id);
      await db.drafts.put({ ...draft, id: table.id, tableId: table.id, updatedAt: Date.now() });
    }
    changes.push(["table", from.id], ["table", table.id]);
  });
  await markDirty(...changes);
}

/**
 * Moves a bill once, whichever counters are open: the cloud gives the job to one of them, after checking
 * the bill and the room against its own copies. False when it isn't this counter's to do.
 */
export async function runMove(
  restaurantId: string,
  move: Move,
  to: Target,
  how: "auto" | "chosen",
): Promise<boolean> {
  const { data, error } = await call("front_desk_move_claim", {
    _restaurant: restaurantId,
    _order: move.uid,
    _booking: move.booking,
    _from: move.from,
    _to: to.room,
    _how: to.kind === "join" ? "joined" : how,
  });
  if (error) throw new Error("The bill couldn't be moved. Check the internet and try again.");
  if (typeof data !== "string") return false;
  let ok = false;
  try {
    if (to.kind === "join") {
      const from = (await getDb().orders.where("uid").equals(move.uid).first())?.tableId;
      if (!from) throw new Error("This bill has changed since.");
      await mergeTables(from, to.tableId);
    } else await moveRoomBill(move, to);
    ok = true;
    return true;
  } finally {
    await Promise.resolve(call("front_desk_move_done", { _id: data, _ok: ok })).catch(
      () => undefined,
    );
  }
}
