/** Saves an admin correction to a settled bill (rules in bill-amend-logic.ts). */
import { getDb, markDirty } from "./db";
import { deductInventory, restockInventory } from "./inventory";
import type { RecordKind } from "./sync-core";
import type { Order } from "./types";

/**
 * Needs the internet: the cloud checks the 48-hour window against its own clock,
 * and a correction refused later would sit on this device as a sync error.
 */
export async function saveAmendment(amended: Order): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("Connect to the internet to correct a settled bill");
  if (!amended.uid) throw new Error("This bill has no id yet; sync first");
  const db = getDb();
  const changes: [RecordKind, string][] = [["order", amended.uid]];
  await db.transaction("rw", [db.orders, db.inventory], async () => {
    const current = await db.orders.where("uid").equals(amended.uid!).first();
    if (!current || current.status !== "settled") throw new Error("This bill is no longer settled on this device");
    if ((current.amendments?.length ?? 0) !== (amended.amendments?.length ?? 1) - 1) throw new Error("This bill was corrected on another device. Close and open it again.");
    await db.orders.put(current.id === undefined ? amended : { ...amended, id: current.id });
    // Items edited: put back what was sold before and take off what is sold now, on tracked stock.
    if (JSON.stringify(current.lines) !== JSON.stringify(amended.lines)) {
      const before = await db.inventory.toArray();
      const was = new Map(before.map((i) => [i.id, i.quantity]));
      const moved = deductInventory(amended.lines, restockInventory(current.lines, before)).filter((i) => i.quantity !== was.get(i.id));
      if (moved.length) {
        await db.inventory.bulkPut(moved);
        changes.push(...moved.map((i): [RecordKind, string] => ["inventory", i.id]));
      }
    }
  });
  // Queued after the write commits, so the push always carries the corrected bill.
  await markDirty(...changes);
}
