import { getDb } from "./db";
import { withOpenBills, type FloorTable } from "./table-logic";

/**
 * The floor exactly as POS Billdesk's Tables screen builds it: running bills, closed bills (to clear
 * stale table mirrors) and unsent first orders. Waiter Pro uses the same, so a table never reads
 * free on one device and taken on another (audit, 22 Dec 2026).
 */
export async function deviceFloor(): Promise<FloorTable[]> {
  const db = getDb();
  const [tables, held, drafts, closed] = await Promise.all([
    db.restTables.toArray(),
    db.orders.where("status").equals("held").toArray(),
    db.drafts.toArray(),
    db.orders.where("status").anyOf("settled", "void").toArray(),
  ]);
  held.sort((a, b) => a.createdAt - b.createdAt);
  const draftTableIds = drafts.filter((d) => !d.orderUid && d.lines.length && d.tableId).map((d) => d.tableId).filter((id): id is string => !!id);
  return withOpenBills(tables, held, closed, draftTableIds);
}
