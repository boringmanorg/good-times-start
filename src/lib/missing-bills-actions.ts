import { getDb, getSettings, markDirty } from "./db";
import { computeTotals } from "./billing";
import { taxOptionsFor } from "./billing-config";
import { linesFromTickets, type MissingBill } from "./missing-bills";
import type { Order } from "./types";
import { supabase } from "./supabase-app";

/**
 * Put a bill the cloud never got back together on this admin device from its kitchen tickets, under
 * the same bill id and number, and upload it under the admin's login (owner, 21 Dec 2026: Table D2
 * stayed on the Billdesk for 10 days). Guest details and discounts were not on the tickets: the
 * admin adds them on the bill. If the counter's own copy arrives later it meets this one by id.
 */
export async function rebuildMissingBill(m: MissingBill, restaurantId: string): Promise<Order | null> {
  const db = getDb();
  if (await db.orders.where("uid").equals(m.orderUid).first()) return null; // arrived meanwhile
  // Absence from this device is not absence from the cloud: a later pull page may contain
  // the real bill. Fail closed on offline, expired sessions, read errors and tombstones.
  if (!restaurantId || !navigator.onLine) return null;
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return null;
  const { data: member, error: memberError } = await supabase.from("restaurant_members")
    .select("role").eq("restaurant_id", restaurantId).eq("user_id", auth.user.id).maybeSingle();
  if (memberError || !member || (member.role !== "owner" && member.role !== "manager")) return null;
  const { data: cloud, error: cloudError } = await supabase.from("restaurant_records")
    .select("record_id, deleted")
    .eq("restaurant_id", restaurantId).eq("kind", "order").eq("record_id", m.orderUid)
    .maybeSingle();
  if (cloudError || cloud) return null;
  const [tickets, menu, settings] = await Promise.all([
    db.kots.filter((k) => k.orderUid === m.orderUid).toArray(),
    db.menu.toArray(),
    getSettings(),
  ]);
  if (!tickets.length) return null;
  const first = tickets.reduce((a, b) => (b.createdAt < a.createdAt ? b : a));
  const orderType = first.orderType ?? "dine-in";
  const { lines, sent } = linesFromTickets(tickets, menu, orderType);
  if (!lines.length) return null;
  const table = first.tableId ? await db.restTables.get(first.tableId) : await db.restTables.filter((t) => t.label === first.tableLabel).first();
  const tax = taxOptionsFor(settings, orderType);
  const t = computeTotals(lines, 0, 0, tax);
  const order: Order = {
    uid: m.orderUid,
    billNo: first.billNo,
    orderType,
    ...(table ? { tableId: table.id, tableLabel: table.label, tableSection: table.section } : first.tableLabel ? { tableLabel: first.tableLabel } : {}),
    lines,
    subtotal: t.subtotal, discountPct: 0, discountAmt: t.discountAmt, serviceChargePct: 0, serviceCharge: t.serviceCharge,
    cgst: t.cgst, sgst: t.sgst, roundOff: t.roundOff, total: t.total, taxable: t.taxable, vatTaxable: t.vatTaxable, vat: t.vat, tax,
    payments: [], status: "held", createdAt: first.createdAt, synced: false,
    kotSubmittedQty: sent,
  };
  return db.transaction("rw", [db.orders, db.kots, db.restTables, db.outbox], async () => {
    // Serialize with applyRemote (and other tabs) so an arriving real bill always wins.
    if (await db.orders.where("uid").equals(m.orderUid).first()) return null;
    const id = Number(await db.orders.add(order));
    for (const k of tickets) if (k.id !== undefined && k.orderId !== id) await db.kots.update(k.id, { orderId: id });
    const changes: [Parameters<typeof markDirty>[0][0], string][] = [["order", m.orderUid]];
    const currentTable = table ? await db.restTables.get(table.id) : undefined;
    if (currentTable && currentTable.status !== "occupied" && currentTable.status !== "billed") {
      await db.restTables.put({ ...currentTable, status: "occupied", runningTotal: t.total, since: first.createdAt });
      changes.push(["table", currentTable.id]);
    }
    await markDirty(...changes);
    return { ...order, id };
  });
}
